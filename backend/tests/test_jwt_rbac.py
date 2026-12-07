import base64
import hashlib
import hmac
import json
import time
import uuid

import anyio
import httpx

from backend.app.core.config import settings
from backend.app.core.security import create_access_token
from backend.app.main import app


def _b64_decode(data_str: str) -> bytes:
    padding = "=" * (4 - (len(data_str) % 4)) if (len(data_str) % 4) != 0 else ""
    return base64.urlsafe_b64decode(data_str + padding)


def _b64_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _decode_jwt_unverified(token: str) -> dict:
    parts = token.split(".")
    assert len(parts) == 3
    return json.loads(_b64_decode(parts[1]).decode("utf-8"))


def test_jwt_claims_and_algorithm_downgrade_rejected():
    anyio.run(_test_jwt_claims_and_algorithm_downgrade_rejected)


async def _test_jwt_claims_and_algorithm_downgrade_rejected():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post(
            "/api/v1/auth/login",
            json={"username": "chudinhha", "password": "Vptu@2026"},
        )
        assert res.status_code == 200
        body = res.json()
        token = body["access_token"]
        assert body["expires_in"] == settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        assert settings.REFRESH_COOKIE_NAME in res.cookies

        claims = _decode_jwt_unverified(token)
        assert claims["sub"] == "user-ha"
        assert claims["role"] == "STAFF"
        assert claims["typ"] == "access"
        assert claims["iss"] == settings.JWT_ISSUER
        assert claims["aud"] == settings.JWT_AUDIENCE
        assert claims["authz_ver"] >= 1
        assert "jti" in claims and "sid" in claims
        assert "task:create" in claims["scopes"]
        assert "task_ids" not in claims and "section_ids" not in claims

        # 1. Chống hạ cấp thuật toán (alg: none)
        hdr_none = _b64_encode(json.dumps({"alg": "none", "typ": "JWT"}).encode("utf-8"))
        forged_none = f"{hdr_none}.{token.split('.')[1]}."
        r_none = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {forged_none}"})
        assert r_none.status_code == 401

        # 2. Sai loại token (typ: refresh)
        bad_typ = create_access_token({"sub": "user-ha", "typ": "refresh", "authz_ver": claims["authz_ver"]})
        r_typ = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_typ}"})
        assert r_typ.status_code == 401

        # 3. Token hết hạn
        hdr = _b64_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
        expired_payload = claims.copy()
        expired_payload["exp"] = int(time.time()) - 10
        pay_b64 = _b64_encode(json.dumps(expired_payload, separators=(",", ":")).encode("utf-8"))
        sig = hmac.new(settings.JWT_SECRET.encode("utf-8"), f"{hdr}.{pay_b64}".encode("utf-8"), hashlib.sha256).digest()
        expired_tok = f"{hdr}.{pay_b64}.{_b64_encode(sig)}"
        r_exp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_tok}"})
        assert r_exp.status_code == 401
        assert r_exp.json()["detail"]["code"] == "TOKEN_EXPIRED"


def test_refresh_token_rotation_and_replay_revocation():
    anyio.run(_test_refresh_token_rotation_and_replay_revocation)


async def _test_refresh_token_rotation_and_replay_revocation():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        login_res = await client.post(
            "/api/v1/auth/login",
            json={"username": "chudinhha", "password": "Vptu@2026"},
        )
        assert login_res.status_code == 200
        r1 = login_res.cookies.get(settings.REFRESH_COOKIE_NAME)
        assert r1

        # Rotate lần 1: r1 -> r2
        ref1 = await client.post("/api/v1/auth/refresh")
        assert ref1.status_code == 200
        r2 = ref1.cookies.get(settings.REFRESH_COOKIE_NAME)
        assert r2 and r2 != r1

        # Rotate lần 2: r2 -> r3
        ref2 = await client.post("/api/v1/auth/refresh")
        assert ref2.status_code == 200
        r3 = ref2.cookies.get(settings.REFRESH_COOKIE_NAME)
        assert r3 and r3 != r2

        # Replay Attack từ client khác dùng lại token cũ r1 -> thu hồi toàn bộ family
        async with httpx.AsyncClient(
            transport=transport,
            base_url="http://test",
            cookies={settings.REFRESH_COOKIE_NAME: r1},
        ) as attacker_client:
            replay_res = await attacker_client.post("/api/v1/auth/refresh")
            assert replay_res.status_code == 401
            assert replay_res.json()["detail"]["code"] == "TOKEN_REUSE_DETECTED"

        # Token mới nhất r3 ở client hợp lệ cũng bị thu hồi theo cả family
        follow_res = await client.post("/api/v1/auth/refresh")
        assert follow_res.status_code == 401
        assert follow_res.json()["detail"]["code"] == "TOKEN_REUSE_DETECTED"


