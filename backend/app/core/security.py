import base64
import hashlib
import hmac
import json
import secrets
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.errors import ForbiddenActionError
from backend.app.core.token_store import token_store

security_scheme = HTTPBearer(auto_error=False)
_argon2_hasher = PasswordHasher()

ROLE_SCOPES: Dict[str, Tuple[str, ...]] = {
    "ADMIN": (
        "task:read",
        "task:create",
        "task:manage",
        "draft:edit",
        "comment:write",
        "admin:manage",
        "audit:read",
        "archive:read",
    ),
    "LEADER": (
        "task:read",
        "task:create",
        "task:approve",
        "comment:write",
        "package:sign",
        "archive:read",
    ),
    "STAFF": (
        "task:read",
        "task:create",
        "draft:edit",
        "comment:write",
        "archive:read",
    ),
}


def _b64_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _b64_decode(data_str: str) -> bytes:
    padding = "=" * (4 - (len(data_str) % 4)) if (len(data_str) % 4) != 0 else ""
    return base64.urlsafe_b64decode(data_str + padding)


def hash_password(password: str) -> str:
    return _argon2_hasher.hash(password)


def _legacy_pbkdf2_hash(password: str) -> str:
    salt = "vptu_hanoi_salt_2026"
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100000)
    return f"pbkdf2_sha256${key.hex()}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password:
        return False
    if hashed_password.startswith("$argon2"):
        try:
            return _argon2_hasher.verify(hashed_password, plain_password)
        except (VerifyMismatchError, InvalidHashError):
            return False
    if hashed_password.startswith("pbkdf2_sha256$"):
        expected = _legacy_pbkdf2_hash(plain_password)
        return hmac.compare_digest(expected, hashed_password)
    return hmac.compare_digest(plain_password, hashed_password)


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_refresh_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def get_scopes_for_user(user: Any) -> List[str]:
    base_scopes = list(ROLE_SCOPES.get(user.system_role, ()))
    # Cán bộ đơn vị ngoài chỉ tham gia phản biện, không có scope khởi tạo hồ sơ
    if user.system_role == "STAFF" and getattr(user, "department", None) and not user.department.is_internal:
        base_scopes = [s for s in base_scopes if s != "task:create"]
    return base_scopes


