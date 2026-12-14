import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import (
    Document, DocumentSection, SectionRevision, Task, User, Comment
)
from backend.app.schemas.schemas import (
    SectionDTO, SectionRevisionDTO, UserRef, SectionLockInfo
)
from backend.app.services.permission_service import PermissionService
from backend.app.services.lock_manager import SectionLockManager, lock_store
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.errors import (
    NotFoundError, ForbiddenActionError, VersionConflictError, SectionLockedError
)

class SectionService:
    @staticmethod
    async def list_document_sections(db: AsyncSession, doc_id: str, user: User) -> List[SectionDTO]:
        q_d = select(Document).where(Document.id == doc_id)
        res_d = await db.execute(q_d)
        doc = res_d.scalar_one_or_none()
        if not doc:
            raise NotFoundError("Không tìm thấy văn bản tài liệu")

        q_t = select(Task).where(Task.id == doc.task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Bạn không có quyền truy cập văn bản này")

        q_s = select(DocumentSection).where(DocumentSection.document_id == doc_id).order_by(DocumentSection.order_index)
        res_s = await db.execute(q_s)
        sections = res_s.scalars().all()

        dtos = []
        for s in sections:
            perm, can_edit = await PermissionService.get_section_permission(db, s, doc, task, user)
            lock_info = await SectionLockManager.get_lock_info(s.id, user.id)

            # Assignee UserRef
            assignee_ref = None
            if s.assignee_user_id:
                q_u = select(User).where(User.id == s.assignee_user_id)
                res_u = await db.execute(q_u)
                u = res_u.scalar_one_or_none()
                if u:
                    assignee_ref = UserRef(
                        id=u.id,
                        full_name=u.full_name,
                        department_name=u.department.name if u.department else ""
                    )

            # Count open comments
            q_cnt = select(Comment).where(Comment.section_id == s.id, Comment.status == "OPEN")
            res_cnt = await db.execute(q_cnt)
            open_count = len(res_cnt.scalars().all())

            lock_dto = None
            if lock_info:
                lock_dto = SectionLockInfo(
                    user_id=lock_info["user_id"],
                    user_name=lock_info["user_name"],
                    expires_at=lock_info["expires_at"],
                    is_mine=lock_info["is_mine"]
                )

            updated_by_name = None
            if s.updated_by:
                updated_by_name = (await db.execute(select(User.full_name).where(User.id == s.updated_by))).scalar_one_or_none()

            dtos.append(SectionDTO(
                id=s.id,
                document_id=s.document_id,
                code=s.code,
                title=s.title,
                description=s.description or "",
                order_index=s.order_index,
                assignee=assignee_ref,
                content_html=s.content_html,
                version_no=s.version_no,
                updated_at=s.updated_at.isoformat(),
                updated_by_name=updated_by_name,
                my_permission=perm,
                can_edit=can_edit,
                lock=lock_dto,
                open_comment_count=open_count
            ))

        return dtos

    @staticmethod
    async def list_task_sections(
        db: AsyncSession, task_id: str, kind: str, version: str, user: User
    ) -> List[SectionDTO]:
        q_doc = select(Document).where(
            Document.task_id == task_id,
            Document.kind == kind,
            Document.version == version
        )
        res_doc = await db.execute(q_doc)
        doc = res_doc.scalar_one_or_none()
        if not doc:
            # Chỉ fallback giữa các version của CÙNG kind, tuyệt đối không lấy DU_THAO trả cho TO_TRINH
            q_fallback = select(Document).where(
                Document.task_id == task_id,
                Document.kind == kind
            ).order_by(Document.created_at.desc())
            res_fallback = await db.execute(q_fallback)
            doc = res_fallback.scalars().first()
            if not doc:
                return []
        return await SectionService.list_document_sections(db, doc.id, user)

    @staticmethod
    async def init_to_trinh(
        db: AsyncSession, task_id: str, user: User
    ) -> List[SectionDTO]:
        q_task = select(Task).where(Task.id == task_id)
        res_task = await db.execute(q_task)
        task = res_task.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ dự thảo")

        if task.lead_author_id != user.id:
            raise ForbiddenActionError("Chỉ Chuyên viên chủ trì mới có quyền khởi tạo và chỉnh sửa Tờ trình")

        if task.document_type == "TO_TRINH":
            raise ForbiddenActionError("Hồ sơ có loại văn bản chính là Tờ trình nên không khởi tạo thêm Tờ trình kèm theo")

        if task.workflow_state not in ("OUTLINE_LOCKED", "V1_DRAFTING", "FEEDBACK_COLLECTED", "V2_REVISING"):
            raise ForbiddenActionError("Chỉ khởi tạo Tờ trình khi đề cương đã được duyệt hoặc đang trong giai đoạn soạn thảo, lấy ý kiến, hoàn thiện")

        if task.pending_gate != "NONE":
            raise ForbiddenActionError("Hồ sơ đang chờ Lãnh đạo phê duyệt, không thể khởi tạo hoặc sửa đổi Tờ trình")

        target_version = "V2" if task.workflow_state == "V2_REVISING" else "V1"
        q_doc = select(Document).where(
            Document.task_id == task_id,
            Document.kind == "TO_TRINH",
            Document.version == target_version
        )
        res_doc = await db.execute(q_doc)
        doc = res_doc.scalar_one_or_none()

        if not doc:
            q_any_tt = select(Document).where(
                Document.task_id == task_id,
                Document.kind == "TO_TRINH"
            ).order_by(Document.created_at.desc())
            doc = (await db.execute(q_any_tt)).scalars().first()

        if not doc:
            doc = Document(
                id=f"doc-tt-{target_version.lower()}-{uuid.uuid4().hex[:6]}",
                task_id=task.id,
                kind="TO_TRINH",
                version=target_version,
                title=f"Tờ trình về việc ban hành {task.title}",
                is_frozen=False,
                created_at=datetime.utcnow()
            )
            db.add(doc)
            await db.flush()

        if doc.is_frozen:
            raise ForbiddenActionError("Tờ trình đang ở trạng thái khóa, không thể khởi tạo lại đề mục")

        q_existing = select(DocumentSection).where(
            DocumentSection.document_id == doc.id
        ).order_by(DocumentSection.order_index)
        existing_secs = (await db.execute(q_existing)).scalars().all()

        if not existing_secs:
            ref_str = task.assignment_ref or "văn bản giao nhiệm vụ của Thường trực Thành ủy"
            orient_str = task.orientation_text or "bám sát yêu cầu thực tiễn công tác lãnh đạo, chỉ đạo của Thành ủy Hà Nội"
            standard_sections = [
                (
                    "SEC_TT_I",
                    "I. Sự cần thiết và căn cứ xây dựng văn bản",
                    "Nêu căn cứ chính trị, pháp lý, văn bản chỉ đạo giao việc và sự cần thiết thực tiễn ban hành văn bản.",
                    f"<p><strong>1. Căn cứ chính trị, pháp lý:</strong> Thực hiện {ref_str} và Chương trình công tác trọng tâm của Ban Chấp hành Đảng bộ Thành phố, Ban Thường vụ Thành ủy Hà Nội.</p>"
                    f"<p><strong>2. Sự cần thiết ban hành:</strong> Xuất phát từ yêu cầu thực tiễn công tác chỉ đạo, điều hành ({orient_str}), việc xây dựng và ban hành <em>{task.title}</em> là cần thiết nhằm tạo cơ sở thống nhất triển khai trong toàn Đảng bộ Thành phố.</p>",
                    1
                ),
                (
                    "SEC_TT_II",
                    "II. Quá trình chuẩn bị và xây dựng dự thảo",
                    "Trình bày công tác xây dựng đề cương, phối hợp soạn thảo và tổ chức lấy ý kiến đóng góp của các cơ quan, đơn vị.",
                    f"<p><strong>1. Công tác xây dựng đề cương và tổ chức soạn thảo:</strong> Văn phòng Thành ủy đã chủ trì, phối hợp với các ban Đảng và đơn vị liên quan xây dựng khung đề cương dự thảo, trình Lãnh đạo Văn phòng phê duyệt và phân công biên soạn chi tiết từng đề mục.</p>"
                    f"<p><strong>2. Công tác lấy ý kiến và tiếp thu, hoàn thiện:</strong> Dự thảo văn bản đã được rà soát kỹ lưỡng, gửi lấy ý kiến phản biện của các cơ quan, đơn vị liên quan và tổng hợp, giải trình đầy đủ trong hồ sơ trình kèm theo.</p>",
                    2
                ),
                (
                    "SEC_TT_III",
                    "III. Bố cục và nội dung cơ bản của dự thảo văn bản",
                    "Tóm tắt bố cục các phần/mục chính và những nội dung trọng tâm của dự thảo văn bản trình ban hành.",
                    f"<p>Dự thảo <strong>{task.title}</strong> được kết cấu chặt chẽ theo đúng quy định tại Hướng dẫn số 36-HD/VPTW về thể thức văn bản của Đảng, tập trung làm rõ mục tiêu, chỉ tiêu chủ yếu, các nhóm nhiệm vụ, giải pháp trọng tâm và phân công trách nhiệm tổ chức thực hiện cụ thể cho từng cấp ủy, cơ quan, đơn vị.</p>",
                    3
                ),
                (
                    "SEC_TT_IV",
                    "IV. Những vấn đề xin ý kiến và kiến nghị, đề xuất",
                    "Báo cáo những vấn đề còn ý kiến khác nhau cần xin ý kiến chỉ đạo và kiến nghị Thường trực, Ban Thường vụ Thành ủy xem xét ban hành.",
                    f"<p><strong>1. Những vấn đề xin ý kiến chỉ đạo:</strong> Quá trình soạn thảo và lấy ý kiến cơ bản đạt sự thống nhất cao giữa các đơn vị phối hợp; các nội dung chi tiết về lộ trình và nguồn lực triển khai đã được hoàn thiện đồng bộ tại dự thảo.</p>"
                    f"<p><strong>2. Kiến nghị, đề xuất:</strong> Văn phòng Thành ủy kính trình Thường trực Thành ủy, Ban Thường vụ Thành ủy xem xét, cho ý kiến chỉ đạo và quyết định ban hành <em>{task.title}</em>.</p>",
                    4
                )
            ]
            for code, title, desc, html, order in standard_sections:
                sec = DocumentSection(
                    id=f"sec-tt-{uuid.uuid4().hex[:8]}",
                    document_id=doc.id,
                    code=code,
                    title=title,
                    description=desc,
                    order_index=order,
                    assignee_user_id=task.lead_author_id,
                    content_html=html,
                    version_no=1,
                    updated_by=user.id,
                    updated_at=datetime.utcnow()
                )
                db.add(sec)
                await db.flush()
                rev = SectionRevision(
                    id=f"rev-{uuid.uuid4().hex[:8]}",
                    section_id=sec.id,
                    version_no=1,
                    content_html=html,
                    edited_by=user.id,
                    created_at=datetime.utcnow()
                )
                db.add(rev)

            await AuditLogger.log(
                db=db,
                user_id=user.id,
                user_name=user.full_name,
                action="INIT_TO_TRINH",
                entity="Document",
                entity_id=doc.id,
                task_id=task.id,
                detail={"section_count": len(standard_sections)}
            )
            await db.commit()

        return await SectionService.list_document_sections(db, doc.id, user)

    @staticmethod
    async def update_to_trinh_sections(
        db: AsyncSession, task_id: str, sections_data: List[Dict[str, Any]], user: User
    ) -> List[SectionDTO]:
        q_task = select(Task).where(Task.id == task_id)
        task = (await db.execute(q_task)).scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ dự thảo")

        if task.lead_author_id != user.id:
            raise ForbiddenActionError("Chỉ Chuyên viên chủ trì mới có quyền cập nhật cấu trúc đề mục Tờ trình")

        if task.document_type == "TO_TRINH":
            raise ForbiddenActionError("Hồ sơ có loại văn bản chính là Tờ trình nên không cập nhật Tờ trình kèm theo")

        if task.workflow_state not in ("OUTLINE_LOCKED", "V1_DRAFTING", "FEEDBACK_COLLECTED", "V2_REVISING"):
            raise ForbiddenActionError("Không thể chỉnh sửa cấu trúc Tờ trình ở trạng thái hiện tại của hồ sơ")

        if task.pending_gate != "NONE":
            raise ForbiddenActionError("Hồ sơ đang chờ Lãnh đạo phê duyệt, không thể chỉnh sửa cấu trúc Tờ trình")

        target_version = "V2" if task.workflow_state == "V2_REVISING" else "V1"
        q_doc = select(Document).where(
            Document.task_id == task_id,
            Document.kind == "TO_TRINH",
            Document.version == target_version
        )
        doc = (await db.execute(q_doc)).scalar_one_or_none()
        if not doc:
            q_any_tt = select(Document).where(
                Document.task_id == task_id,
                Document.kind == "TO_TRINH"
            ).order_by(Document.created_at.desc())
            doc = (await db.execute(q_any_tt)).scalars().first()

        if not doc:
            doc = Document(
                id=f"doc-tt-{target_version.lower()}-{uuid.uuid4().hex[:6]}",
                task_id=task.id,
                kind="TO_TRINH",
                version=target_version,
                title=f"Tờ trình về việc ban hành {task.title}",
                is_frozen=False,
                created_at=datetime.utcnow()
            )
            db.add(doc)
            await db.flush()

        if doc.is_frozen:
            raise ForbiddenActionError("Tờ trình đang ở trạng thái khóa, không thể chỉnh sửa cấu trúc đề mục")

        q_secs = select(DocumentSection).where(DocumentSection.document_id == doc.id)
        existing_secs = (await db.execute(q_secs)).scalars().all()
        existing_map = {s.id: s for s in existing_secs}
        incoming_ids = set()

        for idx, item in enumerate(sections_data):
            sec_id = item.get("id")
            title = (item.get("title") or "").strip()
            if not title:
                continue
            code = item.get("code") or f"SEC_TT_{idx + 1}"
            desc = item.get("description") or ""
            order_idx = item.get("order_index") or (idx + 1)

            if sec_id and sec_id in existing_map:
                sec = existing_map[sec_id]
                sec.code = code
                sec.title = title
                sec.description = desc
                sec.order_index = order_idx
                sec.assignee_user_id = task.lead_author_id
                incoming_ids.add(sec_id)
            else:
                new_sec = DocumentSection(
                    id=f"sec-tt-{uuid.uuid4().hex[:8]}",
                    document_id=doc.id,
                    code=code,
                    title=title,
                    description=desc,
                    order_index=order_idx,
                    assignee_user_id=task.lead_author_id,
                    content_html=item.get("content_html") or f"<p>Nội dung soạn thảo mục {title}...</p>",
                    version_no=1,
                    updated_by=user.id,
                    updated_at=datetime.utcnow()
                )
                db.add(new_sec)
                await db.flush()
                incoming_ids.add(new_sec.id)

        for old_id, old_sec in existing_map.items():
            if old_id not in incoming_ids:
                await db.delete(old_sec)

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="UPDATE_TO_TRINH_SECTIONS",
            entity="Document",
            entity_id=doc.id,
            task_id=task.id,
            detail={"section_count": len(incoming_ids)}
        )

        await db.commit()
        return await SectionService.list_document_sections(db, doc.id, user)

    @staticmethod
    async def get_section_detail(db: AsyncSession, section_id: str, user: User) -> SectionDTO:
        q_s = select(DocumentSection).where(DocumentSection.id == section_id)
        res_s = await db.execute(q_s)
        section = res_s.scalar_one_or_none()
        if not section:
            raise NotFoundError("Không tìm thấy đề mục")

        q_d = select(Document).where(Document.id == section.document_id)
        res_d = await db.execute(q_d)
        doc = res_d.scalar_one_or_none()
        if not doc:
            raise NotFoundError("Không tìm thấy tài liệu văn bản chứa đề mục")

        q_t = select(Task).where(Task.id == doc.task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        if not await PermissionService.can_view_task(db, task, user):
            raise ForbiddenActionError("Bạn không có quyền truy cập đề mục này")

        perm, can_edit = await PermissionService.get_section_permission(db, section, doc, task, user)
        lock_info = await SectionLockManager.get_lock_info(section.id, user.id)

        assignee_ref = None
        if section.assignee_user_id:
            q_u = select(User).where(User.id == section.assignee_user_id)
            res_u = await db.execute(q_u)
            u = res_u.scalar_one_or_none()
            if u:
                assignee_ref = UserRef(
                    id=u.id,
                    full_name=u.full_name,
                    department_name=u.department.name if u.department else ""
                )

        q_cnt = select(Comment).where(Comment.section_id == section.id, Comment.status == "OPEN")
        res_cnt = await db.execute(q_cnt)
        open_count = len(res_cnt.scalars().all())

        lock_dto = None
        if lock_info:
            lock_dto = SectionLockInfo(
                user_id=lock_info["user_id"],
                user_name=lock_info["user_name"],
                expires_at=lock_info["expires_at"],
                is_mine=lock_info["is_mine"]
            )

        updated_by_name = None
        if section.updated_by:
            updated_by_name = (await db.execute(select(User.full_name).where(User.id == section.updated_by))).scalar_one_or_none()

        return SectionDTO(
            id=section.id,
            document_id=section.document_id,
            code=section.code,
            title=section.title,
            description=section.description or "",
            order_index=section.order_index,
            assignee=assignee_ref,
            content_html=section.content_html,
            version_no=section.version_no,
            updated_at=section.updated_at.isoformat(),
            updated_by_name=updated_by_name,
            my_permission=perm,
            can_edit=can_edit,
            lock=lock_dto,
            open_comment_count=open_count
        )

    @staticmethod
    async def update_section_content(
        db: AsyncSession,
        section_id: str,
        content_html: str,
        lock_token: str,
        base_version: int,
        user: User,
        force_overwrite: bool = False
    ) -> SectionDTO:
        q_s = select(DocumentSection).where(DocumentSection.id == section_id)
        res_s = await db.execute(q_s)
        section = res_s.scalar_one_or_none()
        if not section:
            raise NotFoundError("Không tìm thấy đề mục")

        q_d = select(Document).where(Document.id == section.document_id)
        res_d = await db.execute(q_d)
        doc = res_d.scalar_one_or_none()

        q_t = select(Task).where(Task.id == doc.task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()

        perm, can_edit = await PermissionService.get_section_permission(db, section, doc, task, user)
        if not can_edit:
            raise ForbiddenActionError("Bạn không có quyền chỉnh sửa đề mục này")

        # Không khóa chặn nhau giữa các cán bộ có quyền EDIT (đồng bộ theo mô hình CRDT/Yjs + kiểm soát xung đột phiên bản)
        curr_lock = await lock_store.get_lock(section_id)
        if not curr_lock:
            await lock_store.acquire(section_id, user.id, user.full_name, ttl=120)
            curr_lock = await lock_store.get_lock(section_id)

        # Check Version Conflict (Phát hiện xung đột khi có cán bộ khác lưu trước mà không có cờ force_overwrite)
        if section.version_no != base_version and not force_overwrite:
            updater_name = "Cán bộ khác"
            if section.updated_by:
                q_u = select(User).where(User.id == section.updated_by)
                res_u = await db.execute(q_u)
                u = res_u.scalar_one_or_none()
                if u:
                    updater_name = u.full_name
            raise VersionConflictError(
                message=f"Đề mục đã được {updater_name} lưu phiên bản mới (#{section.version_no}) trước đó. Vui lòng đối chiếu và hợp nhất nội dung.",
                server_version=section.version_no,
                server_content_html=section.content_html,
                updated_by_name=updater_name,
                updated_at=section.updated_at.isoformat() if section.updated_at else None
            )

        # Create SectionRevision (giữ đúng tác giả của phiên bản trước)
        rev = SectionRevision(
            id=f"rev-{uuid.uuid4().hex[:6]}",
            section_id=section.id,
            version_no=section.version_no,
            content_html=section.content_html,
            yjs_state=section.yjs_state,
            edited_by=section.updated_by or user.id,
            created_at=datetime.utcnow()
        )
        db.add(rev)

        # Update Section (xóa yjs_state cũ để client Yjs không ghi đè ngược bản HTTP vừa lưu)
        section.content_html = content_html
        section.yjs_state = None
        section.version_no += 1
        section.updated_by = user.id
        section.updated_at = datetime.utcnow()

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="EDIT_DRAFT",
            entity="DocumentSection",
            entity_id=section.id,
            task_id=task.id,
            detail={"version_no": section.version_no, "title": section.title, "force_overwrite": force_overwrite}
        )

        await db.flush()

        # Build SectionDTO
        lock_dto = SectionLockInfo(
            user_id=curr_lock["user_id"],
            user_name=curr_lock["user_name"],
            expires_at=datetime.utcfromtimestamp(curr_lock["expires_at"]).isoformat() + "Z",
            is_mine=True
        )

        return SectionDTO(
            id=section.id,
            document_id=section.document_id,
            code=section.code,
            title=section.title,
            description=section.description or "",
            order_index=section.order_index,
            assignee=None,
            content_html=section.content_html,
            version_no=section.version_no,
            updated_at=section.updated_at.isoformat(),
            updated_by_name=user.full_name,
            my_permission=perm,
            can_edit=can_edit,
            lock=lock_dto,
            open_comment_count=0
        )

    @staticmethod
    async def auto_merge_section_content(
        db: AsyncSession,
        section_id: str,
        my_content_html: str,
        base_version: int,
        user: User
    ) -> Dict[str, Any]:
        """
        Thuật toán 3-Way Merge văn bản theo đoạn (Paragraph/Block) dựa trên bản gốc SectionRevision
        """
        import re
        from difflib import SequenceMatcher

        q_s = select(DocumentSection).where(DocumentSection.id == section_id)
        res_s = await db.execute(q_s)
        section = res_s.scalar_one_or_none()
        if not section:
            raise NotFoundError("Không tìm thấy đề mục")

        q_d = select(Document).where(Document.id == section.document_id)
        doc = (await db.execute(q_d)).scalar_one_or_none()
        if not doc:
            raise NotFoundError("Không tìm thấy văn bản chứa đề mục")

        q_t = select(Task).where(Task.id == doc.task_id)
        task = (await db.execute(q_t)).scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ dự thảo")

        if not await PermissionService.can_view_task(db, task, user):
            raise ForbiddenActionError("Bạn không có quyền truy cập hồ sơ dự thảo này")

        _, can_edit = await PermissionService.get_section_permission(db, section, doc, task, user)
        if not can_edit:
            raise ForbiddenActionError("Bạn không có quyền hợp nhất hoặc chỉnh sửa đề mục này")

        updater_name = "Cán bộ khác"
        if section.updated_by:
            q_u = select(User).where(User.id == section.updated_by)
            res_u = await db.execute(q_u)
            u = res_u.scalar_one_or_none()
            if u:
                updater_name = u.full_name

        server_html = section.content_html or ""

        # Nếu nội dung máy chủ trùng với nội dung đang soạn
        if server_html.strip() == my_content_html.strip():
            return {
                "has_conflict": False,
                "merged_content_html": my_content_html,
                "server_version": section.version_no,
                "updated_by_name": updater_name,
                "conflict_markers": None
            }

        def extract_blocks(html_text: str) -> List[str]:
            pattern = re.compile(
                r'<(p|h[1-6]|ul|ol|blockquote|table)(?:\s[^>]*)?>.*?</\1>',
                flags=re.DOTALL | re.IGNORECASE
            )
            blocks = [m.group(0) for m in pattern.finditer(html_text)]
            if not blocks:
                cleaned = html_text.strip()
                return [cleaned] if cleaned else []
            return blocks

        def norm_block(block_html: str) -> str:
            return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', block_html)).strip()

        # Tìm bản gốc chung ứng với base_version trong lịch sử SectionRevision
        q_base = (
            select(SectionRevision)
            .where(
                SectionRevision.section_id == section_id,
                SectionRevision.version_no == base_version
            )
            .order_by(SectionRevision.created_at.desc())
        )
        base_rev = (await db.execute(q_base)).scalars().first()

        my_blocks = extract_blocks(my_content_html)
        server_blocks = extract_blocks(server_html)

        if base_rev is None:
            # Fallback nếu không có bản gốc ứng với base_version: gộp block loại trùng
            merged_blocks: List[str] = []
            seen_texts = set()
            for b in server_blocks:
                merged_blocks.append(b)
                clean_b = norm_block(b)
                if clean_b:
                    seen_texts.add(clean_b)
            for mb in my_blocks:
                clean_mb = norm_block(mb)
                if clean_mb and clean_mb not in seen_texts:
                    merged_blocks.append(mb)
                    seen_texts.add(clean_mb)
            merged_html = "".join(merged_blocks) or server_html or my_content_html
            return {
                "has_conflict": False,
                "merged_content_html": merged_html,
                "server_version": section.version_no,
                "updated_by_name": updater_name,
                "conflict_markers": None
            }

        base_blocks = extract_blocks(base_rev.content_html or "")
        base_norm = [norm_block(b) for b in base_blocks]
        server_norm = [norm_block(b) for b in server_blocks]
        my_norm = [norm_block(b) for b in my_blocks]

        s_opcodes = SequenceMatcher(None, base_norm, server_norm, autojunk=False).get_opcodes()
        m_opcodes = SequenceMatcher(None, base_norm, my_norm, autojunk=False).get_opcodes()

        def get_inserts_map(opcodes):
            ins = {}
            for tag, i1, i2, j1, j2 in opcodes:
                if tag == "insert":
                    ins[i1] = (j1, j2)
            return ins

        def slice_target(opcodes, target_blocks, target_norm, a: int, b: int):
            """Trích xuất các block phía target tương ứng với đoạn [a, b) của base."""
            res_blocks: List[str] = []
            res_norm: List[str] = []
            for tag, i1, i2, j1, j2 in opcodes:
                if tag == "insert":
                    if a < i1 < b:
                        res_blocks.extend(target_blocks[j1:j2])
                        res_norm.extend(target_norm[j1:j2])
                    continue
                if i2 <= a or i1 >= b:
                    continue
                if tag == "equal":
                    ov_start = max(a, i1)
                    ov_end = min(b, i2)
                    js = j1 + (ov_start - i1)
                    je = j1 + (ov_end - i1)
                    res_blocks.extend(target_blocks[js:je])
                    res_norm.extend(target_norm[js:je])
                elif tag == "replace":
                    res_blocks.extend(target_blocks[j1:j2])
                    res_norm.extend(target_norm[j1:j2])
                # tag == "delete": không thêm block nào
            return res_blocks, res_norm

        def is_unchanged_at(opcodes, idx: int) -> bool:
            for tag, i1, i2, _j1, _j2 in opcodes:
                if tag == "equal" and i1 <= idx < i2:
                    return True
            return False

        def straddles_non_equal(opcodes, boundary: int) -> bool:
            for tag, i1, i2, _j1, _j2 in opcodes:
                if tag != "equal" and i1 < boundary < i2:
                    return True
            return False

        s_inserts = get_inserts_map(s_opcodes)
        m_inserts = get_inserts_map(m_opcodes)

        merged_blocks = []
        has_conflict = False
        conflict_notes: List[str] = []
        n_base = len(base_blocks)
        pos = 0

        while pos <= n_base:
            # 1. Xử lý đoạn chèn mới tại vị trí pos
            s_ins = s_inserts.get(pos)
            m_ins = m_inserts.get(pos)
            if s_ins and m_ins:
                sb = server_blocks[s_ins[0]:s_ins[1]]
                sn = server_norm[s_ins[0]:s_ins[1]]
                mb = my_blocks[m_ins[0]:m_ins[1]]
                mn = my_norm[m_ins[0]:m_ins[1]]
                if sn == mn:
                    merged_blocks.extend(sb)
                else:
                    has_conflict = True
                    conflict_notes.append(f"Xung đột thêm đoạn mới tại vị trí #{pos + 1}")
                    merged_blocks.extend(sb)
                    merged_blocks.extend(mb)
            elif s_ins:
                merged_blocks.extend(server_blocks[s_ins[0]:s_ins[1]])
            elif m_ins:
                merged_blocks.extend(my_blocks[m_ins[0]:m_ins[1]])

            if pos == n_base:
                break

            # 2. Nếu cả hai bên không sửa đoạn pos
            if is_unchanged_at(s_opcodes, pos) and is_unchanged_at(m_opcodes, pos):
                sb, _ = slice_target(s_opcodes, server_blocks, server_norm, pos, pos + 1)
                merged_blocks.extend(sb if sb else [base_blocks[pos]])
                pos += 1
                continue

            # 3. Tìm ranh giới đồng bộ tối thiểu end > pos không cắt ngang opcode sửa/xóa
            end = pos + 1
            while end < n_base and (straddles_non_equal(s_opcodes, end) or straddles_non_equal(m_opcodes, end)):
                end += 1

            b_norm_slice = base_norm[pos:end]
            s_blk_slice, s_norm_slice = slice_target(s_opcodes, server_blocks, server_norm, pos, end)
            m_blk_slice, m_norm_slice = slice_target(m_opcodes, my_blocks, my_norm, pos, end)

            s_changed = s_norm_slice != b_norm_slice
            m_changed = m_norm_slice != b_norm_slice

            if s_changed and not m_changed:
                merged_blocks.extend(s_blk_slice)
            elif m_changed and not s_changed:
                merged_blocks.extend(m_blk_slice)
            elif s_norm_slice == m_norm_slice:
                merged_blocks.extend(s_blk_slice)
            else:
                has_conflict = True
                conflict_notes.append(f"Xung đột sửa đổi tại đoạn #{pos + 1}")
                merged_blocks.extend(s_blk_slice)
                merged_blocks.extend(m_blk_slice)

            pos = end

        merged_html = "".join(merged_blocks)
        if not merged_html and (server_html or my_content_html):
            # Trường hợp một bên chủ đích xóa toàn bộ vẫn giữ chuỗi rỗng nếu không có xung đột
            if not has_conflict:
                merged_html = ""

        return {
            "has_conflict": has_conflict,
            "merged_content_html": merged_html,
            "server_version": section.version_no,
            "updated_by_name": updater_name,
            "conflict_markers": "; ".join(conflict_notes) if conflict_notes else None
        }

    @staticmethod
    async def list_revisions(db: AsyncSession, section_id: str, user: User) -> List[SectionRevisionDTO]:
        q_s = select(DocumentSection).where(DocumentSection.id == section_id)
        res_s = await db.execute(q_s)
        section = res_s.scalar_one_or_none()
        if not section:
            raise NotFoundError("Không tìm thấy đề mục")

        res_d = await db.execute(select(Document).where(Document.id == section.document_id))
        doc = res_d.scalar_one_or_none()
        if not doc:
            raise NotFoundError("Không tìm thấy tài liệu văn bản chứa đề mục")
        res_t = await db.execute(select(Task).where(Task.id == doc.task_id))
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")
        if not await PermissionService.can_view_task(db, task, user):
            raise ForbiddenActionError("Bạn không có quyền xem lịch sử phiên bản đề mục này")

        q_rev = select(SectionRevision).where(SectionRevision.section_id == section_id).order_by(SectionRevision.version_no.desc())
        res_rev = await db.execute(q_rev)
        revs = list(res_rev.scalars().all())

        # Nếu là đề mục giai đoạn hoàn thiện (V2), nối thêm lịch sử phiên bản từ đề mục giai đoạn trước (V1) cùng mã đề mục để xem xuyên suốt
        if doc.version == "V2":
            q_v1_doc = select(Document).where(
                Document.task_id == doc.task_id,
                Document.kind == doc.kind,
                Document.version == "V1"
            )
            v1_doc = (await db.execute(q_v1_doc)).scalar_one_or_none()
            if v1_doc:
                q_v1_sec = select(DocumentSection).where(
                    DocumentSection.document_id == v1_doc.id,
                    DocumentSection.code == section.code
                )
                v1_sec = (await db.execute(q_v1_sec)).scalar_one_or_none()
                if v1_sec:
                    q_v1_revs = select(SectionRevision).where(
                        SectionRevision.section_id == v1_sec.id
                    ).order_by(SectionRevision.version_no.desc())
                    v1_revs = (await db.execute(q_v1_revs)).scalars().all()
                    revs.extend(v1_revs)

        dtos = []
        for r in revs:
            editor_ref = None
            if r.edited_by:
                q_u = select(User).where(User.id == r.edited_by)
                res_u = await db.execute(q_u)
                u = res_u.scalar_one_or_none()
                if u:
                    editor_ref = UserRef(id=u.id, full_name=u.full_name, department_name=u.department.name if u.department else "")
            dtos.append(SectionRevisionDTO(
                id=r.id,
                version_no=r.version_no,
                content_html=r.content_html,
                edited_by=editor_ref,
                created_at=r.created_at.isoformat()
            ))
        return dtos