def test_logout_revokes_jti_and_logout_all():
    anyio.run(_test_logout_revokes_jti_and_logout_all)


async def _test_logout_revokes_jti_and_logout_all():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c1, \
               httpx.AsyncClient(transport=transport, base_url="http://test") as c2:
        l1 = await c1.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})
        assert l1.status_code == 200
        t1 = l1.json()["access_token"]

        # Logout thu hồi ngay jti của t1 và refresh session
        out1 = await c1.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {t1}"})
        assert out1.status_code == 200
        me_after_logout = await c1.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t1}"})
        assert me_after_logout.status_code == 401
        assert me_after_logout.json()["detail"]["code"] == "TOKEN_REVOKED"
        assert (await c1.post("/api/v1/auth/refresh")).status_code == 401

        # Chính sách A: Phiên 1 đang hoạt động -> Phiên 2 bị chặn 409 cảnh báo, chỉ vào được khi force_login=True
        s1 = await c1.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})
        assert s1.status_code == 200
        tok1 = s1.json()["access_token"]

        s2_blocked = await c2.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})
        assert s2_blocked.status_code == 409
        assert s2_blocked.json()["detail"]["code"] == "SESSION_ALREADY_ACTIVE"

        # Xác nhận đăng nhập thay thế (force_login=True) sẽ vô hiệu hóa ngay phiên 1
        s2 = await c2.post(
            "/api/v1/auth/login",
            json={"username": "levannam", "password": "Vptu@2026", "force_login": True},
        )
        assert s2.status_code == 200
        tok2 = s2.json()["access_token"]

        r_s1_me = await c1.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok1}"})
        assert r_s1_me.status_code == 401
        assert r_s1_me.json()["detail"]["code"] == "AUTHZ_VERSION_STALE"
        assert (await c1.post("/api/v1/auth/refresh")).status_code == 401

        all_res = await c2.post("/api/v1/auth/logout-all", headers={"Authorization": f"Bearer {tok2}"})
        assert all_res.status_code == 200
        assert (await c2.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok2}"})).status_code == 401
        assert (await c2.post("/api/v1/auth/refresh")).status_code == 401


def test_concurrent_login_race_condition_zero_delay():
    anyio.run(_test_concurrent_login_race_condition_zero_delay)


async def _test_concurrent_login_race_condition_zero_delay():
    """2 máy bắn POST /login cho cùng 1 tài khoản tại đúng 0ms: chỉ đúng 1 máy thành công (200), máy kia bị chặn (409)."""
    import asyncio
    from sqlalchemy import select
    from backend.app.core.database import AsyncSessionLocal
    from backend.app.models.entities import User, UserSession

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c1, \
               httpx.AsyncClient(transport=transport, base_url="http://test") as c2:
        r1, r2 = await asyncio.gather(
            c1.post("/api/v1/auth/login", json={"username": "phamthulan", "password": "Vptu@2026"}),
            c2.post("/api/v1/auth/login", json={"username": "phamthulan", "password": "Vptu@2026"}),
        )

    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses == [200, 409], f"Expected [200, 409] for concurrent login, got {statuses}"
    blocked = r1 if r1.status_code == 409 else r2
    assert blocked.json()["detail"]["code"] == "SESSION_ALREADY_ACTIVE"

    async with AsyncSessionLocal() as session:
        user = (await session.execute(select(User).where(User.username == "phamthulan"))).scalar_one()
        active_rows = (
            await session.execute(
                select(UserSession).where(
                    UserSession.user_id == user.id,
                    UserSession.is_revoked == False,
                )
            )
        ).scalars().all()
        assert len(active_rows) == 1


def test_admin_role_change_and_deactivation_invalidates_jwt():
    anyio.run(_test_admin_role_change_and_deactivation_invalidates_jwt)