def create_access_token(
    payload_data: Dict[str, Any],
    expires_hours: Optional[int] = None,
    expires_minutes: Optional[int] = None,
) -> str:
    if expires_minutes is not None:
        ttl_seconds = max(int(expires_minutes * 60), 1)
    elif expires_hours is not None:
        ttl_seconds = max(int(expires_hours * 3600), 1)
    else:
        ttl_seconds = max(int(settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60), 60)

    now = int(time.time())
    header = {"alg": settings.JWT_ALGORITHM, "typ": "JWT"}
    payload = payload_data.copy()
    payload.setdefault("jti", str(uuid.uuid4()))
    payload.setdefault("typ", "access")
    payload.setdefault("iss", settings.JWT_ISSUER)
    payload.setdefault("aud", settings.JWT_AUDIENCE)
    payload.setdefault("authz_ver", 1)
    payload["iat"] = now
    payload["exp"] = now + ttl_seconds

    header_b64 = _b64_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))

    signing_input = f"{header_b64}.{payload_b64}".encode("utf-8")
    signature = hmac.new(settings.JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    sig_b64 = _b64_encode(signature)

    return f"{header_b64}.{payload_b64}.{sig_b64}"


def create_user_access_token(
    user: Any,
    session_id: str,
    expires_minutes: Optional[int] = None,
) -> Tuple[str, str, int]:
    ttl_minutes = expires_minutes if expires_minutes is not None else settings.ACCESS_TOKEN_EXPIRE_MINUTES
    ttl_seconds = max(int(ttl_minutes * 60), 60)
    jti = str(uuid.uuid4())
    scopes = get_scopes_for_user(user)
    is_internal = bool(user.department.is_internal) if getattr(user, "department", None) else True
    payload = {
        "sub": user.id,
        "username": user.username,
        "role": user.system_role,
        "dept_id": user.department_id,
        "is_internal": is_internal,
        "scopes": scopes,
        "authz_ver": int(getattr(user, "authz_version", 1) or 1),
        "sid": session_id,
        "jti": jti,
        "typ": "access",
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
    }
    token = create_access_token(payload, expires_minutes=ttl_minutes)
    return token, jti, ttl_seconds


def create_section_collab_token(
    user: Any,
    task_id: str,
    doc_id: str,
    section_id: str,
    permission: str,
    can_edit: bool,
    draft_ver: int,
    expires_minutes: Optional[int] = None,
) -> Tuple[str, str, int]:
    """
    Phát hành Document Collaboration Token ngắn hạn, giới hạn đúng 1 đề mục (section_id).
    Tách biệt hoàn toàn khỏi Access Token (Auth/RBAC) bằng secret, typ và aud riêng.
    """
    ttl_minutes = expires_minutes if expires_minutes is not None else settings.COLLAB_TOKEN_EXPIRE_MINUTES
    ttl_seconds = max(int(ttl_minutes * 60), 30)
    now = int(time.time())
    jti = str(uuid.uuid4())
    header = {"alg": settings.JWT_ALGORITHM, "typ": "JWT"}
    payload = {
        "sub": user.id,
        "username": user.username,
        "authz_ver": int(getattr(user, "authz_version", 1) or 1),
        "task_id": task_id,
        "doc_id": doc_id,
        "section_id": section_id,
        "perm": permission,
        "can_edit": bool(can_edit),
        "draft_ver": int(draft_ver),
        "jti": jti,
        "typ": "collab",
        "iss": settings.JWT_ISSUER,
        "aud": settings.COLLAB_JWT_AUDIENCE,
        "iat": now,
        "exp": now + ttl_seconds,
    }
    header_b64 = _b64_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("utf-8")
    signature = hmac.new(settings.COLLAB_JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    token = f"{header_b64}.{payload_b64}.{_b64_encode(signature)}"
    return token, jti, ttl_seconds


def create_document_collab_token(
    user: Any,
    task_id: str,
    doc_id: str,
    expires_minutes: Optional[int] = None,
) -> Tuple[str, str, int]:
    """
    Phát hành Document Collaboration Token ngắn hạn cấp tài liệu (doc_id).
    Gửi 1 lần duy nhất lúc mở WebSocket handshake để theo dõi và cộng tác real-time mọi đề mục trong văn bản.
    """
    ttl_minutes = expires_minutes if expires_minutes is not None else settings.COLLAB_TOKEN_EXPIRE_MINUTES
    ttl_seconds = max(int(ttl_minutes * 60), 30)
    now = int(time.time())
    jti = str(uuid.uuid4())
    header = {"alg": settings.JWT_ALGORITHM, "typ": "JWT"}
    payload = {
        "sub": user.id,
        "username": user.username,
        "authz_ver": int(getattr(user, "authz_version", 1) or 1),
        "task_id": task_id,
        "doc_id": doc_id,
        "scope": "document",
        "jti": jti,
        "typ": "collab",
        "iss": settings.JWT_ISSUER,
        "aud": settings.COLLAB_JWT_AUDIENCE,
        "iat": now,
        "exp": now + ttl_seconds,
    }
    header_b64 = _b64_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("utf-8")
    signature = hmac.new(settings.COLLAB_JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    token = f"{header_b64}.{payload_b64}.{_b64_encode(signature)}"
    return token, jti, ttl_seconds


async def verify_document_collab_token(
    token: str,
    expected_doc_id: str,
    db: AsyncSession,
    expected_user_id: Optional[str] = None,
) -> Tuple[Any, Dict[str, Any]]:
    """Xác thực Document Collab Token theo đúng doc_id và kiểm tra authz_ver tức thời."""
    from backend.app.models.entities import User

    payload = decode_collab_token(token)
    user_id = payload.get("sub")
    jti = payload.get("jti")
    token_ver = payload.get("authz_ver")
    token_doc_id = payload.get("doc_id")

    if not user_id or not jti or token_ver is None or not token_doc_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Collab Token thiếu thông tin định danh tài liệu"},
        )

    if expected_user_id and user_id != expected_user_id:
        raise ForbiddenActionError("Collab Token không thuộc về phiên người dùng hiện tại")

    if token_doc_id != expected_doc_id:
        raise ForbiddenActionError("Collab Token không có hiệu lực cho văn bản này")

    if await token_store.is_jti_revoked(jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_REVOKED", "message": "Collab Token đã bị thu hồi"},
        )

    cached_ver = await token_store.get_authz_version(user_id)
    if cached_ver is not None and int(token_ver) != int(cached_ver):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTHZ_VERSION_STALE", "message": "Quyền hạn đã thay đổi, cần làm mới phiên đăng nhập"},
        )

    res = await db.execute(select(User).options(selectinload(User.department)).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Tài khoản không tồn tại hoặc đã bị khóa"},
        )

    db_ver = int(getattr(user, "authz_version", 1) or 1)
    await token_store.set_authz_version(user.id, db_ver)
    if int(token_ver) != db_ver:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTHZ_VERSION_STALE", "message": "Quyền hạn đã thay đổi, cần làm mới phiên đăng nhập"},
        )

    return user, payload


