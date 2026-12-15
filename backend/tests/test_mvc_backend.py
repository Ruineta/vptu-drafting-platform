import io
import pytest
import anyio
import httpx
from docx import Document as DocxDocument
from backend.app.main import app

def test_auth_login_success():
    anyio.run(_test_auth_login_success)

async def _test_auth_login_success():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post("/api/v1/auth/login", json={
            "username": "chudinhha",
            "password": "Vptu@2026"
        })
        assert res.status_code == 200
        data = res.json()
        assert "access_token" in data
        assert data["user"]["username"] == "chudinhha"
        assert data["user"]["system_role"] == "STAFF"

def test_auth_login_failure():
    anyio.run(_test_auth_login_failure)

async def _test_auth_login_failure():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post("/api/v1/auth/login", json={
            "username": "chudinhha",
            "password": "WrongPassword123"
        })
        assert res.status_code == 401
        assert res.json()["detail"]["code"] == "UNAUTHENTICATED"

def test_protected_endpoint_without_token():
    anyio.run(_test_protected_endpoint_without_token)

async def _test_protected_endpoint_without_token():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/auth/me")
        assert res.status_code == 401

def test_staff_cannot_approve_outline():
    anyio.run(_test_staff_cannot_approve_outline)

async def _test_staff_cannot_approve_outline():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        login_res = await client.post("/api/v1/auth/login", json={
            "username": "chudinhha",
            "password": "Vptu@2026"
        })
        token = login_res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        res = await client.post(
            "/api/v1/tasks/task-init-review/transitions",
            json={"action": "APPROVE_OUTLINE"},
            headers=headers
        )
        assert res.status_code in (403, 409)

def test_leader_fsm_approve_outline():
    anyio.run(_test_leader_fsm_approve_outline)

async def _test_leader_fsm_approve_outline():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        login_an = await client.post("/api/v1/auth/login", json={"username": "nguyenvanan", "password": "Vptu@2026"})
        token_an = login_an.json()["access_token"]
        headers_an = {"Authorization": f"Bearer {token_an}"}

        client.cookies.clear()
        login_ha = await client.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})
        token_ha = login_ha.json()["access_token"]
        headers_ha = {"Authorization": f"Bearer {token_ha}"}

        # Đảm bảo hồ sơ đang ở trạng thái chờ duyệt đề cương (idempotent giữa các lần chạy test)
        detail = (await client.get("/api/v1/tasks/task-init-review", headers=headers_an)).json()
        if detail["workflow_state"] == "OUTLINE_LOCKED":
            await client.post(
                "/api/v1/tasks/task-init-review/transitions",
                json={"action": "REOPEN_OUTLINE", "note": "Mở lại để kiểm thử phê duyệt đề cương"},
                headers=headers_an
            )
            await client.put(
                "/api/v1/tasks/task-init-review/outline",
                json={
                    "orientation_text": "Kiểm tra đột xuất tại các cơ sở, xử lý nghiêm cán bộ né tránh trách nhiệm.",
                    "sections": [
                        {"code": "SEC_I", "title": "I. Mục đích, yêu cầu", "description": "Phần 1", "assignee_user_id": "user-ha"}
                    ]
                },
                headers=headers_ha
            )
            await client.post(
                "/api/v1/tasks/task-init-review/transitions",
                json={"action": "SUBMIT_OUTLINE"},
                headers=headers_ha
            )

        res = await client.post(
            "/api/v1/tasks/task-init-review/transitions",
            json={"action": "APPROVE_OUTLINE"},
            headers=headers_an
        )
        assert res.status_code == 200
        data = res.json()
        assert data["workflow_state"] == "OUTLINE_LOCKED"
        assert data["pending_gate"] == "NONE"
        assert data["is_baseline_locked"] == True

def test_soft_locking_and_version_conflict():
    anyio.run(_test_soft_locking_and_version_conflict)

async def _test_soft_locking_and_version_conflict():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        login_ha = await client.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})
        token_ha = login_ha.json()["access_token"]
        h_ha = {"Authorization": f"Bearer {token_ha}"}

        client.cookies.clear()
        login_nam = await client.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})
        token_nam = login_nam.json()["access_token"]
        h_nam = {"Authorization": f"Bearer {token_nam}"}

        # Trên sec-088-03, cả Chu Đình Hà và Lê Văn Nam đều có quyền EDIT; không bị khóa mềm chặn nhau
        sec_info = (await client.get("/api/v1/sections/sec-088-03", headers=h_ha)).json()
        base_ver = sec_info["version_no"]

        save_ha = await client.put(
            "/api/v1/sections/sec-088-03/content",
            json={"content_html": f"{sec_info['content_html']}<p>Cập nhật A</p>", "lock_token": "auto", "base_version": base_ver},
            headers=h_ha,
        )
        assert save_ha.status_code == 200
        assert save_ha.json()["version_no"] == base_ver + 1

        # Người sau lưu với base_version cũ bị phát hiện xung đột phiên bản (409 VERSION_CONFLICT) chứ không phải SECTION_LOCKED
        conflict_res = await client.put(
            "/api/v1/sections/sec-088-03/content",
            json={"content_html": "<p>Cập nhật B lệch phiên bản</p>", "lock_token": "auto", "base_version": base_ver},
            headers=h_nam,
        )
        assert conflict_res.status_code == 409
        assert conflict_res.json()["detail"]["code"] == "VERSION_CONFLICT"


def test_lead_author_create_task_by_leader_directive():
    anyio.run(_test_lead_author_create_task_by_leader_directive)

