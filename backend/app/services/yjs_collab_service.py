import asyncio
import base64
import json
import re
import uuid
from datetime import datetime
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import WebSocket
from pycrdt import Doc, Text, XmlFragment
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import (
    ForbiddenActionError,
    NotFoundError,
    SemanticConflictError,
    ValidationError,
)
from backend.app.models.entities import Document, DocumentSection, SectionRevision, Task, User
from backend.app.services.audit_logger import AuditLogger
from backend.app.services.permission_service import PermissionService


class SectionRoomHub:
    """Quản lý kết nối WebSocket theo phòng kèm cầu nối Redis Pub/Sub đa nút (dự phòng In-Memory)."""

    def __init__(self, hub_prefix: str = "sec") -> None:
        self._hub_prefix = hub_prefix
        self._node_id = uuid.uuid4().hex[:12]
        self._rooms: Dict[str, Set[WebSocket]] = {}
        self._sub_tasks: Dict[str, asyncio.Task] = {}
        self._lock = asyncio.Lock()
        self._redis = None
        self._redis_init_attempted = False

    def _channel(self, room_id: str) -> str:
        return f"ws:{self._hub_prefix}:{room_id}"

    async def _get_redis(self):
        if self._redis is not None:
            return self._redis
        if self._redis_init_attempted or not settings.REDIS_URL:
            return None
        self._redis_init_attempted = True
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
            await client.ping()
            self._redis = client
        except Exception:
            self._redis = None
        return self._redis

    async def _deliver_local(
        self,
        room_id: str,
        message: Dict[str, Any],
        exclude: Optional[WebSocket] = None,
    ) -> None:
        async with self._lock:
            peers = list(self._rooms.get(room_id, set()))
        stale: list[WebSocket] = []
        for peer in peers:
            if peer is exclude:
                continue
            try:
                await peer.send_json(message)
            except Exception:
                stale.append(peer)
        for peer in stale:
            await self.leave(room_id, peer)

    async def _listen_redis_channel(self, room_id: str, redis_client: Any) -> None:
        pubsub = redis_client.pubsub()
        channel = self._channel(room_id)
        try:
            await pubsub.subscribe(channel)
            while True:
                raw_msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                if raw_msg and raw_msg.get("type") == "message":
                    try:
                        envelope = json.loads(raw_msg["data"])
                        if envelope.get("origin") == self._node_id:
                            continue
                        payload = envelope.get("payload")
                        if isinstance(payload, dict):
                            await self._deliver_local(room_id, payload)
                    except Exception:
                        pass
                await asyncio.sleep(0.01)
        except asyncio.CancelledError:
            raise
        except Exception:
            pass
        finally:
            try:
                await pubsub.unsubscribe(channel)
            except Exception:
                pass
            try:
                await pubsub.close()
            except Exception:
                pass

    async def join(self, section_id: str, ws: WebSocket) -> None:
        need_sub = False
        async with self._lock:
            self._rooms.setdefault(section_id, set()).add(ws)
            if section_id not in self._sub_tasks:
                need_sub = True
        if need_sub:
            redis_client = await self._get_redis()
            if redis_client is not None:
                async with self._lock:
                    if section_id in self._rooms and section_id not in self._sub_tasks:
                        self._sub_tasks[section_id] = asyncio.create_task(
                            self._listen_redis_channel(section_id, redis_client)
                        )

    async def leave(self, section_id: str, ws: WebSocket) -> None:
        task_to_cancel: Optional[asyncio.Task] = None
        async with self._lock:
            peers = self._rooms.get(section_id)
            if peers:
                peers.discard(ws)
                if not peers:
                    self._rooms.pop(section_id, None)
                    task_to_cancel = self._sub_tasks.pop(section_id, None)
        if task_to_cancel is not None:
            task_to_cancel.cancel()
            try:
                await task_to_cancel
            except (asyncio.CancelledError, Exception):
                pass

    async def broadcast(self, section_id: str, message: Dict[str, Any], exclude: Optional[WebSocket] = None) -> None:
        await self._deliver_local(section_id, message, exclude=exclude)
        redis_client = await self._get_redis()
        if redis_client is not None:
            try:
                await redis_client.publish(
                    self._channel(section_id),
                    json.dumps({"origin": self._node_id, "payload": message}),
                )
            except Exception:
                pass