def decode_collab_token(token: str) -> Dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Collab Token không đúng định dạng"},
        )
    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64_decode(header_b64).decode("utf-8"))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Không thể đọc Header của Collab Token"},
        )

    if header.get("alg") != settings.JWT_ALGORITHM or header.get("typ") != "JWT":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Thuật toán hoặc định dạng Collab Token không hợp lệ"},
        )

    signing_input = f"{header_b64}.{payload_b64}".encode("utf-8")
    expected_sig = hmac.new(settings.COLLAB_JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(sig_b64, _b64_encode(expected_sig)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Chữ ký Collab Token không hợp lệ"},
        )

    try:
        payload = json.loads(_b64_decode(payload_b64).decode("utf-8"))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Không thể giải mã dữ liệu Collab Token"},
        )

    if payload.get("typ") != "collab" or payload.get("aud") != settings.COLLAB_JWT_AUDIENCE:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Token không thuộc phạm vi cộng tác đề mục"},
        )

    if payload.get("iss") != settings.JWT_ISSUER:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Collab Token không thuộc hệ thống phát hành hợp lệ"},
        )

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or time.time() > exp:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "COLLAB_TOKEN_EXPIRED", "message": "Collab Token đã hết hạn, vui lòng xin cấp lại"},
        )

    return payload


async def verify_collab_token(
    token: str,
    expected_section_id: str,
    db: AsyncSession,
    expected_user_id: Optional[str] = None,
    require_edit: bool = False,
) -> Tuple[Any, Dict[str, Any]]:
    """
    Xác thực Collab Token theo đúng section_id, kiểm tra authz_ver tức thời và trạng thái user.
    """
    from backend.app.models.entities import User

    payload = decode_collab_token(token)
    user_id = payload.get("sub")
    jti = payload.get("jti")
    token_ver = payload.get("authz_ver")
    token_section_id = payload.get("section_id")

    if not user_id or not jti or token_ver is None or not token_section_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_COLLAB_TOKEN", "message": "Collab Token thiếu thông tin định danh"},
        )

    if expected_user_id and user_id != expected_user_id:
        raise ForbiddenActionError("Collab Token không thuộc về phiên người dùng hiện tại")

    if token_section_id != expected_section_id:
        raise ForbiddenActionError("Collab Token không có hiệu lực cho đề mục này")

    if require_edit and not payload.get("can_edit"):
        raise ForbiddenActionError("Collab Token chỉ có quyền xem/góp ý, không có quyền sửa đề mục này")

    if await token_store.is_jti_revoked(jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_REVOKED", "message": "Collab Token đã bị thu hồi"},
        )

    cached_ver = await token_store.get_authz_version(user_id)
    if cached_ver is not None and int(token_ver) != int(cached_ver):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTHZ_VERSION_STALE", "message": "Quyền hạn đã thay đổi, cần làm mới phiên đăng nhập"},
        )

    res = await db.execute(select(User).options(selectinload(User.department)).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Tài khoản không tồn tại hoặc đã bị khóa"},
        )

    db_ver = int(getattr(user, "authz_version", 1) or 1)
    await token_store.set_authz_version(user.id, db_ver)
    if int(token_ver) != db_ver:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTHZ_VERSION_STALE", "message": "Quyền hạn đã thay đổi, cần làm mới phiên đăng nhập"},
        )

    return user, payload