async def _test_lead_author_create_task_by_leader_directive():
    """
    TC-INIT-01 & TC-INIT-02:
    Kiểm tra logic Chuyên viên chủ trì (STAFF) khởi tạo hồ sơ dự thảo & khung đề cương ban đầu
    theo yêu cầu chỉ đạo của Lãnh đạo (Lãnh đạo không trực tiếp vào tạo giao việc).
    """
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Cán bộ đơn vị phối hợp bên ngoài (SO_TAI_CHINH) không có quyền khởi tạo hồ sơ dự thảo -> 403
        login_ext = await client.post("/api/v1/auth/login", json={"username": "stc_reviewer", "password": "Vptu@2026"})
        token_ext = login_ext.json()["access_token"]
        res_forbidden = await client.post(
            "/api/v1/tasks",
            json={
                "title": "Hồ sơ thử nghiệm không hợp lệ",
                "document_type": "KE_HOACH",
                "leader_id": "user-an"
            },
            headers={"Authorization": f"Bearer {token_ext}"}
        )
        assert res_forbidden.status_code == 403

        # 2. Chuyên viên chủ trì (chudinhha - STAFF) đăng nhập
        client.cookies.clear()
        login_ha = await client.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})
        token_ha = login_ha.json()["access_token"]
        headers_ha = {"Authorization": f"Bearer {token_ha}"}

        # 2a. Truyền leader_id không phải là Lãnh đạo (ví dụ truyền chuyên viên user-nam) -> Bị chặn 403
        res_bad_leader = await client.post(
            "/api/v1/tasks",
            json={
                "title": "Kế hoạch chuyển đổi số năm 2026",
                "document_type": "KE_HOACH",
                "leader_id": "user-nam"
            },
            headers=headers_ha
        )
        assert res_bad_leader.status_code == 403

        # 2b. Chuyên viên chủ trì khởi tạo hồ sơ hợp lệ theo văn bản giao việc & chỉ đạo của Lãnh đạo (user-an)
        res_create = await client.post(
            "/api/v1/tasks",
            json={
                "title": "Kế hoạch ứng dụng dữ liệu số trong công tác tham mưu tại Văn phòng Thành ủy giai đoạn 2026 - 2030",
                "document_type": "KE_HOACH",
                "assignment_ref": "Thông báo số 158-TB/TU ngày 20/03/2026 của Thường trực Thành ủy",
                "orientation_text": "Thực hiện theo yêu cầu chỉ đạo của đồng chí Phó Chánh Văn phòng Nguyễn Văn An: tập trung chuẩn hóa quy trình số và tận dụng hạ tầng sẵn có.",
                "deadline": "2026-12-31",
                "leader_id": "user-an",
                "initial_sections": [
                    {"code": "SEC_I", "title": "I. Sự cần thiết và căn cứ ban hành", "description": "Căn cứ chính trị, pháp lý và thực tiễn"},
                    {"code": "SEC_II", "title": "II. Mục tiêu và chỉ tiêu cụ thể", "description": "Mục tiêu chung và các chỉ tiêu định lượng"}
                ]
            },
            headers=headers_ha
        )
        assert res_create.status_code == 200
        task_data = res_create.json()
        assert task_data["workflow_state"] == "INITIAL"
        assert task_data["pending_gate"] == "NONE"
        assert task_data["leader"]["id"] == "user-an"
        assert task_data["lead_author"]["id"] == "user-ha"
        assert task_data["my_task_role"] == "LEAD_AUTHOR"
        assert task_data["assignment_ref"] == "Thông báo số 158-TB/TU ngày 20/03/2026 của Thường trực Thành ủy"
        assert "SUBMIT_OUTLINE" in task_data["allowed_actions"]
        assert "EDIT_OUTLINE" in task_data["allowed_actions"]


def test_outline_setup_and_multi_section_document_merge():
    anyio.run(_test_outline_setup_and_multi_section_document_merge)