section_room_hub = SectionRoomHub(hub_prefix="sec")
document_room_hub = SectionRoomHub(hub_prefix="doc")


def _decode_b64(raw: Optional[str], field_name: str) -> Optional[bytes]:
    if not raw:
        return None
    try:
        return base64.b64decode(raw, validate=True)
    except Exception as exc:
        raise ValidationError(f"Dữ liệu nhị phân {field_name} không hợp lệ (yêu cầu Base64)") from exc


def _encode_b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def load_section_doc(yjs_state: Optional[bytes]) -> Doc:
    """Nạp pycrdt.Doc từ trạng thái nhị phân đã lưu (tương thích wire format Yjs v1)."""
    doc = Doc()
    if yjs_state:
        doc.apply_update(yjs_state)
    return doc


def _normalize_markup_to_text(raw: str) -> str:
    """Chuyển HTML/XML ProseMirror thành văn bản phẳng giữ nguyên ranh giới đoạn."""
    if not raw:
        return ""
    text = re.sub(r"</(?:p|paragraph|h[1-6]|heading|li|listItem|blockquote|div|tr)>", "\n", raw, flags=re.IGNORECASE)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n+", "\n", text)
    return text.strip()


def extract_doc_plain_text(doc: Doc, fallback_html: str = "") -> str:
    """
    Trích văn bản phẳng từ pycrdt.Doc (hỗ trợ cả XmlFragment 'default' của Tiptap
    lẫn Text 'content' thuần). Dùng để đối chiếu overlap độc lập với payload HTML.
    """
    xml_raw = str(doc.get("default", type=XmlFragment))
    if xml_raw:
        return _normalize_markup_to_text(xml_raw)
    txt_raw = str(doc.get("content", type=Text))
    if txt_raw:
        return _normalize_markup_to_text(txt_raw)
    return _normalize_markup_to_text(fallback_html)


def _tokenize_with_newlines(text: str) -> List[str]:
    return re.findall(r"\n|\S+", text)


def _join_tokens(tokens: List[str]) -> str:
    return " ".join(tokens).replace(" \n ", "\n").replace(" \n", "\n").replace("\n ", "\n").strip()


def _extract_edit_ops(base_tokens: List[str], target_tokens: List[str]) -> List[Tuple[str, int, int, List[str]]]:
    matcher = SequenceMatcher(None, base_tokens, target_tokens, autojunk=False)
    return [
        (tag, i1, i2, target_tokens[j1:j2])
        for tag, i1, i2, j1, j2 in matcher.get_opcodes()
        if tag != "equal"
    ]


def _ops_overlap(op_a: Tuple[str, int, int, List[str]], op_b: Tuple[str, int, int, List[str]]) -> bool:
    """Kiểm tra 2 thao tác chỉnh sửa trên hệ tọa độ của Base có giao nhau về ngữ nghĩa không."""
    tag_a, a1, a2, tok_a = op_a
    tag_b, b1, b2, tok_b = op_b

    # Cả 2 cùng sửa ra đúng một nội dung tại đúng một vị trí -> idempotent, không phải xung đột
    if a1 == b1 and a2 == b2 and tok_a == tok_b:
        return False

    # Cả 2 cùng chèn vào đúng 1 vị trí (ví dụ: Hello [beautiful|dark] world)
    if tag_a == "insert" and tag_b == "insert":
        return a1 == b1

    # 1 bên chèn tại điểm p, bên kia sửa/xóa đoạn [x, y) bao trùm hoặc sát ranh giới p
    if tag_a == "insert":
        return b1 <= a1 <= b2
    if tag_b == "insert":
        return a1 <= b1 <= a2

    # Cả 2 cùng xóa/thay thế giao nhau trên đoạn [a1, a2) và [b1, b2) (ví dụ: 30 -> 60 vs 90)
    return max(a1, b1) < min(a2, b2)


