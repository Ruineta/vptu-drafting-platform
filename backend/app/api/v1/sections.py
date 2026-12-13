import asyncio
import re
from typing import Any, Dict, List, Optional

from fastapi import (
    APIRouter,
    Body,
    Depends,
    Header,
    HTTPException,
    Query,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.database import AsyncSessionLocal, ensure_db_ready, get_db
from backend.app.core.errors import ForbiddenActionError, NotFoundError, ValidationError
from backend.app.core.security import (
    create_document_collab_token,
    create_section_collab_token,
    get_current_user,
    security_scheme,
    verify_collab_token,
    verify_document_collab_token,
)
from backend.app.models.entities import Document, DocumentSection, Task, User
from backend.app.schemas.schemas import (
    CollabTokenResponse,
    DocumentCollabTokenResponse,
    SectionAutoMergeRequest,
    SectionAutoMergeResponse,
    SectionContentUpdateRequest,
    SectionDTO,
    SectionRevisionDTO,
    SectionYjsStateResponse,
    SectionYjsSyncRequest,
    SectionYjsSyncResponse,
)
from backend.app.services.lock_manager import SectionLockManager
from backend.app.services.permission_service import PermissionService
from backend.app.services.section_service import SectionService
from backend.app.services.yjs_collab_service import (
    YjsCollabService,
    document_room_hub,
    section_room_hub,
)

router = APIRouter(tags=["Documents & Sections"])


def _parse_if_match_version(if_match: Optional[str]) -> Optional[int]:
    """Đọc số phiên bản draft_ver từ HTTP Header If-Match (hỗ trợ '5', '"5"', 'W/"5"')."""
    if not if_match:
        return None
    cleaned = if_match.strip()
    match = re.fullmatch(r'(?:W/)?"?(\d+)"?', cleaned)
    if not match:
        raise ValidationError("Header If-Match không hợp lệ (định dạng chuẩn: '\"<version>\"' hoặc 'W/\"<version>\"')")
    return int(match.group(1))


def _set_version_etag(response: Response, version_no: int) -> None:
    response.headers["ETag"] = f'"{int(version_no)}"'


async def _resolve_collab_or_access_user(
    section_id: str,
    db: AsyncSession,
    collab_token: Optional[str],
    credentials: Optional[HTTPAuthorizationCredentials],
    require_edit: bool = False,
) -> tuple[User, Optional[Dict[str, Any]]]:
    """
    Xác thực linh hoạt cho endpoint cộng tác đề mục:
    - Nếu gửi X-Collab-Token: kiểm tra nghiêm ngặt typ='collab', section_id, authz_ver và quyền can_edit.
    - Nếu gửi kèm cả Bearer Access Token: đảm bảo sub khớp cùng người dùng.
    - Nếu không gửi X-Collab-Token: fallback sang Bearer Access Token để tương thích ngược.
    """
    access_user: Optional[User] = None
    if credentials and credentials.credentials:
        access_user = await get_current_user(credentials=credentials, db=db)

    if collab_token:
        collab_user, collab_claims = await verify_collab_token(
            token=collab_token,
            expected_section_id=section_id,
            db=db,
            expected_user_id=access_user.id if access_user else None,
            require_edit=require_edit,
        )
        return collab_user, collab_claims

    if access_user:
        return access_user, None

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail={"code": "UNAUTHENTICATED", "message": "Yêu cầu Access Token hoặc Collab Token hợp lệ"},
    )


async def _load_section_context(db: AsyncSession, section_id: str):
    res_s = await db.execute(select(DocumentSection).where(DocumentSection.id == section_id))
    section = res_s.scalar_one_or_none()
    if not section:
        raise NotFoundError("Không tìm thấy đề mục")
    res_d = await db.execute(select(Document).where(Document.id == section.document_id))
    doc = res_d.scalar_one_or_none()
    if not doc:
        raise NotFoundError("Không tìm thấy văn bản")
    res_t = await db.execute(select(Task).where(Task.id == doc.task_id))
    task = res_t.scalar_one_or_none()
    if not task:
        raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")
    return section, doc, task