async def _test_outline_setup_and_multi_section_document_merge():
    """
    TC-OUTLINE-01, TC-MERGE-01 & TC-MERGE-02:
    Kiểm tra trọn vẹn luồng:
    1. Chuyên viên chủ trì khởi tạo hồ sơ theo yêu cầu của Lãnh đạo -> Lập đề cương -> Guard kiểm tra phân công -> Trình Lãnh đạo phê duyệt khóa đề cương.
    2. Mở soạn thảo -> Nhiều chuyên viên biên soạn các đề mục độc lập -> Hợp nhất (Merge) các đề mục theo thứ tự thành văn bản hoàn chỉnh và lưu vết lịch sử.
    3. Phát hành lấy ý kiến -> Tiếp thu góp ý neo ngữ cảnh -> Hợp nhất (Merge/Sync) câu chữ tiếp thu vào Dự thảo hoàn thiện (V2) và kết xuất file Word (.docx).
    """
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # Đăng nhập 3 vai trò: Chuyên viên chủ trì (user-ha), Chuyên viên phối hợp (user-nam), Lãnh đạo (user-an), Cán bộ góp ý (user-tuan)
        token_ha = (await client.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})).json()["access_token"]
        client.cookies.clear()
        token_nam = (await client.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})).json()["access_token"]
        client.cookies.clear()
        token_an = (await client.post("/api/v1/auth/login", json={"username": "nguyenvanan", "password": "Vptu@2026"})).json()["access_token"]
        client.cookies.clear()
        token_tuan = (await client.post("/api/v1/auth/login", json={"username": "stc_reviewer", "password": "Vptu@2026"})).json()["access_token"]

        h_ha = {"Authorization": f"Bearer {token_ha}"}
        h_nam = {"Authorization": f"Bearer {token_nam}"}
        h_an = {"Authorization": f"Bearer {token_an}"}
        h_tuan = {"Authorization": f"Bearer {token_tuan}"}

        # Bước 1: Chuyên viên chủ trì (user-ha) khởi tạo hồ sơ dự thảo theo yêu cầu chỉ đạo của Lãnh đạo (user-an)
        create_res = await client.post(
            "/api/v1/tasks",
            json={
                "title": "Kế hoạch phối hợp kiểm thử hợp nhất văn bản dự thảo năm 2026",
                "document_type": "KE_HOACH",
                "assignment_ref": "Thông báo số 199-TB/TU ngày 25/03/2026",
                "orientation_text": "Đảm bảo tiến độ chuyển đổi số toàn diện và tiết kiệm kinh phí đầu tư.",
                "leader_id": "user-an"
            },
            headers=h_ha
        )
        assert create_res.status_code == 200
        task_id = create_res.json()["id"]

        # Bước 2: Thêm chuyên viên phối hợp (user-nam) vào Tổ soạn thảo
        mem_res = await client.post(
            f"/api/v1/tasks/{task_id}/members",
            json={"user_id": "user-nam", "task_role": "SECTION_AUTHOR"},
            headers=h_ha
        )
        assert mem_res.status_code == 200

        # Bước 3: Kiểm tra Guard khi trình đề cương mà còn đề mục chưa gán người phụ trách
        await client.put(
            f"/api/v1/tasks/{task_id}/outline",
            json={
                "orientation_text": "Định hướng chi tiết 3 phần của Kế hoạch.",
                "sections": [
                    {"code": "SEC_I", "title": "I. Đánh giá thực trạng", "description": "Phần 1", "assignee_user_id": "user-ha"},
                    {"code": "SEC_II", "title": "II. Mục tiêu chuyển đổi số", "description": "Phần 2", "assignee_user_id": None}
                ]
            },
            headers=h_ha
        )
        guard_fail_res = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "SUBMIT_OUTLINE"},
            headers=h_ha
        )
        assert guard_fail_res.status_code == 409
        assert guard_fail_res.json()["detail"]["code"] == "GUARD_FAILED"

        # Bước 4: Cập nhật đề cương đầy đủ 3 đề mục (Mục I, II giao user-ha; Mục III giao user-nam) và Trình duyệt
        outline_res = await client.put(
            f"/api/v1/tasks/{task_id}/outline",
            json={
                "orientation_text": "Định hướng chi tiết 3 phần của Kế hoạch theo chỉ đạo của Lãnh đạo.",
                "sections": [
                    {"code": "SEC_I", "title": "I. Sự cần thiết và căn cứ", "description": "Phần I", "assignee_user_id": "user-ha"},
                    {"code": "SEC_II", "title": "II. Mục tiêu và lộ trình", "description": "Phần II", "assignee_user_id": "user-ha"},
                    {"code": "SEC_III", "title": "III. Giải pháp và kinh phí thực hiện", "description": "Phần III", "assignee_user_id": "user-nam"}
                ]
            },
            headers=h_ha
        )
        assert outline_res.status_code == 200
        assert len(outline_res.json()["sections"]) == 3

        sub_outline_res = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "SUBMIT_OUTLINE"},
            headers=h_ha
        )
        assert sub_outline_res.status_code == 200
        assert sub_outline_res.json()["pending_gate"] == "OUTLINE_REVIEW"

        # Bước 5: Lãnh đạo phụ trách (user-an) phê duyệt và khóa đề cương -> Chuyên viên chủ trì mở soạn thảo
        app_outline_res = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "APPROVE_OUTLINE"},
            headers=h_an
        )
        assert app_outline_res.status_code == 200
        assert app_outline_res.json()["workflow_state"] == "OUTLINE_LOCKED"
        assert app_outline_res.json()["is_baseline_locked"] is True

        start_draft_res = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "START_DRAFTING"},
            headers=h_ha
        )
        assert start_draft_res.status_code == 200
        assert start_draft_res.json()["workflow_state"] == "V1_DRAFTING"

        # Bước 6: Soạn thảo song song trên từng đề mục và kiểm tra phân quyền + Merge các đề mục
        secs_res = await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)
        assert secs_res.status_code == 200
        secs = secs_res.json()
        assert len(secs) == 3
        sec1_id, sec2_id, sec3_id = secs[0]["id"], secs[1]["id"], secs[2]["id"]

        # Chuyên viên phối hợp (user-nam) cố sửa Mục I của user-ha -> Bị chặn 403
        unauth_edit = await client.put(
            f"/api/v1/sections/{sec1_id}/content",
            json={"content_html": "<p>Sửa trái phép</p>", "lock_token": "dummy", "base_version": 1},
            headers=h_nam
        )
        assert unauth_edit.status_code == 403

        # user-ha biên soạn Mục I và Mục II
        r1 = await client.put(
            f"/api/v1/sections/{sec1_id}/content",
            json={
                "content_html": "<p>Nội dung Phần I: Căn cứ Nghị quyết số 18-NQ/TU của Thành ủy Hà Nội.</p>",
                "lock_token": "auto",
                "base_version": 1
            },
            headers=h_ha
        )
        assert r1.status_code == 200

        r2 = await client.put(
            f"/api/v1/sections/{sec2_id}/content",
            json={
                "content_html": "<p>Nội dung Phần II: Hoàn thành số hóa 100% quy trình vào năm 2028 trên toàn địa bàn.</p>",
                "lock_token": "auto",
                "base_version": 1
            },
            headers=h_ha
        )
        assert r2.status_code == 200

        # user-nam biên soạn Mục III được phân công
        r3 = await client.put(
            f"/api/v1/sections/{sec3_id}/content",
            json={
                "content_html": "<p>Nội dung Phần III: Dự kiến kinh phí đầu tư là 50.000 tỷ đồng mua sắm thiết bị mới.</p>",
                "lock_token": "auto",
                "base_version": 1
            },
            headers=h_nam
        )
        assert r3.status_code == 200
        assert r3.json()["version_no"] == 2

        # Kiểm tra kết xuất Word (.docx) đã hợp nhất (merge) đủ cả 3 đề mục từ 2 chuyên viên theo đúng thứ tự
        export_v1 = await client.get(f"/api/v1/tasks/{task_id}/package/export?kind=DU_THAO", headers=h_ha)
        assert export_v1.status_code == 200
        doc_v1_merged = DocxDocument(io.BytesIO(export_v1.content))
        full_text_v1 = "\n".join(p.text for p in doc_v1_merged.paragraphs)
        assert "Nội dung Phần I: Căn cứ Nghị quyết số 18-NQ/TU" in full_text_v1
        assert "Nội dung Phần II: Hoàn thành số hóa 100% quy trình vào năm 2028" in full_text_v1
        assert "Nội dung Phần III: Dự kiến kinh phí đầu tư là 50.000 tỷ đồng" in full_text_v1
        assert full_text_v1.index("Nội dung Phần I") < full_text_v1.index("Nội dung Phần II") < full_text_v1.index("Nội dung Phần III")

        # Bước 7: Phát hành lấy ý kiến -> Tạo góp ý neo ngữ cảnh -> Chuyển sang Tiếp thu hoàn thiện (nhân bản V1 -> V2)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        rel_v1 = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={
                "action": "RELEASE_V1",
                "payload": {"reviewer_ids": ["user-tuan"], "feedback_deadline": "2099-06-30"}
            },
            headers=h_an
        )
        assert rel_v1.status_code == 200
        assert rel_v1.json()["workflow_state"] == "FEEDBACK_COLLECTED"

        # Cán bộ góp ý (user-tuan) gửi 2 bình luận neo ngữ cảnh vào Mục II và Mục III
        c_res1 = await client.post(
            f"/api/v1/tasks/{task_id}/comments",
            json={
                "section_id": sec2_id,
                "anchor_text": "vào năm 2028",
                "content": "Đề nghị rút ngắn lộ trình hoàn thành sớm hơn vào năm 2027."
            },
            headers=h_tuan
        )
        assert c_res1.status_code == 200

        c_res2 = await client.post(
            f"/api/v1/tasks/{task_id}/comments",
            json={
                "section_id": sec3_id,
                "anchor_text": "50.000 tỷ đồng mua sắm thiết bị mới",
                "content": "Đề nghị giảm xuống 35.000 tỷ đồng và tận dụng thiết bị sẵn có."
            },
            headers=h_tuan
        )
        assert c_res2.status_code == 200

        # Chuyên viên chủ trì đóng đợt lấy ý kiến -> Hệ thống nhân bản sang Dự thảo hoàn thiện (V2) và sinh FeedbackItems
        close_fb = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "CLOSE_FEEDBACK"},
            headers=h_ha
        )
        assert close_fb.status_code == 200
        assert close_fb.json()["workflow_state"] == "V2_REVISING"

        # Bước 8: Chuyên viên chủ trì tự chỉnh sửa trực tiếp đề mục dự thảo và ghi nhận trạng thái vào Bảng tiếp thu - giải trình
        fb_list = (await client.get(f"/api/v1/tasks/{task_id}/feedback-items", headers=h_ha)).json()
        assert len(fb_list) == 2

        fb_sec2 = next(f for f in fb_list if f["anchor_text"] == "vào năm 2028")
        fb_sec3 = next(f for f in fb_list if f["anchor_text"] == "50.000 tỷ đồng mua sắm thiết bị mới")

        await client.put(
            f"/api/v1/feedback-items/{fb_sec2['id']}",
            json={
                "resolution": "ACCEPTED",
                "revised_text": "vào năm 2027",
                "explanation": "Tiếp thu toàn bộ để đẩy nhanh tiến độ số hóa."
            },
            headers=h_ha
        )
        await client.put(
            f"/api/v1/feedback-items/{fb_sec3['id']}",
            json={
                "resolution": "PARTIAL",
                "revised_text": "38.000 tỷ đồng và tận dụng tối đa hạ tầng máy chủ hiện có",
                "explanation": "Tiếp thu một phần, điều chỉnh dự toán phù hợp định mức."
            },
            headers=h_ha
        )

        # Chuyên viên chủ trì trực tiếp chỉnh sửa nội dung đề mục trên Dự thảo hoàn thiện (V2)
        secs_v2_before = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V2", headers=h_ha)).json()
        assert len(secs_v2_before) == 3

        await client.put(
            f"/api/v1/sections/{secs_v2_before[1]['id']}/content",
            json={
                "content_html": secs_v2_before[1]["content_html"].replace("vào năm 2028", "vào năm 2027"),
                "lock_token": "auto",
                "base_version": secs_v2_before[1]["version_no"]
            },
            headers=h_ha
        )
        await client.put(
            f"/api/v1/sections/{secs_v2_before[2]['id']}/content",
            json={
                "content_html": secs_v2_before[2]["content_html"].replace("50.000 tỷ đồng mua sắm thiết bị mới", "38.000 tỷ đồng và tận dụng tối đa hạ tầng máy chủ hiện có"),
                "lock_token": "auto",
                "base_version": secs_v2_before[2]["version_no"]
            },
            headers=h_ha
        )

        # Kiểm tra nội dung các đề mục trên Dự thảo hoàn thiện (V2) và lịch sử phiên bản
        secs_v2 = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V2", headers=h_ha)).json()
        assert "vào năm 2027" in secs_v2[1]["content_html"]
        assert "38.000 tỷ đồng và tận dụng tối đa hạ tầng máy chủ hiện có" in secs_v2[2]["content_html"]
        assert secs_v2[1]["version_no"] == 2
        assert secs_v2[2]["version_no"] == 2

        revs_v2_sec2 = (await client.get(f"/api/v1/sections/{secs_v2[1]['id']}/revisions", headers=h_ha)).json()
        assert len(revs_v2_sec2) >= 1
        assert "vào năm 2028" in revs_v2_sec2[0]["content_html"]

        # Kiểm tra kết xuất Word (.docx) của Dự thảo hoàn thiện
        export_v2 = await client.get(f"/api/v1/tasks/{task_id}/package/export?kind=DU_THAO", headers=h_ha)
        assert export_v2.status_code == 200
        doc_v2_merged = DocxDocument(io.BytesIO(export_v2.content))
        full_text_v2 = "\n".join(p.text for p in doc_v2_merged.paragraphs)
        assert "vào năm 2027" in full_text_v2
        assert "38.000 tỷ đồng và tận dụng tối đa hạ tầng máy chủ hiện có" in full_text_v2


