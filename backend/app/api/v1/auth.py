import time
import uuid
from datetime import timedelta
from typing import List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import (
    bump_user_authz_version,
    create_user_access_token,
    decode_access_token,
    generate_refresh_token,
    get_current_user,
    get_scopes_for_user,
    hash_refresh_token,
    revoke_user_sessions,
    security_scheme,
    verify_password,
)
from backend.app.core.token_store import token_store
from backend.app.models.entities import User, UserSession, utc_now_naive
from backend.app.schemas.schemas import (
    DemoAccountDTO,
    DepartmentRef,
    LoginRequest,
    LoginResponse,
    LogoutResponse,
    RefreshTokenRequest,
    SessionDTO,
    UserDTO,
)
from backend.app.services.audit_logger import AuditLogger

router = APIRouter(prefix="/auth", tags=["Authentication & RBAC"])


def _to_user_dto(user: User) -> UserDTO:
    dept = user.department
    dept_ref = DepartmentRef(
        id=dept.id if dept else "",
        code=dept.code if dept else "",
        name=dept.name if dept else "Văn phòng Thành ủy",
    )
    return UserDTO(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        position_title=user.position_title,
        system_role=user.system_role,
        department=dept_ref,
        is_active=user.is_active,
        authz_version=int(getattr(user, "authz_version", 1) or 1),
        scopes=get_scopes_for_user(user),
    )


def _set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
        secure=settings.COOKIE_SECURE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_HOURS * 3600,
        path=f"{settings.API_V1_PREFIX}/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=f"{settings.API_V1_PREFIX}/auth",
    )

