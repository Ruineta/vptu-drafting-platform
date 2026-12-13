from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import UserDTO, DepartmentRef

router = APIRouter(prefix="/users", tags=["Users"])

@router.get("", response_model=List[UserDTO])
async def list_users(
    system_role: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC01, UC03: Lấy danh sách cán bộ phục vụ giao việc và phân công đề mục
    """
    query = select(User).where(User.is_active == True)
    is_internal = bool(current_user.department and current_user.department.is_internal)
    if current_user.system_role != "ADMIN":
        query = query.where(User.system_role != "ADMIN")
        if not is_internal:
            # Tài khoản đơn vị phối hợp bên ngoài không được liệt kê danh bạ cán bộ nội bộ VPTU
            query = query.where(User.department_id == current_user.department_id)
    if system_role:
        query = query.where(User.system_role == system_role)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.where(User.full_name.ilike(term))

    query = query.order_by(User.full_name)
    res = await db.execute(query)
    users = res.scalars().all()

    dtos = []
    for u in users:
        dept = u.department
        dept_ref = DepartmentRef(
            id=dept.id if dept else "",
            code=dept.code if dept else "",
            name=dept.name if dept else "Văn phòng Thành ủy"
        )
        dtos.append(UserDTO(
            id=u.id,
            username=u.username,
            full_name=u.full_name,
            position_title=u.position_title,
            system_role=u.system_role,
            department=dept_ref,
            is_active=u.is_active
        ))
    return dtos