def test_clean_uc01_to_uc04_workflow_zero_initial_sections():
    anyio.run(_test_clean_uc01_to_uc04_workflow_zero_initial_sections)

async def _test_clean_uc01_to_uc04_workflow_zero_initial_sections():
    """
    Kiểm tra đúng luồng UC01 -> UC02 -> UC03 -> UC04 -> UC05:
    1. UC01: Tạo hồ sơ mới (không truyền initial_sections) -> 0 đề mục được tạo sẵn.
    2. UC02: Soạn thảo nội dung Đề cương dự thảo (outline_content) tách biệt khỏi orientation_text -> Trình duyệt đề cương.
    3. UC03: Lãnh đạo phê duyệt đề cương -> OUTLINE_LOCKED.
    4. UC04: Thêm chuyên viên phối hợp, tạo đề mục & phân công biên soạn -> Guard START_DRAFTING chặn nếu chưa có/chưa gán -> START_DRAFTING thành công.
    5. UC05: Phân quyền từng đề mục hoạt động chuẩn xác theo người được gán.
    """
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        token_ha = (await client.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})).json()["access_token"]
        client.cookies.clear()
        token_nam = (await client.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})).json()["access_token"]
        client.cookies.clear()
        token_an = (await client.post("/api/v1/auth/login", json={"username": "nguyenvanan", "password": "Vptu@2026"})).json()["access_token"]

        h_ha = {"Authorization": f"Bearer {token_ha}"}
        h_nam = {"Authorization": f"Bearer {token_nam}"}
        h_an = {"Authorization": f"Bearer {token_an}"}

        # 1. UC01: Tạo hồ sơ mới -> bắt đầu với 0 đề mục
        res_create = await client.post(
            "/api/v1/tasks",
            json={
                "title": "Kế hoạch kiểm thử luồng khởi tạo sạch không sinh đề mục giả",
                "document_type": "KE_HOACH",
                "assignment_ref": "Thông báo số 202-TB/TU",
                "orientation_text": "Bám sát chỉ đạo cải cách thủ tục hành chính Đảng.",
                "leader_id": "user-an"
            },
            headers=h_ha
        )
        assert res_create.status_code == 200
        task_id = res_create.json()["id"]

        secs_init = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)).json()
        assert len(secs_init) == 0

        # Chưa viết đề cương mà trình duyệt -> 409 GUARD_FAILED
        fail_empty_outline = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "SUBMIT_OUTLINE"},
            headers=h_ha
        )
        assert fail_empty_outline.status_code == 409

        # 2. UC02: Soạn thảo Đề cương chi tiết (outline_content) và trình duyệt (vẫn 0 đề mục)
        upd_outline = await client.put(
            f"/api/v1/tasks/{task_id}/outline",
            json={
                "outline_content": "<p><strong>I. Sự cần thiết</strong></p><p><strong>II. Mục tiêu và giải pháp</strong></p>"
            },
            headers=h_ha
        )
        assert upd_outline.status_code == 200
        assert "I. Sự cần thiết" in upd_outline.json()["outline_content"]

        sub_res = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "SUBMIT_OUTLINE"},
            headers=h_ha
        )
        assert sub_res.status_code == 200
        assert sub_res.json()["pending_gate"] == "OUTLINE_REVIEW"

        # 3. UC03: Lãnh đạo đọc thấy outline_content và phê duyệt đề cương
        detail_an = (await client.get(f"/api/v1/tasks/{task_id}", headers=h_an)).json()
        assert "I. Sự cần thiết" in detail_an["outline_content"]

        app_res = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "APPROVE_OUTLINE", "note": "Thống nhất bố cục 2 phần chính."},
            headers=h_an
        )
        assert app_res.status_code == 200
        assert app_res.json()["workflow_state"] == "OUTLINE_LOCKED"
        assert "EDIT_OUTLINE" in (await client.get(f"/api/v1/tasks/{task_id}", headers=h_ha)).json()["allowed_actions"]

        # 4. UC04: Thử START_DRAFTING khi chưa thiết lập đề mục -> 409 GUARD_FAILED
        fail_start = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "START_DRAFTING"},
            headers=h_ha
        )
        assert fail_start.status_code == 409

        # Thêm Lê Văn Nam làm Chuyên viên biên soạn -> Thiết lập 2 đề mục -> Phân công Mục II cho Lê Văn Nam
        await client.post(
            f"/api/v1/tasks/{task_id}/members",
            json={"user_id": "user-nam", "task_role": "SECTION_AUTHOR"},
            headers=h_ha
        )
        setup_res = await client.put(
            f"/api/v1/tasks/{task_id}/outline",
            json={
                "sections": [
                    {"code": "SEC_1", "title": "I. Sự cần thiết", "description": "", "assignee_user_id": "user-ha"},
                    {"code": "SEC_2", "title": "II. Mục tiêu và giải pháp", "description": "", "assignee_user_id": "user-nam"}
                ]
            },
            headers=h_ha
        )
        assert setup_res.status_code == 200
        assert len(setup_res.json()["sections"]) == 2

        ok_start = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "START_DRAFTING"},
            headers=h_ha
        )
        assert ok_start.status_code == 200
        assert ok_start.json()["workflow_state"] == "V1_DRAFTING"

        # 5. UC05: Kiểm tra phân quyền cho user-nam (chỉ sửa được Mục II, không sửa được Mục I)
        secs_nam = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_nam)).json()
        assert len(secs_nam) == 2
        assert secs_nam[0]["can_edit"] is False
        assert secs_nam[1]["can_edit"] is True

        # 6. Kiểm tra Tờ trình (TO_TRINH): Không fallback sang DU_THAO, khởi tạo 0 đề mục ban đầu
        tt_before = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=TO_TRINH&version=V1", headers=h_ha)).json()
        assert len(tt_before) == 0

        # Chuyên viên phối hợp (user-nam) không được phép khởi tạo Tờ trình -> 403
        tt_forbidden = await client.post(f"/api/v1/tasks/{task_id}/to-trinh/init", headers=h_nam)
        assert tt_forbidden.status_code == 403

        # Chuyên viên chủ trì (user-ha) khởi tạo Tờ trình chuẩn 4 phần
        tt_init = await client.post(f"/api/v1/tasks/{task_id}/to-trinh/init", headers=h_ha)
        assert tt_init.status_code == 200
        tt_secs_ha = tt_init.json()
        assert len(tt_secs_ha) == 4
        assert all(s["can_edit"] is True for s in tt_secs_ha)

        # Chuyên viên phối hợp (user-nam) xem Tờ trình: chỉ được xem (can_edit = False)
        tt_secs_nam = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=TO_TRINH&version=V1", headers=h_nam)).json()
        assert len(tt_secs_nam) == 4
        assert all(s["can_edit"] is False for s in tt_secs_nam)

        # 7. Soạn thảo nội dung 2 đề mục -> Trình & Duyệt phát hành lấy ý kiến
        sec1_id, sec2_id = secs_nam[0]["id"], secs_nam[1]["id"]
        await client.put(
            f"/api/v1/sections/{sec1_id}/content",
            json={"content_html": "<p>Nội dung Mục I: Sự cần thiết ban hành Quy chế phối hợp công tác năm 2026.</p>", "lock_token": "auto", "base_version": 1},
            headers=h_ha
        )
        await client.put(
            f"/api/v1/sections/{sec2_id}/content",
            json={"content_html": "<p>Nội dung Mục II: Thời hạn báo cáo định kỳ vào ngày 25 hằng tháng.</p>", "lock_token": "auto", "base_version": 1},
            headers=h_nam
        )
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "RELEASE_V1", "payload": {"reviewer_ids": ["user-tuan"], "feedback_deadline": "2099-08-15"}},
            headers=h_an
        )

        client.cookies.clear()
        token_tuan = (await client.post("/api/v1/auth/login", json={"username": "stc_reviewer", "password": "Vptu@2026"})).json()["access_token"]
        h_tuan = {"Authorization": f"Bearer {token_tuan}"}
        # Góp ý 1 vào Mục II (do user-nam phụ trách)
        cmt1 = (await client.post(
            f"/api/v1/tasks/{task_id}/comments",
            json={"section_id": sec2_id, "anchor_text": "ngày 25 hằng tháng", "content": "Đề nghị lùi thời hạn báo cáo sang ngày 28 hằng tháng."},
            headers=h_tuan
        )).json()

        # Góp ý 2 vào Mục I (do user-ha phụ trách)
        cmt2 = (await client.post(
            f"/api/v1/tasks/{task_id}/comments",
            json={"section_id": sec1_id, "anchor_text": "Quy chế phối hợp", "content": "Đề nghị bổ sung căn cứ Quyết định số 12-QĐ/TU."},
            headers=h_tuan
        )).json()

        # user-nam (SECTION_AUTHOR của Mục II) trả lời trên thread cmt1 và bấm Resolve -> Tự động lấy reply ghi vào Bảng tiếp thu - giải trình
        reply_res = await client.post(
            f"/api/v1/tasks/{task_id}/comments",
            json={
                "section_id": sec2_id,
                "parent_id": cmt1["id"],
                "anchor_text": "ngày 25 hằng tháng",
                "content": "Tiếp thu một phần, điều chỉnh thời hạn báo cáo thành ngày 27 hằng tháng để kịp tổng hợp trình Thường trực."
            },
            headers=h_nam
        )
        assert reply_res.status_code == 200

        res_cmt1 = await client.post(
            f"/api/v1/comments/{cmt1['id']}/resolve",
            json={"resolution": "PARTIAL"},
            headers=h_nam
        )
        assert res_cmt1.status_code == 200
        assert res_cmt1.json()["status"] == "RESOLVED"
        assert res_cmt1.json()["resolution"] == "PARTIAL"
        assert "ngày 27 hằng tháng" in res_cmt1.json()["explanation"]

        # Kiểm tra Bảng tiếp thu - giải trình đã tự động cập nhật nội dung từ thread comment của user-nam
        fb_items = (await client.get(f"/api/v1/tasks/{task_id}/feedback-items", headers=h_ha)).json()
        assert len(fb_items) == 2
        fb1 = next(f for f in fb_items if f["comment_id"] == cmt1["id"])
        assert fb1["resolution"] == "PARTIAL"
        assert "ngày 27 hằng tháng" in fb1["explanation"]

        # Trong thời gian lấy ý kiến (chưa hết hạn), chưa thể gọi trực tiếp SUBMIT_V2 trước khi chốt góp ý -> 403
        early_submit_v2 = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "SUBMIT_V2"},
            headers=h_ha
        )
        assert early_submit_v2.status_code == 403

        # Chốt góp ý (CLOSE_FEEDBACK -> V2_REVISING)
        close_res = await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "CLOSE_FEEDBACK"}, headers=h_ha)
        assert close_res.status_code == 200
        assert close_res.json()["workflow_state"] == "V2_REVISING"

        # Thử trình Lãnh đạo phê duyệt (SUBMIT_V2) khi cmt2 vẫn đang PENDING -> Bị Guard chặn (409)
        fail_submit_v2 = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "SUBMIT_V2"},
            headers=h_ha
        )
        assert fail_submit_v2.status_code == 409

        # user-ha chốt Resolve cho cmt2 -> Trình Lãnh đạo (SUBMIT_V2 -> READY_TO_SIGN)
        await client.post(
            f"/api/v1/comments/{cmt2['id']}/resolve",
            json={"resolution": "ACCEPTED", "explanation": "Tiếp thu bổ sung Quyết định số 12-QĐ/TU vào phần căn cứ."},
            headers=h_ha
        )

        # Kiểm tra ở V2_REVISING: Liên kết section_id của Comment, FeedbackItem và lịch sử SectionRevision vẫn bảo toàn 100%
        v2_secs = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V2", headers=h_nam)).json()
        assert v2_secs[1]["can_edit"] is True
        v2_revs = (await client.get(f"/api/v1/sections/{v2_secs[1]['id']}/revisions", headers=h_nam)).json()
        assert len(v2_revs) >= 1

        submit_v2_res = await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V2"}, headers=h_ha)
        assert submit_v2_res.status_code == 200
        assert submit_v2_res.json()["pending_gate"] == "READY_TO_SIGN"

        sign_res = await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SIGN_PACKAGE"}, headers=h_an)
        assert sign_res.status_code == 200
        assert sign_res.json()["workflow_state"] == "V2_FINALIZED"


