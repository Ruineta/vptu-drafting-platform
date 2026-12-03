from typing import List, Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, or_, and_
from backend.app.models.entities import Task, TaskMember, User
from backend.app.schemas.schemas import DashboardDTO, DashboardStatsDTO, TaskSummaryDTO
from backend.app.services.task_service import TaskService
from backend.app.services.permission_service import PermissionService

class DashboardService:
    @staticmethod
    async def get_dashboard_data(db: AsyncSession, user: User) -> DashboardDTO:
        # 1. Stats calculation
        q_total = select(func.count(Task.id))
        total_res = await db.execute(q_total)
        total = total_res.scalar() or 0

        q_final = select(func.count(Task.id)).where(Task.workflow_state == "V2_FINALIZED")
        final_res = await db.execute(q_final)
        finalized = final_res.scalar() or 0

        in_progress = max(0, total - finalized)

        # 2. Get all relevant tasks for this user to evaluate needs_my_action
        member_task_ids = select(TaskMember.task_id).where(TaskMember.user_id == user.id)
        q_tasks = select(Task).where(
            or_(
                Task.leader_id == user.id,
                Task.lead_author_id == user.id,
                Task.id.in_(member_task_ids),
                and_(user.system_role == "CLERK", Task.pending_gate == "COMPLIANCE_REVIEW")
            )
        ).order_by(Task.updated_at.desc())

        res_tasks = await db.execute(q_tasks)
        tasks = res_tasks.scalars().all()

        pending_summaries = []
        waiting_me_count = 0

        for t in tasks:
            summary = await TaskService._build_task_summary(db, t, user)
            if summary.needs_my_action:
                waiting_me_count += 1
                pending_summaries.append(summary)

        stats = DashboardStatsDTO(
            total=total,
            in_progress=in_progress,
            waiting_me=waiting_me_count,
            finalized=finalized
        )

        return DashboardDTO(
            pending=pending_summaries,
            stats=stats
        )