def detect_semantic_overlaps(base_text: str, server_text: str, client_text: str) -> List[Dict[str, str]]:
    """
    Lọc ra các vùng bị sửa đè giao nhau giữa nhánh Server (Base -> Server) và nhánh Client (Base -> Client).
    - Trả về [] nếu 2 nhánh sửa ở các vùng tách biệt -> an toàn cho Yjs CRDT tự hợp nhất.
    - Trả về danh sách vùng overlap nếu 2 nhánh cùng đụng một vị trí/từ/câu -> chặn Semantic Conflict.
    """
    if server_text == client_text:
        return []

    base_tokens = _tokenize_with_newlines(base_text)
    server_tokens = _tokenize_with_newlines(server_text)
    client_tokens = _tokenize_with_newlines(client_text)

    server_ops = _extract_edit_ops(base_tokens, server_tokens)
    client_ops = _extract_edit_ops(base_tokens, client_tokens)

    overlaps: List[Dict[str, str]] = []
    for op_s in server_ops:
        for op_c in client_ops:
            if _ops_overlap(op_s, op_c):
                start = min(op_s[1], op_c[1])
                end = max(op_s[2], op_c[2])
                ctx_start = max(0, start - 3)
                ctx_end = min(len(base_tokens), end + 3)
                overlaps.append(
                    {
                        "base_excerpt": _join_tokens(base_tokens[start:end]) or _join_tokens(base_tokens[ctx_start:ctx_end]),
                        "server_excerpt": _join_tokens(op_s[3]),
                        "client_excerpt": _join_tokens(op_c[3]),
                    }
                )
    return overlaps