def test_comment_only_allowed_in_feedback_stage_and_before_deadline():
    anyio.run(_test_comment_only_allowed_in_feedback_stage_and_before_deadline)


async def _test_comment_only_allowed_in_feedback_stage_and_before_deadline():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        h_ha = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'chudinhha', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_an = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'nguyenvanan', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_tuan = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'stc_reviewer', 'password': 'Vptu@2026'})).json()['access_token']}"}

        task_id = (await client.post("/api/v1/tasks", json={"title": "Kiểm soát quyền góp ý theo giai đoạn", "document_type": "KE_HOACH", "leader_id": "user-an", "outline_content": "<p>Đề cương chuẩn</p>"}, headers=h_ha)).json()["id"]
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_OUTLINE"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "APPROVE_OUTLINE"}, headers=h_an)
        await client.put(f"/api/v1/tasks/{task_id}/outline", json={"sections": [{"code": "SEC_1", "title": "Mục I", "order_index": 1, "assignee_user_id": "user-ha"}]}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "START_DRAFTING"}, headers=h_ha)

        secs = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)).json()
        sec_id = secs[0]["id"]
        await client.put(f"/api/v1/sections/{sec_id}/content", json={"content_html": "<p>Nội dung soạn thảo mục I đủ độ dài hợp lệ.</p>", "lock_token": "auto", "base_version": 1}, headers=h_ha)

        # Ở V1_DRAFTING chưa phát hành lấy ý kiến -> không được tạo comment (tránh trộn trao đổi nháp vào bảng giải trình)
        cmt_v1 = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec_id, "anchor_text": "Nội dung", "start_offset": 0, "end_offset": 8, "content": "Nháp nội bộ"}, headers=h_ha)
        assert cmt_v1.status_code == 403

        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        # Phát hành lấy ý kiến với hạn quá khứ để kiểm tra khóa quá hạn
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "RELEASE_V1", "payload": {"reviewer_ids": ["user-tuan"], "feedback_deadline": "2020-01-01"}}, headers=h_an)
        cmt_expired = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec_id, "anchor_text": "Nội dung", "start_offset": 0, "end_offset": 8, "content": "Góp ý quá hạn"}, headers=h_tuan)
        assert cmt_expired.status_code == 403

        # Chốt lấy ý kiến sang V2_REVISING -> Reviewer không còn quyền tạo góp ý mới
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "CLOSE_FEEDBACK"}, headers=h_ha)
        cmt_v2 = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec_id, "anchor_text": "Nội dung", "start_offset": 0, "end_offset": 8, "content": "Góp ý sau chốt"}, headers=h_tuan)
        assert cmt_v2.status_code == 403