async def _test_admin_role_change_and_deactivation_invalidates_jwt():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as admin_client, \
               httpx.AsyncClient(transport=transport, base_url="http://test") as user_client:
        admin_login = await admin_client.post(
            "/api/v1/auth/login",
            json={"username": "hoangquocbao", "password": "Vptu@2026"},
        )
        assert admin_login.status_code == 200
        h_admin = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

        # Non-admin bị chặn bởi require_scopes("admin:manage")
        staff_login = await user_client.post(
            "/api/v1/auth/login",
            json={"username": "chudinhha", "password": "Vptu@2026"},
        )
        r_forbid = await user_client.get(
            "/api/v1/admin/users",
            headers={"Authorization": f"Bearer {staff_login.json()['access_token']}"},
        )
        assert r_forbid.status_code == 403

        # Tạo tài khoản test tạm thời (sử dụng Argon2id)
        uname = f"test_rbac_{uuid.uuid4().hex[:6]}"
        create_u = await admin_client.post(
            "/api/v1/admin/users",
            json={
                "username": uname,
                "password": "TempPass@2026",
                "full_name": "Cán bộ Kiểm thử JWT",
                "position_title": "Chuyên viên",
                "system_role": "STAFF",
                "department_id": "dept-th",
                "is_active": True,
            },
            headers=h_admin,
        )
        assert create_u.status_code == 200
        temp_uid = create_u.json()["id"]

        # Đăng nhập tài khoản tạm
        u_login = await user_client.post(
            "/api/v1/auth/login",
            json={"username": uname, "password": "TempPass@2026"},
        )
        assert u_login.status_code == 200
        old_tok = u_login.json()["access_token"]
        assert "task:create" in u_login.json()["scopes"]

        # Admin đổi system_role từ STAFF -> LEADER
        patch_role = await admin_client.patch(
            f"/api/v1/admin/users/{temp_uid}",
            json={"system_role": "LEADER"},
            headers=h_admin,
        )
        assert patch_role.status_code == 200
        assert patch_role.json()["authz_version"] == 2

        # Access Token cũ lập tức bị từ chối với AUTHZ_VERSION_STALE
        stale_res = await user_client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {old_tok}"},
        )
        assert stale_res.status_code == 401
        assert stale_res.json()["detail"]["code"] == "AUTHZ_VERSION_STALE"

        # Refresh trả token mới mang role & scopes LEADER mới nhất
        ref_res = await user_client.post("/api/v1/auth/refresh")
        assert ref_res.status_code == 200
        new_tok = ref_res.json()["access_token"]
        assert ref_res.json()["user"]["system_role"] == "LEADER"
        assert "draft:edit" not in ref_res.json()["scopes"]
        assert "task:approve" in ref_res.json()["scopes"]

        # Admin khóa tài khoản -> mọi token & refresh bị từ chối ngay
        deact = await admin_client.patch(
            f"/api/v1/admin/users/{temp_uid}",
            json={"is_active": False},
            headers=h_admin,
        )
        assert deact.status_code == 200
        assert (await user_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {new_tok}"})).status_code == 401
        assert (await user_client.post("/api/v1/auth/refresh")).status_code == 401

        # Kiểm tra AuditLog có ghi nhận tạo & cập nhật phân quyền user
        logs_res = await admin_client.get(f"/api/v1/admin/audit-logs?size=20", headers=h_admin)
        assert logs_res.status_code == 200
        actions = {item["action"] for item in logs_res.json()["items"]}
        assert "ADMIN_CREATE_USER" in actions
        assert "ADMIN_UPDATE_USER" in actions


def test_external_staff_scope_and_idor_fixes():
    anyio.run(_test_external_staff_scope_and_idor_fixes)


async def _test_external_staff_scope_and_idor_fixes():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Endpoint /api/v1/archive & /archive bắt buộc có JWT hợp lệ
        assert (await client.get("/api/v1/archive")).status_code == 401
        assert (await client.get("/archive")).status_code == 401

        # 2. Đơn vị ngoài (stc_reviewer) không có scope task:create
        tuan_res = await client.post("/api/v1/auth/login", json={"username": "stc_reviewer", "password": "Vptu@2026"})
        h_tuan = {"Authorization": f"Bearer {tuan_res.json()['access_token']}"}
        assert "task:create" not in tuan_res.json()["scopes"]
        r_create = await client.post(
            "/api/v1/tasks",
            json={"title": "Hồ sơ trái phép", "document_type": "KE_HOACH"},
            headers=h_tuan,
        )
        assert r_create.status_code == 403

        # 3. REVIEWER không được thêm tài liệu liên quan vào hồ sơ
        r_ref = await client.post(
            "/api/v1/tasks/task-2026-kh-088/references",
            json={"title": "Tài liệu chèn lén"},
            headers=h_tuan,
        )
        assert r_ref.status_code == 403

        # 4. Người ngoài hồ sơ (phamthulan) bị chặn IDOR trên timeline, section detail, revisions, lock
        lan_res = await client.post("/api/v1/auth/login", json={"username": "phamthulan", "password": "Vptu@2026"})
        h_lan = {"Authorization": f"Bearer {lan_res.json()['access_token']}"}
        assert (await client.get("/api/v1/tasks/task-2026-kh-088/timeline", headers=h_lan)).status_code == 403
        assert (await client.get("/api/v1/sections/sec-088-01", headers=h_lan)).status_code == 403
        assert (await client.get("/api/v1/sections/sec-088-01/revisions", headers=h_lan)).status_code == 403
        assert (await client.post("/api/v1/sections/sec-088-01/lock", headers=h_lan)).status_code == 403

        # 5. Thành viên chỉ có quyền VIEW trên sec-088-01 (levannam) không được khóa sec-088-01
        nam_res = await client.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})
        h_nam = {"Authorization": f"Bearer {nam_res.json()['access_token']}"}
        assert (await client.post("/api/v1/sections/sec-088-01/lock", headers=h_nam)).status_code == 403

        # 6. Chống giải phóng khóa mềm của đồng nghiệp khác
        ha_res = await client.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})
        h_ha = {"Authorization": f"Bearer {ha_res.json()['access_token']}"}
        lk = await client.post("/api/v1/sections/sec-088-03/lock", headers=h_ha)
        assert lk.status_code == 200
        lk_token = lk.json()["lock_token"]
        bad_release = await client.delete(f"/api/v1/sections/sec-088-03/lock?lock_token={lk_token}", headers=h_nam)
        assert bad_release.status_code == 403
        ok_release = await client.delete(f"/api/v1/sections/sec-088-03/lock?lock_token={lk_token}", headers=h_ha)
        assert ok_release.status_code == 204