def decode_access_token(token: str) -> Dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Token không đúng định dạng"},
        )
    header_b64, payload_b64, sig_b64 = parts

    try:
        header = json.loads(_b64_decode(header_b64).decode("utf-8"))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Không thể đọc Header của Token"},
        )

    # Chống tấn công hạ cấp thuật toán (alg=none hoặc thuật toán khác)
    if header.get("alg") != settings.JWT_ALGORITHM or header.get("typ") != "JWT":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Thuật toán hoặc định dạng Token không được chấp nhận"},
        )

    signing_input = f"{header_b64}.{payload_b64}".encode("utf-8")
    expected_sig = hmac.new(settings.JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    expected_sig_b64 = _b64_encode(expected_sig)

    if not hmac.compare_digest(sig_b64, expected_sig_b64):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Chữ ký Token không hợp lệ"},
        )

    try:
        payload = json.loads(_b64_decode(payload_b64).decode("utf-8"))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Không thể giải mã dữ liệu Token"},
        )

    if payload.get("typ") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Loại Token không hợp lệ"},
        )

    if payload.get("iss") != settings.JWT_ISSUER or payload.get("aud") != settings.JWT_AUDIENCE:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Token không thuộc hệ thống phát hành hợp lệ"},
        )

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or time.time() > exp:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_EXPIRED", "message": "Phiên làm việc Token đã hết hạn"},
        )

    return payload


async def _check_session_replaced(db: AsyncSession, session_id: Optional[str]) -> bool:
    if not session_id:
        return False
    from backend.app.models.entities import UserSession

    res = await db.execute(
        select(UserSession.is_revoked, UserSession.revoked_reason).where(UserSession.id == session_id)
    )
    row = res.first()
    return bool(row and row[0] and row[1] == "REPLACED_BY_NEW_LOGIN")


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
):
    from backend.app.models.entities import User

    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Yêu cầu đăng nhập để truy cập"},
        )

    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    jti = payload.get("jti")
    token_ver = payload.get("authz_ver")

    if not user_id or not jti or token_ver is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Token thiếu thông tin định danh hoặc phiên bản quyền"},
        )

    if await token_store.is_jti_revoked(jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_REVOKED", "message": "Phiên đăng nhập đã bị thu hồi"},
        )

    # Kiểm tra nhanh authz_ver qua cache trước khi chạm DB
    cached_ver = await token_store.get_authz_version(user_id)
    if cached_ver is not None and int(token_ver) != int(cached_ver):
        if await _check_session_replaced(db, payload.get("sid")):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "SESSION_REPLACED",
                    "message": "Tài khoản của bạn đã được đăng nhập trên một thiết bị khác. Phiên làm việc hiện tại đã bị đăng xuất, vui lòng đăng nhập lại.",
                },
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTHZ_VERSION_STALE", "message": "Quyền hạn đã thay đổi, cần làm mới phiên đăng nhập"},
        )

    query = select(User).options(selectinload(User.department)).where(User.id == user_id)
    result = await db.execute(query)
    user = result.scalar_one_or_none()

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Tài khoản không tồn tại hoặc đã bị khóa"},
        )

    db_ver = int(getattr(user, "authz_version", 1) or 1)
    await token_store.set_authz_version(user.id, db_ver)

    if int(token_ver) != db_ver or payload.get("role") != user.system_role:
        if await _check_session_replaced(db, payload.get("sid")):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "SESSION_REPLACED",
                    "message": "Tài khoản của bạn đã được đăng nhập trên một thiết bị khác. Phiên làm việc hiện tại đã bị đăng xuất, vui lòng đăng nhập lại.",
                },
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTHZ_VERSION_STALE", "message": "Quyền hạn đã thay đổi, cần làm mới phiên đăng nhập"},
        )

    # Gắn claims đã xác thực lên đối tượng request-scoped để phục vụ require_scopes & logout
    setattr(user, "_token_claims", payload)
    return user


def require_scopes(*required_scopes: str):
    async def _scope_dependency(current_user=Depends(get_current_user)):
        claims = getattr(current_user, "_token_claims", {}) or {}
        token_scopes = set(claims.get("scopes") or [])
        missing = [s for s in required_scopes if s not in token_scopes]
        if missing:
            raise ForbiddenActionError(
                f"Phiên làm việc không đủ phạm vi quyền ({', '.join(missing)}) để thực hiện thao tác này"
            )
        return current_user

    return _scope_dependency


async def bump_user_authz_version(db: AsyncSession, user_id: str) -> Optional[int]:
    from backend.app.models.entities import User

    if not user_id:
        return None
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user:
        return None
    user.authz_version = int(getattr(user, "authz_version", 1) or 1) + 1
    await db.flush()
    await token_store.set_authz_version(user.id, user.authz_version)
    return user.authz_version


async def revoke_user_sessions(db: AsyncSession, user_id: str, reason: str = "REVOKED") -> None:
    from backend.app.models.entities import UserSession, utc_now_naive

    if not user_id:
        return
    await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.is_revoked == False)
        .values(is_revoked=True, revoked_reason=reason, revoked_at=utc_now_naive())
    )
    await db.flush()