def test_return_v2_and_request_redraft_v2_resync():
    anyio.run(_test_return_v2_and_request_redraft_v2_resync)


async def _test_return_v2_and_request_redraft_v2_resync():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        h_ha = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'chudinhha', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_an = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'nguyenvanan', 'password': 'Vptu@2026'})).json()['access_token']}"}

        task_id = (await client.post("/api/v1/tasks", json={"title": "Kiểm tra RETURN_V2 và vòng lặp REQUEST_REDRAFT", "document_type": "KE_HOACH", "leader_id": "user-an", "outline_content": "<p>Đề cương chuẩn</p>"}, headers=h_ha)).json()["id"]
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_OUTLINE"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "APPROVE_OUTLINE"}, headers=h_an)
        await client.put(f"/api/v1/tasks/{task_id}/outline", json={"sections": [{"code": "SEC_1", "title": "Mục I", "order_index": 1, "assignee_user_id": "user-ha"}]}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "START_DRAFTING"}, headers=h_ha)
        secs = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)).json()
        sec_id = secs[0]["id"]
        await client.put(f"/api/v1/sections/{sec_id}/content", json={"content_html": "<p>Nội dung vòng 1</p>", "lock_token": "auto", "base_version": 1}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "RELEASE_V1", "payload": {"reviewer_ids": ["user-tuan"], "feedback_deadline": "2099-12-31"}}, headers=h_an)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "CLOSE_FEEDBACK"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V2"}, headers=h_ha)

        # Lãnh đạo trả lại bản hoàn thiện về V2_REVISING (RETURN_V2) mà không đạp về V1_DRAFTING
        ret_v2 = await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "RETURN_V2", "note": "Chỉnh lại câu chữ mục I"}, headers=h_an)
        assert ret_v2.status_code == 200
        assert ret_v2.json()["workflow_state"] == "V2_REVISING"
        assert ret_v2.json()["pending_gate"] == "NONE"

        # Lãnh đạo yêu cầu soạn lại vòng 2 (REQUEST_REDRAFT) -> sửa V1 -> đi lại -> V2 phải nhận nội dung mới
        redraft = await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "REQUEST_REDRAFT", "note": "Bổ sung lại từ đầu"}, headers=h_an)
        assert redraft.status_code == 200
        assert redraft.json()["workflow_state"] == "V1_DRAFTING"

        v1_secs2 = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)).json()
        await client.put(f"/api/v1/sections/{v1_secs2[0]['id']}/content", json={"content_html": "<p>Nội dung vòng 2 mới nhất</p>", "lock_token": "auto", "base_version": v1_secs2[0]["version_no"]}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "RELEASE_V1", "payload": {"reviewer_ids": ["user-tuan"], "feedback_deadline": "2099-12-31"}}, headers=h_an)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "CLOSE_FEEDBACK"}, headers=h_ha)

        v2_secs2 = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V2", headers=h_ha)).json()
        assert "Nội dung vòng 2 mới nhất" in v2_secs2[0]["content_html"]


