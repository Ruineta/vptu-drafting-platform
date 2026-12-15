import uuid
from datetime import datetime
from typing import List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import (
    Comment, Document, DocumentSection, Task, User, FeedbackItem
)
from backend.app.schemas.schemas import (
    CommentDTO, CommentCreateRequest, CommentResolveRequest, UserRef
)
from backend.app.services.permission_service import PermissionService
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.errors import NotFoundError, ForbiddenActionError, ValidationError

DEFAULT_EXPLANATION_BY_RESOLUTION = {
    "ACCEPTED": "Tiếp thu ý kiến góp ý và đã chỉnh sửa, bổ sung trực tiếp vào nội dung đề mục dự thảo.",
    "PARTIAL": "Tiếp thu một phần ý kiến góp ý phù hợp với định hướng đề cương để điều chỉnh nội dung đề mục.",
    "EXPLAINED": "Giải trình giữ nguyên nội dung dự thảo để bảo đảm thống nhất với định hướng chỉ đạo và quy định hiện hành.",
}

class CommentService:
    @staticmethod
    async def list_comments(
        db: AsyncSession,
        task_id: str,
        section_id: Optional[str],
        status_filter: Optional[str],
        user: User
    ) -> List[CommentDTO]:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Không có quyền truy cập phản biện của hồ sơ")

        query = select(Comment).where(Comment.task_id == task_id, Comment.parent_id == None)
        if section_id:
            query = query.where(Comment.section_id == section_id)
        if status_filter:
            query = query.where(Comment.status == status_filter)

        query = query.order_by(Comment.created_at.desc())
        res = await db.execute(query)
        comments = res.scalars().all()

        result = []
        for c in comments:
            dto = await CommentService._build_comment_dto(db, c, task, user)
            result.append(dto)
        return result

    @staticmethod
    async def create_comment(
        db: AsyncSession,
        task_id: str,
        req: CommentCreateRequest,
        user: User
    ) -> CommentDTO:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        # Xác thực section_id thuộc đúng hồ sơ task_id
        q_sec = (
            select(DocumentSection, Document)
            .join(Document, DocumentSection.document_id == Document.id)
            .where(DocumentSection.id == req.section_id, Document.task_id == task_id)
        )
        sec_row = (await db.execute(q_sec)).first()
        if not sec_row:
            raise ForbiddenActionError("Đề mục góp ý không thuộc hồ sơ dự thảo này")
        section, doc = sec_row

        if req.parent_id is None:
            allowed_actions = await PermissionService.get_allowed_actions(db, task, user)
            if "COMMENT" not in allowed_actions:
                raise ForbiddenActionError("Bạn không có quyền gửi góp ý phản biện ở giai đoạn này")

            if task.feedback_deadline and datetime.utcnow() > task.feedback_deadline:
                raise ForbiddenActionError("Đã quá thời hạn lấy ý kiến góp ý, chức năng tạo góp ý mới đã được đóng")

            _, can_edit = await PermissionService.get_section_permission(db, section, doc, task, user)
            if can_edit:
                raise ForbiddenActionError(
                    "Bạn có quyền chỉnh sửa trực tiếp đề mục này, vui lòng sửa trực tiếp thay vì tạo góp ý phản biện"
                )
        else:
            # Trả lời trao đổi trong luồng (Reply): mọi thành viên hồ sơ được phép trao đổi ở giai đoạn lấy ý kiến / hoàn thiện
            task_role = await PermissionService.get_task_role(db, task, user)
            if (
                task.workflow_state not in ("FEEDBACK_COLLECTED", "V2_REVISING")
                or task.pending_gate != "NONE"
                or (task_role is None and user.system_role != "ADMIN")
            ):
                raise ForbiddenActionError("Bạn không có quyền trả lời trao đổi trong luồng góp ý ở giai đoạn này")

            q_parent = select(Comment).where(
                Comment.id == req.parent_id,
                Comment.task_id == task_id,
                Comment.section_id == req.section_id,
                Comment.parent_id.is_(None),
            )
            if not (await db.execute(q_parent)).scalar_one_or_none():
                raise NotFoundError("Không tìm thấy luồng góp ý gốc hợp lệ để phản hồi")

        comment = Comment(
            id=f"cmt-{uuid.uuid4().hex[:6]}",
            task_id=task_id,
            section_id=req.section_id,
            parent_id=req.parent_id,
            author_id=user.id,
            anchor_text=req.anchor_text,
            start_offset=req.start_offset,
            end_offset=req.end_offset,
            content=req.content,
            status="OPEN",
            created_at=datetime.utcnow()
        )
        db.add(comment)

        # Tự động cập nhật bảng tiếp thu - giải trình khi có góp ý gốc mới trong giai đoạn lấy ý kiến / hoàn thiện
        if req.parent_id is None and task.workflow_state in ("FEEDBACK_COLLECTED", "V2_REVISING"):
            s_name = user.full_name or "Thành viên góp ý"
            s_unit = user.department.name if user.department else "Đơn vị phối hợp"
            fb = FeedbackItem(
                id=f"fb-{uuid.uuid4().hex[:6]}",
                task_id=task_id,
                comment_id=comment.id,
                section_id=req.section_id,
                source_name=s_name,
                source_unit=s_unit,
                content=req.content,
                anchor_text=req.anchor_text,
                resolution="PENDING",
                created_at=datetime.utcnow()
            )
            db.add(fb)
        elif req.parent_id is not None:
            # Khi chuyên viên phụ trách đề mục / chủ trì phản hồi trên thread, tự động lưu nội dung phản hồi vào mục giải trình nếu đang chờ
            can_res = await PermissionService.can_resolve_section_comment(db, task, req.section_id, user)
            if can_res and req.content and req.content.strip():
                q_fb = select(FeedbackItem).where(FeedbackItem.comment_id == req.parent_id)
                fb_item = (await db.execute(q_fb)).scalar_one_or_none()
                if fb_item and (fb_item.resolution == "PENDING" or not fb_item.explanation):
                    fb_item.explanation = req.content.strip()

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="COMMENT",
            entity="Comment",
            entity_id=comment.id,
            task_id=task_id,
            detail={"anchor_text": comment.anchor_text, "parent_id": comment.parent_id}
        )

        await db.flush()
        return await CommentService._build_comment_dto(db, comment, task, user)

    @staticmethod
    async def resolve_comment(
        db: AsyncSession,
        comment_id: str,
        user: User,
        req: Optional[CommentResolveRequest] = None
    ) -> CommentDTO:
        q_c = select(Comment).where(Comment.id == comment_id)
        res_c = await db.execute(q_c)
        comment = res_c.scalar_one_or_none()
        if not comment:
            raise NotFoundError("Không tìm thấy góp ý phản biện")

        if comment.parent_id:
            q_root = select(Comment).where(Comment.id == comment.parent_id)
            root_c = (await db.execute(q_root)).scalar_one_or_none()
            if root_c:
                comment = root_c

        q_t = select(Task).where(Task.id == comment.task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        if task.workflow_state not in ("FEEDBACK_COLLECTED", "V2_REVISING") or task.pending_gate != "NONE":
            raise ForbiddenActionError("Chỉ được chốt xử lý góp ý trong giai đoạn lấy ý kiến hoặc tiếp thu, hoàn thiện khi hồ sơ không bị khóa duyệt")

        if comment.author_id == user.id:
            raise ForbiddenActionError("Không thể tự tiếp thu, giải trình ý kiến góp ý của chính mình")

        # Cho phép Chuyên viên phụ trách đề mục (SECTION_AUTHOR), Chuyên viên chủ trì, Lãnh đạo hoặc Admin chốt xử lý góp ý
        if not await PermissionService.can_resolve_section_comment(db, task, comment.section_id, user):
            raise ForbiddenActionError("Chỉ Chuyên viên phụ trách đề mục này, Chuyên viên chủ trì hoặc Lãnh đạo mới có thể chốt xử lý góp ý")

        comment.status = "RESOLVED"

        resolution_val = (req.resolution if req and req.resolution in ("ACCEPTED", "PARTIAL", "EXPLAINED") else "ACCEPTED")
        explanation_val = req.explanation.strip() if (req and req.explanation and req.explanation.strip()) else None

        # Lấy danh sách các câu trả lời (replies) trong thread comment
        q_rep = select(Comment).where(Comment.parent_id == comment.id).order_by(Comment.created_at.asc())
        replies = (await db.execute(q_rep)).scalars().all()

        if explanation_val:
            # Nếu chuyên viên nhập nội dung giải trình khi bấm Resolve mà chưa có trong thread, tự động lưu thành comment phản hồi chốt trong thread
            if not any((r.content or "").strip() == explanation_val for r in replies):
                reply_cmt = Comment(
                    id=f"cmt-{uuid.uuid4().hex[:6]}",
                    task_id=task.id,
                    section_id=comment.section_id,
                    parent_id=comment.id,
                    author_id=user.id,
                    anchor_text=comment.anchor_text or "",
                    start_offset=0,
                    end_offset=0,
                    content=explanation_val,
                    status="RESOLVED",
                    created_at=datetime.utcnow()
                )
                db.add(reply_cmt)
        else:
            # Tự động lấy comment phản hồi mới nhất của chuyên viên trong thread đó để ghi vào mục giải trình
            author_replies = [r for r in replies if r.author_id != comment.author_id and (r.content or "").strip()]
            if author_replies:
                explanation_val = author_replies[-1].content.strip()
            elif replies and (replies[-1].content or "").strip():
                explanation_val = replies[-1].content.strip()
            else:
                explanation_val = DEFAULT_EXPLANATION_BY_RESOLUTION.get(
                    resolution_val,
                    DEFAULT_EXPLANATION_BY_RESOLUTION["ACCEPTED"]
                )

        # Tự động đồng bộ vào bản ghi FeedbackItem trong Bảng tiếp thu - giải trình
        q_fb = select(FeedbackItem).where(FeedbackItem.comment_id == comment.id)
        fb = (await db.execute(q_fb)).scalar_one_or_none()
        if not fb:
            q_author = select(User).where(User.id == comment.author_id)
            c_author = (await db.execute(q_author)).scalar_one_or_none()
            s_name = c_author.full_name if c_author else "Thành viên góp ý"
            s_unit = c_author.department.name if c_author and c_author.department else "Đơn vị phối hợp"
            fb = FeedbackItem(
                id=f"fb-{uuid.uuid4().hex[:6]}",
                task_id=task.id,
                comment_id=comment.id,
                section_id=comment.section_id,
                source_name=s_name,
                source_unit=s_unit,
                content=comment.content,
                anchor_text=comment.anchor_text or "",
                resolution=resolution_val,
                explanation=explanation_val,
                revised_text=req.revised_text if (req and req.revised_text) else None,
                created_at=datetime.utcnow()
            )
            db.add(fb)
        else:
            fb.resolution = resolution_val
            fb.explanation = explanation_val
            if req and req.revised_text is not None:
                fb.revised_text = req.revised_text

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="RESOLVE_FEEDBACK",
            entity="Comment",
            entity_id=comment.id,
            task_id=task.id,
            detail={"resolution": resolution_val, "explanation": explanation_val}
        )

        await db.flush()
        return await CommentService._build_comment_dto(db, comment, task, user)

    @staticmethod
    async def patch_status(db: AsyncSession, comment_id: str, status: str, user: User) -> CommentDTO:
        q_c = select(Comment).where(Comment.id == comment_id)
        res_c = await db.execute(q_c)
        comment = res_c.scalar_one_or_none()
        if not comment:
            raise NotFoundError("Không tìm thấy góp ý phản biện")

        if status not in ("OPEN", "RESOLVED", "WONTFIX"):
            raise ValidationError("Trạng thái góp ý không hợp lệ")

        q_t = select(Task).where(Task.id == comment.task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ dự thảo")
        if task.workflow_state not in ("FEEDBACK_COLLECTED", "V2_REVISING") or task.pending_gate != "NONE":
            raise ForbiddenActionError("Không thể thay đổi trạng thái góp ý khi hồ sơ đã khóa hoặc đã hoàn tất đóng gói")
        if not await PermissionService.can_resolve_section_comment(db, task, comment.section_id, user):
            raise ForbiddenActionError("Chỉ Chuyên viên phụ trách đề mục, Chuyên viên chủ trì hoặc Lãnh đạo mới có thể chốt xử lý góp ý")

        comment.status = status
        if status == "OPEN":
            q_fb = select(FeedbackItem).where(FeedbackItem.comment_id == comment.id)
            fb = (await db.execute(q_fb)).scalar_one_or_none()
            if fb:
                fb.resolution = "PENDING"

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="UPDATE_COMMENT_STATUS",
            entity="Comment",
            entity_id=comment.id,
            task_id=task.id,
            detail={"status": status}
        )

        await db.flush()
        return await CommentService._build_comment_dto(db, comment, task, user)

    @staticmethod
    async def _build_comment_dto(
        db: AsyncSession,
        c: Comment,
        task: Optional[Task] = None,
        current_user: Optional[User] = None
    ) -> CommentDTO:
        # Author UserRef
        q_u = select(User).where(User.id == c.author_id)
        res_u = await db.execute(q_u)
        author = res_u.scalar_one_or_none()
        author_ref = UserRef(
            id=author.id if author else "",
            full_name=author.full_name if author else "Cán bộ góp ý",
            department_name=author.department.name if author and author.department else "Đơn vị phối hợp"
        )

        # Section title
        q_s = select(DocumentSection).where(DocumentSection.id == c.section_id)
        res_s = await db.execute(q_s)
        sec = res_s.scalar_one_or_none()
        sec_title = sec.title if sec else ""

        # Replies
        q_rep = select(Comment).where(Comment.parent_id == c.id).order_by(Comment.created_at)
        res_rep = await db.execute(q_rep)
        replies_dto = []
        for r in res_rep.scalars().all():
            q_ru = select(User).where(User.id == r.author_id)
            res_ru = await db.execute(q_ru)
            ru = res_ru.scalar_one_or_none()
            replies_dto.append(CommentDTO(
                id=r.id,
                section_id=r.section_id,
                section_title=sec_title,
                parent_id=r.parent_id,
                author=UserRef(
                    id=ru.id if ru else "",
                    full_name=ru.full_name if ru else "",
                    department_name=ru.department.name if ru and ru.department else ""
                ),
                anchor_text=r.anchor_text,
                start_offset=r.start_offset,
                end_offset=r.end_offset,
                content=r.content,
                status=r.status,
                created_at=r.created_at.isoformat(),
                replies=[],
                latest_suggestion=None
            ))

        # Linked FeedbackItem info (if any)
        q_fb = select(FeedbackItem).where(FeedbackItem.comment_id == c.id)
        fb = (await db.execute(q_fb)).scalar_one_or_none()
        resolution_val = fb.resolution if fb else None
        explanation_val = fb.explanation if fb else None
        revised_val = fb.revised_text if fb else None

        can_resolve_flag = False
        if task and current_user and c.author_id != current_user.id:
            can_resolve_flag = await PermissionService.can_resolve_section_comment(db, task, c.section_id, current_user)

        return CommentDTO(
            id=c.id,
            section_id=c.section_id,
            section_title=sec_title,
            parent_id=c.parent_id,
            author=author_ref,
            anchor_text=c.anchor_text,
            start_offset=c.start_offset,
            end_offset=c.end_offset,
            content=c.content,
            status=c.status,
            created_at=c.created_at.isoformat(),
            resolution=resolution_val,
            explanation=explanation_val,
            revised_text=revised_val,
            can_resolve=can_resolve_flag,
            replies=replies_dto,
            latest_suggestion=None
        )