@router.get("/tasks/{task_id}/sections", response_model=List[SectionDTO])
async def list_task_sections(
    task_id: str,
    kind: str = Query("DU_THAO"),
    version: str = Query("V1"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lấy danh sách đề mục trực tiếp theo task_id, kind và version"""
    return await SectionService.list_task_sections(db, task_id, kind, version, current_user)


@router.post("/tasks/{task_id}/to-trinh/init", response_model=List[SectionDTO])
async def init_task_to_trinh(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Khởi tạo Tờ trình kèm theo dự thảo với cấu trúc 4 phần chuẩn của văn bản Đảng"""
    return await SectionService.init_to_trinh(db, task_id, current_user)


@router.put("/tasks/{task_id}/to-trinh/sections", response_model=List[SectionDTO])
async def update_task_to_trinh_sections(
    task_id: str,
    payload: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Cập nhật cấu trúc các mục của Tờ trình kèm theo"""
    sections_data = payload.get("sections", [])
    return await SectionService.update_to_trinh_sections(db, task_id, sections_data, current_user)


@router.get("/sections/{section_id}", response_model=SectionDTO)
async def get_section_detail(
    section_id: str,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lấy thông tin chi tiết một đề mục theo section_id kèm header ETag phiên bản"""
    dto = await SectionService.get_section_detail(db, section_id, current_user)
    _set_version_etag(response, dto.version_no)
    return dto


@router.post("/sections/{section_id}/collab-token", response_model=CollabTokenResponse)
async def issue_section_collab_token(
    section_id: str,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Cấp Document Collaboration Token ngắn hạn, giới hạn duy nhất cho 1 đề mục (section_id).
    Tách biệt hoàn toàn khỏi Access Token (Auth/RBAC).
    """
    section, doc, task = await _load_section_context(db, section_id)
    if not await PermissionService.can_view_task(db, task, current_user):
        raise ForbiddenActionError("Bạn không có quyền truy cập đề mục này")

    perm, can_edit = await PermissionService.get_section_permission(db, section, doc, task, current_user)
    collab_token, _, expires_in = create_section_collab_token(
        user=current_user,
        task_id=task.id,
        doc_id=doc.id,
        section_id=section.id,
        permission=perm,
        can_edit=can_edit,
        draft_ver=section.version_no,
    )
    _set_version_etag(response, section.version_no)
    return CollabTokenResponse(
        collab_token=collab_token,
        token_type="collab",
        expires_in=expires_in,
        task_id=task.id,
        doc_id=doc.id,
        section_id=section.id,
        permission=perm,
        can_edit=can_edit,
        draft_ver=section.version_no,
    )


@router.post("/documents/{doc_id}/collab-token", response_model=DocumentCollabTokenResponse)
async def issue_document_collab_token(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Cấp 1 Document Collaboration Token ngắn hạn cho toàn bộ văn bản (doc_id).
    Dùng 1 lần lúc bắt tay WebSocket để vừa gõ cộng tác real-time vừa theo dõi mọi đề mục khác.
    """
    res_d = await db.execute(select(Document).where(Document.id == doc_id))
    doc = res_d.scalar_one_or_none()
    if not doc:
        raise NotFoundError("Không tìm thấy văn bản")

    res_t = await db.execute(select(Task).where(Task.id == doc.task_id))
    task = res_t.scalar_one_or_none()
    if not task:
        raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

    if not await PermissionService.can_view_task(db, task, current_user):
        raise ForbiddenActionError("Bạn không có quyền truy cập văn bản này")

    res_s = await db.execute(
        select(DocumentSection)
        .where(DocumentSection.document_id == doc.id)
        .order_by(DocumentSection.order_index)
    )
    sections = res_s.scalars().all()
    editable_ids: List[str] = []
    for s in sections:
        _, can_edit = await PermissionService.get_section_permission(db, s, doc, task, current_user)
        if can_edit:
            editable_ids.append(s.id)

    collab_token, _, expires_in = create_document_collab_token(
        user=current_user,
        task_id=task.id,
        doc_id=doc.id,
    )
    return DocumentCollabTokenResponse(
        collab_token=collab_token,
        token_type="collab",
        expires_in=expires_in,
        task_id=task.id,
        doc_id=doc.id,
        editable_section_ids=editable_ids,
    )


@router.get("/documents/{doc_id}/sections", response_model=List[SectionDTO])
async def list_document_sections(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """UC06, SC07: Lấy danh sách các đề mục của văn bản cùng quyền hạn can_edit và trạng thái khóa"""
    return await SectionService.list_document_sections(db, doc_id, current_user)


@router.put("/sections/{section_id}/content", response_model=SectionDTO)
async def update_section_content(
    section_id: str,
    req: SectionContentUpdateRequest,
    response: Response,
    if_match: Optional[str] = Header(None, alias="If-Match"),
    x_collab_token: Optional[str] = Header(None, alias="X-Collab-Token"),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
):
    """
    UC06, SC07: Lưu nội dung đề mục đang biên tập.
    Ưu tiên đọc draft_ver từ header If-Match (fallback req.base_version) và hỗ trợ X-Collab-Token.
    """
    actor, _ = await _resolve_collab_or_access_user(
        section_id=section_id,
        db=db,
        collab_token=x_collab_token,
        credentials=credentials,
        require_edit=True,
    )
    header_ver = _parse_if_match_version(if_match)
    effective_base_version = header_ver if header_ver is not None else req.base_version

    dto = await SectionService.update_section_content(
        db,
        section_id,
        req.content_html,
        req.lock_token,
        effective_base_version,
        actor,
        req.force_overwrite,
    )
    _set_version_etag(response, dto.version_no)
    return dto


@router.post("/sections/{section_id}/auto-merge", response_model=SectionAutoMergeResponse)
async def auto_merge_section_content(
    section_id: str,
    req: SectionAutoMergeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """UC06: Tự động hợp nhất 3 chiều (3-Way Merge) cho fallback chế độ lưu snapshot HTML"""
    data = await SectionService.auto_merge_section_content(
        db, section_id, req.my_content_html, req.base_version, current_user
    )
    return SectionAutoMergeResponse(**data)


# --- Yjs / CRDT Collaboration Sync Endpoints ---
@router.get("/sections/{section_id}/yjs-state", response_model=SectionYjsStateResponse)
async def get_section_yjs_state(
    section_id: str,
    response: Response,
    x_collab_token: Optional[str] = Header(None, alias="X-Collab-Token"),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
):
    """Lấy trạng thái Yjs CRDT nhị phân (Base64) và state vector hiện tại của đề mục"""
    actor, _ = await _resolve_collab_or_access_user(
        section_id=section_id,
        db=db,
        collab_token=x_collab_token,
        credentials=credentials,
        require_edit=False,
    )
    data = await YjsCollabService.get_state(db, section_id, actor)
    _set_version_etag(response, data["draft_ver"])
    return SectionYjsStateResponse(**data)


@router.post("/sections/{section_id}/yjs-sync", response_model=SectionYjsSyncResponse)
async def sync_section_yjs(
    section_id: str,
    req: SectionYjsSyncRequest,
    response: Response,
    if_match: Optional[str] = Header(None, alias="If-Match"),
    x_collab_token: Optional[str] = Header(None, alias="X-Collab-Token"),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
):
    """
    Đồng bộ cộng tác bằng Yjs / CRDT (YATA).
    Khi nhiều client gửi các request với draft_ver khác nhau, CRDT tự động hợp nhất delta
    dựa trên định danh (clientID, clock) và trả về đúng phần diff còn thiếu theo state_vector.
    """
    actor, collab_claims = await _resolve_collab_or_access_user(
        section_id=section_id,
        db=db,
        collab_token=x_collab_token,
        credentials=credentials,
        require_edit=bool(req.update_b64),
    )
    header_ver = _parse_if_match_version(if_match)
    client_draft_ver = (
        header_ver
        if header_ver is not None
        else (req.draft_ver if req.draft_ver is not None else (collab_claims.get("draft_ver") if collab_claims else None))
    )

    data = await YjsCollabService.sync_update(
        db=db,
        section_id=section_id,
        user=actor,
        update_b64=req.update_b64,
        state_vector_b64=req.state_vector_b64,
        client_draft_ver=client_draft_ver,
        content_html=req.content_html,
        create_revision=req.create_revision,
        force_resolve=req.force_resolve,
    )
    _set_version_etag(response, data["draft_ver"])
    return SectionYjsSyncResponse(**data)


@router.websocket("/ws/sections/{section_id}")
async def websocket_section_crdt(
    websocket: WebSocket,
    section_id: str,
    token: str = Query(..., description="Document Collaboration Token (typ=collab)"),
):
    """
    Kênh WebSocket đồng bộ Yjs CRDT tức thời cho từng đề mục.
    Bắt buộc xác thực bằng Document Collaboration Token ngắn hạn (?token=...).
    """
    await ensure_db_ready()
    async with AsyncSessionLocal() as db:
        try:
            actor, collab_claims = await verify_collab_token(
                token=token,
                expected_section_id=section_id,
                db=db,
                require_edit=False,
            )
            initial = await YjsCollabService.get_state(db, section_id, actor)
        except Exception as exc:
            await websocket.close(code=4401, reason=str(getattr(exc, "detail", "Unauthorized"))[:120])
            return

    await websocket.accept()
    await section_room_hub.join(section_id, websocket)
    await websocket.send_json({"type": "init", **initial})

    try:
        while True:
            try:
                msg = await asyncio.wait_for(
                    websocket.receive_json(),
                    timeout=settings.WS_IDLE_TIMEOUT_SECONDS,
                )
            except asyncio.TimeoutError:
                await websocket.close(code=4408, reason="HEARTBEAT_TIMEOUT")
                break

            msg_type = msg.get("type", "sync")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if msg_type == "sync":
                seq_id = msg.get("seq_id")
                async with AsyncSessionLocal() as db:
                    try:
                        # Xác thực lại collab token & authz_ver trên mỗi khung đồng bộ để thu hồi quyền tức thời
                        fresh_user, _ = await verify_collab_token(
                            token=token,
                            expected_section_id=section_id,
                            db=db,
                            require_edit=bool(msg.get("update_b64")),
                        )
                        result = await YjsCollabService.sync_update(
                            db=db,
                            section_id=section_id,
                            user=fresh_user,
                            update_b64=msg.get("update_b64"),
                            state_vector_b64=msg.get("state_vector_b64"),
                            client_draft_ver=msg.get("draft_ver", collab_claims.get("draft_ver")),
                            content_html=msg.get("content_html"),
                            create_revision=bool(msg.get("create_revision", False)),
                            force_resolve=bool(msg.get("force_resolve", False)),
                            realtime_mode=True,
                            exclude_ws=websocket,
                        )
                        await db.commit()
                        ack_payload: Dict[str, Any] = {"type": "sync_ack", **result}
                        if seq_id is not None:
                            ack_payload["seq_id"] = seq_id
                        await websocket.send_json(ack_payload)
                    except Exception as exc:
                        await db.rollback()
                        err_detail = getattr(exc, "detail", {"code": "SYNC_ERROR", "message": str(exc)})
                        err_payload: Dict[str, Any] = {"type": "error", "error": err_detail}
                        if seq_id is not None:
                            err_payload["seq_id"] = seq_id
                        await websocket.send_json(err_payload)
                        if getattr(exc, "status_code", None) == 401:
                            await websocket.close(code=4401, reason="AUTHZ_VERSION_STALE")
                            break
    except WebSocketDisconnect:
        pass
    finally:
        await section_room_hub.leave(section_id, websocket)


@router.websocket("/ws/documents/{doc_id}")
async def websocket_document_crdt(
    websocket: WebSocket,
    doc_id: str,
    token: str = Query(..., description="Document Collaboration Token (scope=document, typ=collab)"),
):
    """
    Kênh WebSocket cộng tác real-time cấp tài liệu (Google Docs mode):
    - Xác thực Document Collab Token 1 lần lúc handshake (không gửi lại JWT theo từng phím gõ).
    - Hỗ trợ nhiều người gõ cùng lúc 1 đề mục bằng Yjs CRDT không bị khóa mềm chặn.
    - Phát tán tức thì thay đổi của bất kỳ đề mục nào tới toàn bộ người đang xem/sửa các đề mục khác trong cùng doc_id.
    """
    await ensure_db_ready()
    async with AsyncSessionLocal() as db:
        try:
            actor, _ = await verify_document_collab_token(token=token, expected_doc_id=doc_id, db=db)
            initial_sections = await YjsCollabService.get_document_states(db, doc_id, actor)
        except Exception as exc:
            await websocket.close(code=4401, reason=str(getattr(exc, "detail", "Unauthorized"))[:120])
            return

    await websocket.accept()
    await document_room_hub.join(doc_id, websocket)
    allowed_section_ids = {s["section_id"] for s in initial_sections if s.get("section_id")}
    editable_section_ids = {
        s["section_id"] for s in initial_sections if s.get("section_id") and s.get("can_edit")
    }
    await websocket.send_json(
        {
            "type": "init",
            "doc_id": doc_id,
            "sections": initial_sections,
        }
    )

    sync_queue: asyncio.Queue[Optional[Dict[str, Any]]] = asyncio.Queue()

    async def _sync_worker() -> None:
        while True:
            msg = await sync_queue.get()
            try:
                if msg is None:
                    return
                seq_id = msg.get("seq_id")
                target_section_id = msg.get("section_id")
                if not target_section_id:
                    err_payload: Dict[str, Any] = {
                        "type": "error",
                        "error": {"code": "VALIDATION_ERROR", "message": "Thiếu section_id"},
                    }
                    if seq_id is not None:
                        err_payload["seq_id"] = seq_id
                    await websocket.send_json(err_payload)
                    continue

                if target_section_id not in allowed_section_ids:
                    err_payload = {
                        "type": "error",
                        "section_id": target_section_id,
                        "error": {"code": "FORBIDDEN_ACTION", "message": "Đề mục không thuộc tài liệu đang kết nối"},
                    }
                    if seq_id is not None:
                        err_payload["seq_id"] = seq_id
                    await websocket.send_json(err_payload)
                    continue

                async with AsyncSessionLocal() as db:
                    try:
                        # Đảm bảo authz_ver vẫn hợp lệ (chặn tức thời nếu Admin vừa đổi quyền/khóa tài khoản)
                        fresh_user, _ = await verify_document_collab_token(
                            token=token,
                            expected_doc_id=doc_id,
                            db=db,
                        )
                        result = await YjsCollabService.sync_update(
                            db=db,
                            section_id=target_section_id,
                            user=fresh_user,
                            update_b64=msg.get("update_b64"),
                            state_vector_b64=msg.get("state_vector_b64"),
                            client_draft_ver=msg.get("draft_ver"),
                            content_html=msg.get("content_html"),
                            create_revision=bool(msg.get("create_revision", False)),
                            realtime_mode=True,
                            exclude_ws=websocket,
                        )
                        await db.commit()
                        ack_payload: Dict[str, Any] = {
                            "type": "checkpoint_saved" if msg.get("create_revision") else "sync_ack",
                            **result,
                        }
                        if seq_id is not None:
                            ack_payload["seq_id"] = seq_id
                        await websocket.send_json(ack_payload)
                    except Exception as exc:
                        await db.rollback()
                        err_detail = getattr(exc, "detail", {"code": "SYNC_ERROR", "message": str(exc)})
                        err_payload = {
                            "type": "error",
                            "section_id": target_section_id,
                            "error": err_detail,
                        }
                        if seq_id is not None:
                            err_payload["seq_id"] = seq_id
                        try:
                            await websocket.send_json(err_payload)
                        except Exception:
                            pass
                        if getattr(exc, "status_code", None) == 401:
                            try:
                                await websocket.close(code=4401, reason="AUTHZ_VERSION_STALE")
                            except Exception:
                                pass
                            return
            finally:
                sync_queue.task_done()

    worker_task = asyncio.create_task(_sync_worker())

    try:
        while True:
            try:
                msg = await asyncio.wait_for(
                    websocket.receive_json(),
                    timeout=settings.WS_IDLE_TIMEOUT_SECONDS,
                )
            except asyncio.TimeoutError:
                await websocket.close(code=4408, reason="HEARTBEAT_TIMEOUT")
                break

            msg_type = msg.get("type", "sync")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if msg_type == "presence":
                await document_room_hub.broadcast(
                    section_id=doc_id,
                    message={
                        "type": "presence",
                        "doc_id": doc_id,
                        "section_id": msg.get("section_id"),
                        "actor_id": actor.id,
                        "actor_name": actor.full_name,
                        "anchor": msg.get("anchor"),
                        "head": msg.get("head"),
                    },
                    exclude=websocket,
                )
                continue

            if msg_type == "live_delta":
                target_section_id = msg.get("section_id")
                if target_section_id and target_section_id in editable_section_ids:
                    await document_room_hub.broadcast(
                        section_id=doc_id,
                        message={
                            "type": "section_update",
                            "doc_id": doc_id,
                            "section_id": target_section_id,
                            "update_b64": msg.get("update_b64") or "",
                            "content_html": msg.get("content_html") or "",
                            "actor_id": actor.id,
                            "actor_name": actor.full_name,
                            "live_only": True,
                        },
                        exclude=websocket,
                    )
                continue

            if msg_type == "sync":
                await sync_queue.put(msg)
    except WebSocketDisconnect:
        pass
    finally:
        await sync_queue.put(None)
        try:
            await asyncio.wait_for(worker_task, timeout=2.0)
        except Exception:
            worker_task.cancel()
        await document_room_hub.leave(doc_id, websocket)
        await document_room_hub.broadcast(
            section_id=doc_id,
            message={
                "type": "presence",
                "doc_id": doc_id,
                "section_id": None,
                "actor_id": actor.id,
                "actor_name": actor.full_name,
                "anchor": None,
                "head": None,
            },
            exclude=websocket,
        )


@router.get("/sections/{section_id}/revisions", response_model=List[SectionRevisionDTO])
async def list_section_revisions(
    section_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """UC13, SC11: Lịch sử các lần chỉnh sửa và phiên bản của đề mục"""
    return await SectionService.list_revisions(db, section_id, current_user)


# --- Soft Section Locking Endpoints ---
@router.post("/sections/{section_id}/lock", response_model=Dict[str, Any])
async def acquire_lock(
    section_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """UC06, SC07: Xin cấp phát khóa mềm cho đề mục (kiểm tra quyền can_edit trước khi cấp khóa)"""
    section, doc, task = await _load_section_context(db, section_id)
    if not await PermissionService.can_lock_section(db, section, doc, task, current_user):
        raise ForbiddenActionError("Bạn không có quyền khóa để chỉnh sửa đề mục này")
    return await SectionLockManager.acquire_lock(section_id, current_user.id, current_user.full_name)


@router.post("/sections/{section_id}/lock/heartbeat", response_model=Dict[str, Any])
async def renew_heartbeat(
    section_id: str,
    lock_token: Optional[str] = Query(None),
    payload: Optional[Dict[str, Any]] = Body(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """UC06, SC07: Gia hạn khóa mềm định kỳ 10s một lần"""
    section, doc, task = await _load_section_context(db, section_id)
    if not await PermissionService.can_lock_section(db, section, doc, task, current_user):
        raise ForbiddenActionError("Bạn không có quyền duy trì khóa chỉnh sửa đề mục này")
    token = lock_token or (payload.get("lock_token") if payload else "")
    return await SectionLockManager.renew_heartbeat(section_id, token, user_id=current_user.id)


@router.delete("/sections/{section_id}/lock", status_code=status.HTTP_204_NO_CONTENT)
async def release_lock(
    section_id: str,
    lock_token: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """UC06, SC07: Giải phóng khóa mềm khi hoàn tất hoặc thoát chế độ sửa"""
    section, doc, task = await _load_section_context(db, section_id)
    if not await PermissionService.can_view_task(db, task, current_user):
        raise ForbiddenActionError("Bạn không có quyền thao tác khóa trên đề mục này")
    released = await SectionLockManager.release_lock(
        section_id, lock_token, user_id=current_user.id, is_admin=PermissionService.is_admin(current_user)
    )
    if not released:
        curr = await SectionLockManager.get_lock_info(section_id, current_user.id)
        if curr and not curr["is_mine"]:
            raise ForbiddenActionError("Không thể giải phóng khóa mềm của cán bộ khác")
    return None