class YjsCollabService:
    """
    Dịch vụ cộng tác Hybrid: Yjs CRDT (YATA) + Application-level Semantic Conflict Guard.
    - Nếu 2 client lệch draft_ver sửa ở 2 vùng khác nhau: CRDT tự động hợp nhất và đồng bộ diff theo state_vector.
    - Nếu 2 client lệch draft_ver sửa đè vào cùng 1 vùng (overlap): chặn bằng 409 SEMANTIC_CONFLICT để cán bộ xác nhận.
    """

    @staticmethod
    async def _load_context(
        db: AsyncSession,
        section_id: str,
        lock_for_update: bool = False,
    ) -> Tuple[DocumentSection, Document, Task]:
        stmt = select(DocumentSection).where(DocumentSection.id == section_id)
        if lock_for_update:
            stmt = stmt.with_for_update()
        res_s = await db.execute(stmt)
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

    @staticmethod
    async def _ensure_version_snapshot(
        db: AsyncSession,
        section: DocumentSection,
        version_no: int,
        yjs_state: Optional[bytes],
        content_html: str,
        editor_id: Optional[str],
    ) -> None:
        """Đảm bảo mọi mốc draft_ver đều có snapshot yjs_state trong SectionRevision làm Base cho overlap diff."""
        q_rev = (
            select(SectionRevision)
            .where(SectionRevision.section_id == section.id, SectionRevision.version_no == version_no)
            .order_by(SectionRevision.created_at.desc())
        )
        existing = (await db.execute(q_rev)).scalars().first()
        if existing:
            if yjs_state and not existing.yjs_state:
                existing.yjs_state = yjs_state
            return

        db.add(
            SectionRevision(
                id=f"rev-{uuid.uuid4().hex[:8]}",
                section_id=section.id,
                version_no=version_no,
                content_html=content_html or "",
                yjs_state=yjs_state,
                edited_by=editor_id,
                created_at=datetime.utcnow(),
            )
        )

    @staticmethod
    async def get_state(db: AsyncSession, section_id: str, user: User) -> Dict[str, Any]:
        section, doc, task = await YjsCollabService._load_context(db, section_id)
        if not await PermissionService.can_view_task(db, task, user):
            raise ForbiddenActionError("Bạn không có quyền truy cập đề mục này")

        ydoc = load_section_doc(section.yjs_state)
        return {
            "section_id": section.id,
            "draft_ver": section.version_no,
            "yjs_update_b64": _encode_b64(ydoc.get_update()),
            "state_vector_b64": _encode_b64(ydoc.get_state()),
            "content_html": section.content_html or "",
            "has_yjs_state": bool(section.yjs_state),
        }

    @staticmethod
    async def get_document_states(db: AsyncSession, doc_id: str, user: User) -> List[Dict[str, Any]]:
        """Lấy trạng thái Yjs CRDT của toàn bộ đề mục trong 1 văn bản lúc WebSocket handshake."""
        res_d = await db.execute(select(Document).where(Document.id == doc_id))
        doc = res_d.scalar_one_or_none()
        if not doc:
            raise NotFoundError("Không tìm thấy văn bản")

        res_t = await db.execute(select(Task).where(Task.id == doc.task_id))
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        if not await PermissionService.can_view_task(db, task, user):
            raise ForbiddenActionError("Bạn không có quyền truy cập văn bản này")

        res_s = await db.execute(
            select(DocumentSection)
            .where(DocumentSection.document_id == doc_id)
            .order_by(DocumentSection.order_index)
        )
        sections = res_s.scalars().all()
        states: List[Dict[str, Any]] = []
        for s in sections:
            _, can_edit = await PermissionService.get_section_permission(db, s, doc, task, user)
            ydoc = load_section_doc(s.yjs_state)
            states.append(
                {
                    "section_id": s.id,
                    "draft_ver": s.version_no,
                    "yjs_update_b64": _encode_b64(ydoc.get_update()),
                    "state_vector_b64": _encode_b64(ydoc.get_state()),
                    "content_html": s.content_html or "",
                    "has_yjs_state": bool(s.yjs_state),
                    "can_edit": can_edit,
                }
            )
        return states

    @staticmethod
    async def sync_update(
        db: AsyncSession,
        section_id: str,
        user: User,
        update_b64: Optional[str] = None,
        state_vector_b64: Optional[str] = None,
        client_draft_ver: Optional[int] = None,
        content_html: Optional[str] = None,
        create_revision: bool = False,
        force_resolve: bool = False,
        realtime_mode: bool = False,
        exclude_ws: Optional[WebSocket] = None,
    ) -> Dict[str, Any]:
        update_bytes = _decode_b64(update_b64, "update_b64")
        client_sv = _decode_b64(state_vector_b64, "state_vector_b64")
        section, doc, task = await YjsCollabService._load_context(
            db,
            section_id,
            lock_for_update=bool(update_bytes or create_revision),
        )
        _, can_edit = await PermissionService.get_section_permission(db, section, doc, task, user)

        if (update_bytes or create_revision) and not can_edit:
            raise ForbiddenActionError("Bạn không có quyền chỉnh sửa đề mục này")
        if not update_bytes and not create_revision and not await PermissionService.can_view_task(db, task, user):
            raise ForbiddenActionError("Bạn không có quyền xem đề mục này")

        previous_ver = section.version_no
        previous_yjs_state = section.yjs_state
        merged_from_stale_ver = (
            client_draft_ver is not None and int(client_draft_ver) != int(previous_ver)
        )
        overlap_checked = False

        ydoc = load_section_doc(previous_yjs_state)
        before_state = ydoc.get_state()

        if update_bytes or create_revision:
            # Trong realtime_mode (Google Docs WebSocket), CRDT hội tụ trực tiếp ngay lên màn hình không chặn 409.
            # Lớp Semantic Conflict Guard chỉ chạy trên đường batch/offline HTTP sync khi chưa bật force_resolve.
            if (
                update_bytes
                and not realtime_mode
                and merged_from_stale_ver
                and not force_resolve
                and client_draft_ver is not None
            ):
                overlap_checked = True
                q_base = (
                    select(SectionRevision)
                    .where(
                        SectionRevision.section_id == section.id,
                        SectionRevision.version_no == int(client_draft_ver),
                    )
                    .order_by(SectionRevision.created_at.desc())
                )
                base_rev = (await db.execute(q_base)).scalars().first()
                if base_rev is not None:
                    base_doc = load_section_doc(base_rev.yjs_state)
                    base_text = extract_doc_plain_text(base_doc, base_rev.content_html or "")
                    server_text = extract_doc_plain_text(ydoc, section.content_html or "")

                    if base_rev.yjs_state:
                        client_doc = load_section_doc(base_rev.yjs_state)
                        try:
                            client_doc.apply_update(update_bytes)
                        except Exception as exc:
                            raise ValidationError("Gói cập nhật Yjs CRDT không đúng định dạng nhị phân") from exc
                        client_text = extract_doc_plain_text(client_doc, content_html or "")
                    else:
                        client_text = _normalize_markup_to_text(content_html or "")

                    if base_text and client_text:
                        overlaps = detect_semantic_overlaps(base_text, server_text, client_text)
                        if overlaps:
                            updater_name = "Cán bộ khác"
                            if section.updated_by:
                                u_res = await db.execute(select(User).where(User.id == section.updated_by))
                                u = u_res.scalar_one_or_none()
                                if u:
                                    updater_name = u.full_name
                            raise SemanticConflictError(
                                message=(
                                    f"Phát hiện xung đột ngữ nghĩa: bạn và {updater_name} cùng sửa một đoạn nội dung "
                                    f"từ bản #{client_draft_ver} (máy chủ đang ở bản #{previous_ver}). "
                                    "Vui lòng đối chiếu và chọn phương án đúng thay vì tự động ghép chữ."
                                ),
                                base_version=int(client_draft_ver),
                                server_version=previous_ver,
                                overlapping_regions=overlaps,
                                base_text=base_text,
                                server_text=server_text,
                                client_text=client_text,
                                server_content_html=section.content_html or "",
                                updated_by_name=updater_name,
                                updated_at=section.updated_at.isoformat() if section.updated_at else None,
                            )

            # Lưu snapshot mốc previous_ver trước khi áp dụng update mới
            if previous_yjs_state or create_revision:
                await YjsCollabService._ensure_version_snapshot(
                    db=db,
                    section=section,
                    version_no=previous_ver,
                    yjs_state=previous_yjs_state,
                    content_html=section.content_html or "",
                    editor_id=section.updated_by or user.id,
                )

            if update_bytes:
                try:
                    ydoc.apply_update(update_bytes)
                except Exception as exc:
                    raise ValidationError("Gói cập nhật Yjs CRDT không đúng định dạng nhị phân") from exc
                section.yjs_state = ydoc.get_update()

            if content_html is not None and (realtime_mode or not merged_from_stale_ver or force_resolve):
                section.content_html = content_html

            section.version_no = previous_ver + 1
            section.updated_by = user.id
            section.updated_at = datetime.utcnow()

            # Khi nhấn Lưu (checkpoint), tạo bản ghi lịch sử rõ ràng cho mốc mới
            if create_revision:
                db.add(
                    SectionRevision(
                        id=f"rev-{uuid.uuid4().hex[:8]}",
                        section_id=section.id,
                        version_no=section.version_no,
                        content_html=section.content_html or "",
                        yjs_state=section.yjs_state,
                        edited_by=user.id,
                        created_at=datetime.utcnow(),
                    )
                )

            await AuditLogger.log(
                db=db,
                user_id=user.id,
                user_name=user.full_name,
                action="EDIT_DRAFT",
                entity="DocumentSection",
                entity_id=section.id,
                task_id=task.id,
                detail={
                    "sync_mode": "REALTIME_YJS_CRDT" if realtime_mode else "HYBRID_YJS_CRDT",
                    "previous_draft_ver": previous_ver,
                    "client_draft_ver": client_draft_ver,
                    "draft_ver": section.version_no,
                    "merged_from_stale_ver": merged_from_stale_ver,
                    "overlap_checked": overlap_checked,
                    "create_revision": create_revision,
                    "force_resolve": force_resolve,
                },
            )
            await db.flush()

            broadcast_delta = ydoc.get_update(before_state) if update_bytes else b""
            now_iso = section.updated_at.isoformat() if section.updated_at else datetime.utcnow().isoformat()
            section_payload = {
                "type": "yjs_update",
                "doc_id": doc.id,
                "section_id": section.id,
                "draft_ver": section.version_no,
                "update_b64": _encode_b64(broadcast_delta) if broadcast_delta else "",
                "state_vector_b64": _encode_b64(ydoc.get_state()),
                "content_html": section.content_html or "",
                "actor_id": user.id,
                "actor_name": user.full_name,
                "updated_at": now_iso,
            }
            await section_room_hub.broadcast(
                section_id=section.id,
                message=section_payload,
                exclude=exclude_ws,
            )
            await document_room_hub.broadcast(
                section_id=doc.id,
                message={**section_payload, "type": "section_update"},
                exclude=exclude_ws,
            )

        server_diff = ydoc.get_update(client_sv) if client_sv else ydoc.get_update()
        return {
            "section_id": section.id,
            "doc_id": doc.id,
            "draft_ver": section.version_no,
            "previous_draft_ver": previous_ver,
            "merged_from_stale_ver": merged_from_stale_ver,
            "overlap_checked": overlap_checked,
            "server_diff_b64": _encode_b64(server_diff),
            "state_vector_b64": _encode_b64(ydoc.get_state()),
            "content_html": section.content_html or "",
            "updated_at": section.updated_at.isoformat() if section.updated_at else datetime.utcnow().isoformat(),
        }