def test_to_trinh_doc_type_no_duplicate_and_zero_feedback_packaging():
    anyio.run(_test_to_trinh_doc_type_no_duplicate_and_zero_feedback_packaging)


async def _test_to_trinh_doc_type_no_duplicate_and_zero_feedback_packaging():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        h_ha = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'chudinhha', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_an = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'nguyenvanan', 'password': 'Vptu@2026'})).json()['access_token']}"}

        t_res = await client.post("/api/v1/tasks", json={"title": "Tờ trình đề xuất chủ trương", "document_type": "TO_TRINH", "leader_id": "user-an", "outline_content": "<p>Đề cương Tờ trình</p>"}, headers=h_ha)
        assert t_res.status_code == 200
        task_data = t_res.json()
        task_id = task_data["id"]
        assert "-TTR-" in task_data["task_code"]

        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_OUTLINE"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "APPROVE_OUTLINE"}, headers=h_an)
        await client.put(f"/api/v1/tasks/{task_id}/outline", json={"sections": [{"code": "SEC_1", "title": "Mục I", "order_index": 1, "assignee_user_id": "user-ha"}]}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "START_DRAFTING"}, headers=h_ha)

        # Không tự sinh tài liệu TO_TRINH kèm theo khi loại văn bản chính là TO_TRINH
        detail = (await client.get(f"/api/v1/tasks/{task_id}", headers=h_ha)).json()
        assert all(d["kind"] != "TO_TRINH" for d in detail["documents"])

        secs = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)).json()
        await client.put(f"/api/v1/sections/{secs[0]['id']}/content", json={"content_html": "<p>Nội dung tờ trình đầy đủ</p>", "lock_token": "auto", "base_version": 1}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "RELEASE_V1", "payload": {"reviewer_ids": ["user-tuan"], "feedback_deadline": "2099-12-31"}}, headers=h_an)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "CLOSE_FEEDBACK"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V2"}, headers=h_ha)

        pkg = (await client.get(f"/api/v1/tasks/{task_id}/package", headers=h_an)).json()
        codes = {i["code"]: i for i in pkg["items"]}
        assert "THAM_TRA_THE_THUC" not in codes
        assert "TO_TRINH" not in codes
        assert codes["BANG_GIAI_TRINH"]["ready"] is True


def test_external_user_cannot_view_unrelated_archived_task():
    anyio.run(_test_external_user_cannot_view_unrelated_archived_task)


async def _test_external_user_cannot_view_unrelated_archived_task():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        h_ha = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'chudinhha', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_an = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'nguyenvanan', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_nam = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'levannam', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_tuan = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'stc_reviewer', 'password': 'Vptu@2026'})).json()['access_token']}"}

        task_id = (await client.post("/api/v1/tasks", json={"title": "Hồ sơ lưu trữ nội bộ VPTU", "document_type": "KE_HOACH", "leader_id": "user-an", "outline_content": "<p>Đề cương nội bộ</p>"}, headers=h_ha)).json()["id"]
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_OUTLINE"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "APPROVE_OUTLINE"}, headers=h_an)
        await client.put(f"/api/v1/tasks/{task_id}/outline", json={"sections": [{"code": "SEC_1", "title": "Mục I", "order_index": 1, "assignee_user_id": "user-ha"}]}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "START_DRAFTING"}, headers=h_ha)
        secs = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)).json()
        await client.put(f"/api/v1/sections/{secs[0]['id']}/content", json={"content_html": "<p>Nội dung nội bộ đầy đủ</p>", "lock_token": "auto", "base_version": 1}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "RELEASE_V1", "payload": {"reviewer_ids": ["user-nam"], "feedback_deadline": "2099-12-31"}}, headers=h_an)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "CLOSE_FEEDBACK"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V2"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SIGN_PACKAGE"}, headers=h_an)

        # Cán bộ nội bộ (levannam) xem được bình thường; cán bộ ngoài (dominhtuan) không tham gia -> bị chặn 403
        assert (await client.get(f"/api/v1/tasks/{task_id}", headers=h_nam)).status_code == 200
        assert (await client.get(f"/api/v1/tasks/{task_id}", headers=h_tuan)).status_code == 403


def test_dashboard_kpi_filters_match_counts():
    anyio.run(_test_dashboard_kpi_filters_match_counts)


async def _test_dashboard_kpi_filters_match_counts():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        h_ha = {
            "Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'chudinhha', 'password': 'Vptu@2026'})).json()['access_token']}"
        }
        dash_res = await client.get("/api/v1/dashboard", headers=h_ha)
        assert dash_res.status_code == 200
        stats = dash_res.json()["stats"]

        for key in ("all", "in_progress", "waiting_me", "finalized"):
            res = await client.get(f"/api/v1/tasks?scope=mine&filter={key}&size=100", headers=h_ha)
            assert res.status_code == 200
            body = res.json()
            expected_key = "total" if key == "all" else key
            assert body["total"] == stats[expected_key]
            assert len(body["items"]) == min(100, stats[expected_key])
            if key == "waiting_me":
                assert all(item["needs_my_action"] is True for item in body["items"])
            elif key == "finalized":
                assert all(item["workflow_state"] == "V2_FINALIZED" for item in body["items"])
            elif key == "in_progress":
                assert all(item["workflow_state"] != "V2_FINALIZED" for item in body["items"])