def test_task_member_and_section_permission_revocation_and_audit():
    anyio.run(_test_task_member_and_section_permission_revocation_and_audit)


async def _test_task_member_and_section_permission_revocation_and_audit():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        ha_login = await client.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})
        nam_login = await client.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})
        h_ha = {"Authorization": f"Bearer {ha_login.json()['access_token']}"}
        h_nam = {"Authorization": f"Bearer {nam_login.json()['access_token']}"}

        # Chu Đình Hà tạo hồ sơ mới
        t_res = await client.post(
            "/api/v1/tasks",
            json={
                "title": "Hồ sơ kiểm thử thu hồi quyền thành viên & audit",
                "document_type": "KE_HOACH",
                "orientation_text": "Kiểm thử RBAC/ABAC động",
                "leader_id": "user-an",
            },
            headers=h_ha,
        )
        assert t_res.status_code == 200
        task_id = t_res.json()["id"]

        # Thêm Lê Văn Nam (SECTION_AUTHOR) và Phạm Thu Lan (REVIEWER)
        await client.post(
            f"/api/v1/tasks/{task_id}/members",
            json={"user_id": "user-nam", "task_role": "SECTION_AUTHOR"},
            headers=h_ha,
        )
        add_lan = await client.post(
            f"/api/v1/tasks/{task_id}/members",
            json={"user_id": "user-lan", "task_role": "REVIEWER"},
            headers=h_ha,
        )
        assert add_lan.status_code == 200
        assert len(add_lan.json()) >= 2

        # Lê Văn Nam đang xem được hồ sơ
        assert (await client.get(f"/api/v1/tasks/{task_id}", headers=h_nam)).status_code == 200

        # Cập nhật đề cương & phân quyền đề mục để kiểm tra audit
        out_res = await client.put(
            f"/api/v1/tasks/{task_id}/outline",
            json={
                "orientation_text": "Kiểm thử",
                "sections": [
                    {"code": "SEC_I", "title": "I. Mục 1", "description": "", "assignee_user_id": "user-ha"}
                ],
            },
            headers=h_ha,
        )
        sec_id = out_res.json()["sections"][0]["id"]
        perm_res = await client.put(
            f"/api/v1/tasks/{task_id}/section-permissions",
            json=[{"section_id": sec_id, "user_id": "user-nam", "permission": "EDIT"}],
            headers=h_ha,
        )
        assert perm_res.status_code == 200

        # Thu hồi tư cách thành viên của Lê Văn Nam
        rem_res = await client.delete(f"/api/v1/tasks/{task_id}/members/user-nam", headers=h_ha)
        assert rem_res.status_code == 200
        remaining_ids = [m["user"]["id"] for m in rem_res.json()]
        assert "user-nam" not in remaining_ids
        assert "user-lan" in remaining_ids

        # Với cùng Access Token cũ, Lê Văn Nam lập tức bị chặn 403 trên hồ sơ này (Policy Layer luôn đánh giá trực tiếp)
        assert (await client.get(f"/api/v1/tasks/{task_id}", headers=h_nam)).status_code == 403

        # Kiểm tra Timeline ghi nhận đầy đủ audit cấp/thu hồi quyền
        tl = await client.get(f"/api/v1/tasks/{task_id}/timeline", headers=h_ha)
        assert tl.status_code == 200
        tl_actions = {item["action"] for item in tl.json()}
        assert "ADD_TASK_MEMBER" in tl_actions
        assert "REMOVE_TASK_MEMBER" in tl_actions
        assert "UPDATE_SECTION_PERMISSIONS" in tl_actions


