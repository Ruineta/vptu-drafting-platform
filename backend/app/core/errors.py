from fastapi import HTTPException, status
from typing import Optional, List, Any

class DomainError(HTTPException):
    def __init__(self, status_code: int, code: str, message: str, failed_guards: Optional[List[str]] = None):
        detail = {
            "code": code,
            "message": message
        }
        if failed_guards:
            detail["failed_guards"] = failed_guards
        super().__init__(status_code=status_code, detail=detail)

class ForbiddenActionError(DomainError):
    def __init__(self, message: str = "Bạn không có quyền thực hiện hành động này"):
        super().__init__(status_code=status.HTTP_403_FORBIDDEN, code="FORBIDDEN_ACTION", message=message)

class NotFoundError(DomainError):
    def __init__(self, message: str = "Tài nguyên không tồn tại"):
        super().__init__(status_code=status.HTTP_404_NOT_FOUND, code="NOT_FOUND", message=message)

class GuardFailedError(DomainError):
    def __init__(self, failed_guards: List[str], message: str = "Điều kiện chuyển trạng thái không thỏa mãn"):
        super().__init__(status_code=status.HTTP_409_CONFLICT, code="GUARD_FAILED", message=message, failed_guards=failed_guards)

class InvalidTransitionError(DomainError):
    def __init__(self, message: str = "Hành động không hợp lệ ở trạng thái hiện tại"):
        super().__init__(status_code=status.HTTP_409_CONFLICT, code="INVALID_TRANSITION", message=message)

class VersionConflictError(DomainError):
    def __init__(
        self, 
        message: str = "Nội dung đã thay đổi bởi người khác, vui lòng kiểm tra và hợp nhất",
        server_version: Optional[int] = None,
        server_content_html: Optional[str] = None,
        updated_by_name: Optional[str] = None,
        updated_at: Optional[str] = None
    ):
        super().__init__(status_code=status.HTTP_409_CONFLICT, code="VERSION_CONFLICT", message=message)
        if server_version is not None:
            self.detail["server_version"] = server_version
        if server_content_html is not None:
            self.detail["server_content_html"] = server_content_html
        if updated_by_name is not None:
            self.detail["updated_by_name"] = updated_by_name
        if updated_at is not None:
            self.detail["updated_at"] = updated_at

class SectionLockedError(DomainError):
    def __init__(self, locked_by_name: str, message: Optional[str] = None):
        msg = message or f"Đề mục đang được {locked_by_name} chỉnh sửa"
        super().__init__(status_code=status.HTTP_423_LOCKED, code="SECTION_LOCKED", message=msg)


class ValidationError(DomainError):
    def __init__(self, message: str = "Dữ liệu yêu cầu không hợp lệ"):
        super().__init__(status_code=status.HTTP_400_BAD_REQUEST, code="VALIDATION_ERROR", message=message)


class SemanticConflictError(DomainError):
    def __init__(
        self,
        message: str,
        base_version: int,
        server_version: int,
        overlapping_regions: List[dict],
        base_text: str = "",
        server_text: str = "",
        client_text: str = "",
        server_content_html: str = "",
        updated_by_name: Optional[str] = None,
        updated_at: Optional[str] = None,
    ):
        super().__init__(status_code=status.HTTP_409_CONFLICT, code="SEMANTIC_CONFLICT", message=message)
        self.detail["base_version"] = base_version
        self.detail["server_version"] = server_version
        self.detail["overlapping_regions"] = overlapping_regions
        self.detail["base_text"] = base_text
        self.detail["server_text"] = server_text
        self.detail["client_text"] = client_text
        self.detail["server_content_html"] = server_content_html
        if updated_by_name is not None:
            self.detail["updated_by_name"] = updated_by_name
        if updated_at is not None:
            self.detail["updated_at"] = updated_at