# Đăng nhập (Chính sách A: Khóa 1 tài khoản / 1 thiết bị bằng SELECT FOR UPDATE + Partial Unique Index)
@router.post("/login", response_model=LoginResponse)
async def login(
    req: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    UC00: Đăng nhập, phát hành Access Token ngắn hạn + Refresh Token trong HttpOnly Cookie.
    Khi SINGLE_ACCOUNT_PER_DEVICE=True: khóa 1 tài khoản/1 thiết bị (409 DEVICE_ALREADY_LOGGED_IN & SESSION_ALREADY_ACTIVE).
    Khi SINGLE_ACCOUNT_PER_DEVICE=False: cho phép đăng nhập nhiều tài khoản/nhiều tab trên cùng 1 máy.
    """
    q = select(User).options(selectinload(User.department)).where(User.username == req.username)
    if db.bind and db.bind.dialect.name != "sqlite":
        q = q.with_for_update()
    res = await db.execute(q)
    user = res.scalar_one_or_none()

    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Tài khoản hoặc mật khẩu không chính xác"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Tài khoản đã bị tạm khóa"},
        )

    now = utc_now_naive()
    idle_cutoff = now - timedelta(minutes=settings.IDLE_TIMEOUT_MINUTES)

    # Tự động thu hồi các phiên đã hết hạn hoặc quá thời gian nhàn rỗi
    await db.execute(
        update(UserSession)
        .where(
            UserSession.user_id == user.id,
            UserSession.is_revoked == False,
            or_(UserSession.expires_at <= now, UserSession.last_used_at < idle_cutoff),
        )
        .values(is_revoked=True, revoked_reason="SESSION_EXPIRED", revoked_at=now)
    )
    await db.flush()

    active_session = None
    if settings.SINGLE_ACCOUNT_PER_DEVICE:
        existing_cookie = request.cookies.get(settings.REFRESH_COOKIE_NAME)
        if existing_cookie:
            cookie_hash = hash_refresh_token(existing_cookie)
            dev_res = await db.execute(
                select(UserSession)
                .options(selectinload(UserSession.user))
                .where(
                    UserSession.refresh_token_hash == cookie_hash,
                    UserSession.is_revoked == False,
                    UserSession.expires_at > now,
                    UserSession.last_used_at >= idle_cutoff,
                )
            )
            device_session = dev_res.scalar_one_or_none()
            if device_session and device_session.user_id != user.id:
                active_user = device_session.user
                active_username = active_user.username if active_user else device_session.user_id
                active_full_name = active_user.full_name if active_user else active_username
                await AuditLogger.log(
                    db=db,
                    user_id=user.id,
                    user_name=user.full_name,
                    action="DEVICE_LOGIN_BLOCKED",
                    entity="UserSession",
                    entity_id=device_session.id,
                    detail={"active_user_id": device_session.user_id, "attempted_user_id": user.id},
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "code": "DEVICE_ALREADY_LOGGED_IN",
                        "message": f"Thiết bị này đang đăng nhập tài khoản {active_full_name} ({active_username}). Vui lòng đăng xuất tài khoản hiện tại trước khi đăng nhập tài khoản khác.",
                        "active_username": active_username,
                        "active_full_name": active_full_name,
                    },
                )

        active_res = await db.execute(
            select(UserSession)
            .where(UserSession.user_id == user.id, UserSession.is_revoked == False)
            .order_by(UserSession.created_at.desc())
        )
        active_session = active_res.scalars().first()

        if active_session:
            # Tự động thu hồi toàn bộ phiên cũ để cấp phiên mới (đá phiên thiết bị kia)
            await revoke_user_sessions(db, user.id, reason="REPLACED_BY_NEW_LOGIN")
            await bump_user_authz_version(db, user.id)

    raw_refresh = generate_refresh_token()
    session_id = str(uuid.uuid4())
    family_id = str(uuid.uuid4())

    session_row = UserSession(
        id=session_id,
        user_id=user.id,
        family_id=family_id,
        refresh_token_hash=hash_refresh_token(raw_refresh),
        parent_token_hash=None,
        is_revoked=False,
        last_used_at=now,
        expires_at=now + timedelta(hours=settings.REFRESH_TOKEN_EXPIRE_HOURS),
        created_at=now,
    )
    db.add(session_row)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        if settings.SINGLE_ACCOUNT_PER_DEVICE:
            # 2 máy đăng nhập cùng 1 tài khoản tại đúng 0ms -> thu hồi phiên vừa tạo của máy kia và cấp phiên mới
            await revoke_user_sessions(db, user.id, reason="REPLACED_BY_NEW_LOGIN")
            await bump_user_authz_version(db, user.id)
            session_row = UserSession(
                id=session_id,
                user_id=user.id,
                family_id=family_id,
                refresh_token_hash=hash_refresh_token(raw_refresh),
                parent_token_hash=None,
                is_revoked=False,
                last_used_at=now,
                expires_at=now + timedelta(hours=settings.REFRESH_TOKEN_EXPIRE_HOURS),
                created_at=now,
            )
            db.add(session_row)
            await db.flush()
            active_session = session_row
        else:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "SESSION_ALREADY_ACTIVE",
                    "message": "Tài khoản này đang được sử dụng trên một thiết bị khác. Vui lòng thử lại.",
                },
            )

    access_token, _, expires_in = create_user_access_token(user, session_id=session_id)
    await token_store.set_authz_version(user.id, int(getattr(user, "authz_version", 1) or 1))
    _set_refresh_cookie(response, raw_refresh)

    await AuditLogger.log(
        db=db,
        user_id=user.id,
        user_name=user.full_name,
        action="LOGIN_REPLACED_SESSION" if active_session else "LOGIN",
        entity="UserSession",
        entity_id=session_id,
        detail={"family_id": family_id, "authz_version": user.authz_version},
    )

    user_dto = _to_user_dto(user)
    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=expires_in,
        refresh_token=(None if settings.SINGLE_ACCOUNT_PER_DEVICE else raw_refresh),
        scopes=user_dto.scopes,
        user=user_dto,
    )


@router.post("/refresh", response_model=LoginResponse)
async def refresh_session(
    request: Request,
    response: Response,
    req: Optional[RefreshTokenRequest] = Body(None),
    db: AsyncSession = Depends(get_db),
):
    #RTR: Cấp cặp Access - Refresh mới, ngăn chặn trường hợp sử dụng token cũ
    body_refresh = req.refresh_token if (req and req.refresh_token) else None
    raw_refresh = body_refresh or request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not raw_refresh:
        if not body_refresh:
            _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "REFRESH_TOKEN_MISSING", "message": "Không tìm thấy Refresh Token hợp lệ"},
        )

    token_hash = hash_refresh_token(raw_refresh)
    res = await db.execute(select(UserSession).where(UserSession.refresh_token_hash == token_hash))
    session_row = res.scalar_one_or_none()

    if not session_row:
        if not body_refresh:
            _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_REFRESH_TOKEN", "message": "Phiên làm việc không tồn tại hoặc không hợp lệ"},
        )

    now = utc_now_naive()

    # Nếu token đã ROTATED bị tái sử dụng -> thu hồi toàn bộ family & bump authz_version (Replay Attack)
    if session_row.is_revoked:
        if session_row.revoked_reason in ("ROTATED", "REFRESH_REUSE_DETECTED"):
            await db.execute(
                update(UserSession)
                .where(UserSession.family_id == session_row.family_id, UserSession.is_revoked == False)
                .values(is_revoked=True, revoked_reason="REFRESH_REUSE_DETECTED", revoked_at=now)
            )
            await bump_user_authz_version(db, session_row.user_id)
            await AuditLogger.log(
                db=db,
                user_id=session_row.user_id,
                user_name=None,
                action="TOKEN_REUSE_DETECTED",
                entity="UserSession",
                entity_id=session_row.id,
                detail={"family_id": session_row.family_id},
            )
            await db.commit()
            if not body_refresh:
                _clear_refresh_cookie(response)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "TOKEN_REUSE_DETECTED", "message": "Phát hiện tái sử dụng phiên bất thường, toàn bộ phiên đã bị thu hồi"},
            )

        if not body_refresh:
            _clear_refresh_cookie(response)
        if session_row.revoked_reason == "REPLACED_BY_NEW_LOGIN":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "SESSION_REPLACED",
                    "message": "Tài khoản của bạn đã được đăng nhập trên một thiết bị khác. Phiên làm việc hiện tại đã bị đăng xuất, vui lòng đăng nhập lại.",
                },
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "SESSION_REVOKED", "message": "Phiên đăng nhập này đã bị thu hồi hoặc thay thế trên thiết bị khác"},
        )

    # Kiểm tra idle timeout để phiên tự nạp lại
    idle_limit = timedelta(minutes=settings.IDLE_TIMEOUT_MINUTES)
    if now > session_row.expires_at or (now - session_row.last_used_at) > idle_limit:
        session_row.is_revoked = True
        session_row.revoked_reason = "SESSION_EXPIRED"
        session_row.revoked_at = now
        await db.commit()
        if not body_refresh:
            _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "SESSION_EXPIRED", "message": "Phiên làm việc đã hết hạn hoặc quá thời gian nhàn rỗi"},
        )

    # Xác thực tài khoản
    q_u = select(User).options(selectinload(User.department)).where(User.id == session_row.user_id)
    res_u = await db.execute(q_u)
    user = res_u.scalar_one_or_none()
    if not user or not user.is_active:
        await revoke_user_sessions(db, session_row.user_id, reason="USER_INACTIVE") # Tài khoản không hoạt động
        await db.commit()
        if not body_refresh:
            _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Tài khoản không tồn tại hoặc đã bị khóa"},
        )

    # Rotation token với family_id và trần expires_at cũ
    session_row.is_revoked = True
    session_row.revoked_reason = "ROTATED"
    session_row.revoked_at = now
    await db.flush()

    new_raw_refresh = generate_refresh_token()
    new_session_id = str(uuid.uuid4())
    new_session = UserSession(
        id=new_session_id,
        user_id=user.id,
        family_id=session_row.family_id,
        refresh_token_hash=hash_refresh_token(new_raw_refresh), #Làm mới hash
        parent_token_hash=session_row.refresh_token_hash, #Giữ parent (token cũ) để có thể check lại
        is_revoked=False,
        last_used_at=now,
        expires_at=session_row.expires_at,
        created_at=now,
    )
    db.add(new_session)
    await db.flush()

    access_token, _, expires_in = create_user_access_token(user, session_id=new_session_id)
    await token_store.set_authz_version(user.id, int(getattr(user, "authz_version", 1) or 1))
    if settings.SINGLE_ACCOUNT_PER_DEVICE or not body_refresh:
        _set_refresh_cookie(response, new_raw_refresh)

    user_dto = _to_user_dto(user)
    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=expires_in,
        refresh_token=(new_raw_refresh if not settings.SINGLE_ACCOUNT_PER_DEVICE else None),
        scopes=user_dto.scopes,
        user=user_dto,
    )

# Đăng xuất
@router.post("/logout", response_model=LogoutResponse)
async def logout(
    request: Request,
    response: Response,
    req: Optional[RefreshTokenRequest] = Body(None),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
):
    now = utc_now_naive()
    actor_id: Optional[str] = None
    sid_from_token: Optional[str] = None

    # Blacklist jti của phiên hiện tại
    if credentials and credentials.credentials:
        try:
            claims = decode_access_token(credentials.credentials)
            jti = claims.get("jti")
            exp = claims.get("exp")
            actor_id = claims.get("sub")
            sid_from_token = claims.get("sid")
            if jti and exp:
                remaining_ttl = max(int(exp - time.time()), 1)
                await token_store.revoke_jti(jti, remaining_ttl)
        except HTTPException:
            pass
    
    # Xoá phiên
    body_refresh = req.refresh_token if (req and req.refresh_token) else None
    raw_refresh = body_refresh or request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if raw_refresh:
        token_hash = hash_refresh_token(raw_refresh)
        res = await db.execute(select(UserSession).where(UserSession.refresh_token_hash == token_hash))
        sess = res.scalar_one_or_none()
        if sess:
            actor_id = actor_id or sess.user_id
            await db.execute(
                update(UserSession)
                .where(UserSession.family_id == sess.family_id, UserSession.is_revoked == False)
                .values(is_revoked=True, revoked_reason="USER_LOGOUT", revoked_at=now)
            )
    elif sid_from_token:
        res = await db.execute(select(UserSession).where(UserSession.id == sid_from_token))
        sess = res.scalar_one_or_none()
        if sess:
            await db.execute(
                update(UserSession)
                .where(UserSession.family_id == sess.family_id, UserSession.is_revoked == False)
                .values(is_revoked=True, revoked_reason="USER_LOGOUT", revoked_at=now)
            )

    if actor_id:
        await AuditLogger.log(
            db=db,
            user_id=actor_id,
            user_name=None,
            action="LOGOUT",
            entity="UserSession",
            entity_id=sid_from_token or actor_id,
        )

    if settings.SINGLE_ACCOUNT_PER_DEVICE or not body_refresh:
        _clear_refresh_cookie(response)
    return LogoutResponse(revoked=True, message="Đã đăng xuất và thu hồi phiên làm việc")


@router.post("/logout-all", response_model=LogoutResponse)
async def logout_all_sessions(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Vô hiệu hoá tất cả các Access Token và ép đăng xuất trên mọi thiết bị đã đăng nhập
    claims = getattr(current_user, "_token_claims", {}) or {}
    jti = claims.get("jti")
    exp = claims.get("exp")
    if jti and exp:
        await token_store.revoke_jti(jti, max(int(exp - time.time()), 1))

    await revoke_user_sessions(db, current_user.id, reason="LOGOUT_ALL")
    await bump_user_authz_version(db, current_user.id)

    await AuditLogger.log(
        db=db,
        user_id=current_user.id,
        user_name=current_user.full_name,
        action="LOGOUT_ALL",
        entity="User",
        entity_id=current_user.id,
    )

    _clear_refresh_cookie(response)
    return LogoutResponse(revoked=True, message="Đã thu hồi toàn bộ phiên làm việc trên mọi thiết bị")


@router.get("/sessions", response_model=List[SessionDTO])
async def list_my_sessions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    claims = getattr(current_user, "_token_claims", {}) or {}
    current_sid = claims.get("sid")
    now = utc_now_naive()

    q = (
        select(UserSession)
        .where(
            UserSession.user_id == current_user.id,
            UserSession.is_revoked == False,
            UserSession.expires_at > now,
        )
        .order_by(UserSession.last_used_at.desc())
    )
    res = await db.execute(q)
    rows = res.scalars().all()
    return [
        SessionDTO(
            id=r.id,
            family_id=r.family_id,
            created_at=r.created_at.isoformat(),
            last_used_at=r.last_used_at.isoformat(),
            expires_at=r.expires_at.isoformat(),
            is_current=(r.id == current_sid),
        )
        for r in rows
    ]


@router.get("/me", response_model=UserDTO)
@router.get("/myaccount", response_model=UserDTO, include_in_schema=False)
async def get_me(current_user: User = Depends(get_current_user)):
    return _to_user_dto(current_user)


@router.get("/policy")
async def get_auth_policy():
    """Trả về cấu hình chính sách đăng nhập hiện tại của hệ thống."""
    return {"single_account_per_device": settings.SINGLE_ACCOUNT_PER_DEVICE}


@router.get("/demo-accounts", response_model=List[DemoAccountDTO])
async def list_demo_accounts(db: AsyncSession = Depends(get_db)):
    """
    Danh sách tài khoản demo phục vụ đăng nhập nhanh khi bật DEMO_MODE
    """
    if not settings.DEMO_MODE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN_ACTION", "message": "Chế độ demo đang tắt trên môi trường này"},
        )

    q = select(User).options(selectinload(User.department)).where(User.is_active == True)
    res = await db.execute(q)
    users = res.scalars().all()

    return [
        DemoAccountDTO(
            username=u.username,
            full_name=u.full_name,
            system_role=u.system_role,
            position_title=u.position_title,
            department_name=u.department.name if u.department else "",
        )
        for u in users
    ]