def test_single_account_per_device_blocks_second_user_on_same_device():
    anyio.run(_test_single_account_per_device_blocks_second_user_on_same_device)


async def _test_single_account_per_device_blocks_second_user_on_same_device():
    from backend.app.core.database import sync_session_policy_index

    prev = settings.SINGLE_ACCOUNT_PER_DEVICE
    settings.SINGLE_ACCOUNT_PER_DEVICE = True
    await sync_session_policy_index()
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client1:
            r_ha = await client1.post(
                "/api/v1/auth/login",
                json={"username": "chudinhha", "password": "Vptu@2026"},
            )
            assert r_ha.status_code == 200
            assert r_ha.json().get("refresh_token") is None

            # Trên cùng thiết bị/client đang có cookie của chudinhha -> chặn đăng nhập tài khoản khác
            r_nam_blocked = await client1.post(
                "/api/v1/auth/login",
                json={"username": "levannam", "password": "Vptu@2026"},
            )
            assert r_nam_blocked.status_code == 409
            assert r_nam_blocked.json()["detail"]["code"] == "DEVICE_ALREADY_LOGGED_IN"

            # Sau khi chudinhha đăng xuất -> levannam đăng nhập được bình thường
            r_out = await client1.post(
                "/api/v1/auth/logout",
                headers={"Authorization": f"Bearer {r_ha.json()['access_token']}"},
            )
            assert r_out.status_code == 200

            r_nam_ok = await client1.post(
                "/api/v1/auth/login",
                json={"username": "levannam", "password": "Vptu@2026"},
            )
            assert r_nam_ok.status_code == 200
            assert r_nam_ok.json().get("refresh_token") is None
    finally:
        settings.SINGLE_ACCOUNT_PER_DEVICE = prev
        await sync_session_policy_index()


def test_multi_account_per_device_when_disabled():
    anyio.run(_test_multi_account_per_device_when_disabled)


async def _test_multi_account_per_device_when_disabled():
    from backend.app.core.database import sync_session_policy_index

    prev = settings.SINGLE_ACCOUNT_PER_DEVICE
    settings.SINGLE_ACCOUNT_PER_DEVICE = False
    await sync_session_policy_index()
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as c1, \
                   httpx.AsyncClient(transport=transport, base_url="http://test") as c2:
            pol = await c1.get("/api/v1/auth/policy")
            assert pol.status_code == 200
            assert pol.json()["single_account_per_device"] is False

            # Cùng tài khoản đăng nhập 2 lần đồng thời -> đều thành công và có refresh_token riêng
            ha1 = await c1.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})
            ha2 = await c2.post("/api/v1/auth/login", json={"username": "chudinhha", "password": "Vptu@2026"})
            assert ha1.status_code == 200 and ha2.status_code == 200
            ha1_rt = ha1.json().get("refresh_token")
            assert ha1_rt and ha2.json().get("refresh_token")

            # Tài khoản khác đăng nhập trên cùng client c1 mang cookie của ha1 -> vẫn cho phép
            nam1 = await c1.post("/api/v1/auth/login", json={"username": "levannam", "password": "Vptu@2026"})
            assert nam1.status_code == 200
            nam1_rt = nam1.json().get("refresh_token")
            assert nam1_rt

            # Refresh ha1 qua body refresh_token và logout nam1 qua body refresh_token -> không ảnh hưởng ha1
            ref_ha1 = await c1.post("/api/v1/auth/refresh", json={"refresh_token": ha1_rt})
            assert ref_ha1.status_code == 200
            ha1_new_access = ref_ha1.json()["access_token"]

            out_nam1 = await c1.post("/api/v1/auth/logout", json={"refresh_token": nam1_rt})
            assert out_nam1.status_code == 200

            me_ha1 = await c1.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {ha1_new_access}"})
            assert me_ha1.status_code == 200
            assert me_ha1.json()["username"] == "chudinhha"
    finally:
        settings.SINGLE_ACCOUNT_PER_DEVICE = prev
        await sync_session_policy_index()