def test_comment_reply_resolve_and_extend_feedback_rules():
    anyio.run(_test_comment_reply_resolve_and_extend_feedback_rules)


async def _test_comment_reply_resolve_and_extend_feedback_rules():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        h_ha = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'chudinhha', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_nam = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'levannam', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_an = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'nguyenvanan', 'password': 'Vptu@2026'})).json()['access_token']}"}
        client.cookies.clear()
        h_tuan = {"Authorization": f"Bearer {(await client.post('/api/v1/auth/login', json={'username': 'stc_reviewer', 'password': 'Vptu@2026'})).json()['access_token']}"}

        task_id = (await client.post("/api/v1/tasks", json={"title": "Kiểm tra phân quyền góp ý, phản hồi, giải trình và gia hạn", "document_type": "KE_HOACH", "leader_id": "user-an", "outline_content": "<p>Đề cương</p>"}, headers=h_ha)).json()["id"]
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_OUTLINE"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "APPROVE_OUTLINE"}, headers=h_an)
        await client.put(
            f"/api/v1/tasks/{task_id}/outline",
            json={
                "sections": [
                    {"code": "SEC_1", "title": "Mục I", "order_index": 1, "assignee_user_id": "user-ha"},
                    {"code": "SEC_2", "title": "Mục II", "order_index": 2, "assignee_user_id": "user-nam"},
                ]
            },
            headers=h_ha,
        )
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "START_DRAFTING"}, headers=h_ha)
        secs = (await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)).json()
        sec1_id, sec2_id = secs[0]["id"], secs[1]["id"]
        await client.put(f"/api/v1/sections/{sec1_id}/content", json={"content_html": "<p>Nội dung mục I đủ dài.</p>", "lock_token": "auto", "base_version": 1}, headers=h_ha)
        await client.put(f"/api/v1/sections/{sec2_id}/content", json={"content_html": "<p>Nội dung mục II đủ dài.</p>", "lock_token": "auto", "base_version": 1}, headers=h_nam)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_V1"}, headers=h_ha)
        await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "RELEASE_V1", "payload": {"reviewer_ids": ["user-tuan"], "feedback_deadline": "2020-01-01"}}, headers=h_an)

        # Khi đã quá hạn lấy ý kiến: allowed_actions có EXTEND_FEEDBACK & SUBMIT_V2 (không có CLOSE_FEEDBACK)
        detail_expired = (await client.get(f"/api/v1/tasks/{task_id}", headers=h_ha)).json()
        assert "EXTEND_FEEDBACK" in detail_expired["allowed_actions"]
        assert "SUBMIT_V2" in detail_expired["allowed_actions"]
        assert "CLOSE_FEEDBACK" not in detail_expired["allowed_actions"]

        # Gia hạn lấy ý kiến sang tương lai -> chuyển lại chỉ còn CLOSE_FEEDBACK
        ext_res = await client.post(
            f"/api/v1/tasks/{task_id}/transitions",
            json={"action": "EXTEND_FEEDBACK", "payload": {"feedback_deadline": "2099-12-31"}, "note": "Gia hạn thêm"},
            headers=h_ha,
        )
        assert ext_res.status_code == 200
        assert "CLOSE_FEEDBACK" in ext_res.json()["allowed_actions"]
        assert "SUBMIT_V2" not in ext_res.json()["allowed_actions"]

        # PA1: Người đang có quyền sửa đề mục (can_edit=True) không được tự tạo góp ý phản biện trên chính đề mục đó -> 403
        self_cmt_ha = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec1_id, "anchor_text": "Nội dung", "content": "Tự góp ý"}, headers=h_ha)
        assert self_cmt_ha.status_code == 403
        self_cmt_nam = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec2_id, "anchor_text": "Nội dung", "content": "Tự góp ý mục II"}, headers=h_nam)
        assert self_cmt_nam.status_code == 403

        # SECTION_AUTHOR (user-nam) góp ý được trên Mục I (mục không thuộc quyền sửa của mình)
        nam_on_sec1 = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec1_id, "anchor_text": "Nội dung", "content": "Đề nghị bổ sung mục I"}, headers=h_nam)
        assert nam_on_sec1.status_code == 200
        assert nam_on_sec1.json()["can_resolve"] is False

        # REVIEWER (user-tuan) góp ý trên Mục II -> REVIEWER không được Resolve, nhưng Reply được
        tuan_on_sec2 = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec2_id, "anchor_text": "Nội dung", "content": "Đề nghị sửa mục II"}, headers=h_tuan)
        assert tuan_on_sec2.status_code == 200
        cmt2_id = tuan_on_sec2.json()["id"]
        assert tuan_on_sec2.json()["can_resolve"] is False

        tuan_resolve = await client.post(f"/api/v1/comments/{cmt2_id}/resolve", json={"resolution": "ACCEPTED"}, headers=h_tuan)
        assert tuan_resolve.status_code == 403

        # Lãnh đạo (user-an) tự góp ý -> không được tự Resolve góp ý của chính mình
        an_on_sec2 = await client.post(f"/api/v1/tasks/{task_id}/comments", json={"section_id": sec2_id, "anchor_text": "Nội dung", "content": "Lãnh đạo góp ý mục II"}, headers=h_an)
        assert an_on_sec2.status_code == 200
        an_cmt_id = an_on_sec2.json()["id"]
        assert an_on_sec2.json()["can_resolve"] is False
        assert (await client.post(f"/api/v1/comments/{an_cmt_id}/resolve", json={"resolution": "ACCEPTED"}, headers=h_an)).status_code == 403

        # Chốt lấy ý kiến sang V2_REVISING -> thành viên hồ sơ vẫn Reply trao đổi được trong luồng, không tạo được góp ý mới
        close_res = await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "CLOSE_FEEDBACK"}, headers=h_ha)
        assert close_res.status_code == 200
        v2_cmts = (await client.get(f"/api/v1/tasks/{task_id}/comments", headers=h_tuan)).json()
        v2_cmt2 = next(c for c in v2_cmts if c["id"] == cmt2_id)
        tuan_reply_v2 = await client.post(
            f"/api/v1/tasks/{task_id}/comments",
            json={"section_id": v2_cmt2["section_id"], "parent_id": cmt2_id, "anchor_text": "Nội dung", "content": "Tôi đã xem bản cập nhật mục II"},
            headers=h_tuan,
        )
        assert tuan_reply_v2.status_code == 200







