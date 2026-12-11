import base64
import json
import anyio
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient
from pycrdt import Doc, Text

from backend.app.core.config import settings
from backend.app.core.security import _b64_decode
from backend.app.main import app


def _decode_payload(token: str) -> dict:
    parts = token.split(".")
    assert len(parts) == 3
    return json.loads(_b64_decode(parts[1]).decode("utf-8"))


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.b64decode(text.encode("ascii"))


async def _login(client: AsyncClient, username: str, password: str = "Vptu@2026") -> dict:
    client.cookies.clear()
    res = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password, "force_login": True},
    )
    assert res.status_code == 200, res.text
    return res.json()


async def _create_drafting_task_with_two_sections(client: AsyncClient) -> tuple[dict, dict, str, str, str]:
    ha = await _login(client, "chudinhha")
    nam = await _login(client, "levannam")
    an = await _login(client, "nguyenvanan")

    h_ha = {"Authorization": f"Bearer {ha['access_token']}"}
    h_an = {"Authorization": f"Bearer {an['access_token']}"}

    t_res = await client.post(
        "/api/v1/tasks",
        json={
            "title": "Hồ sơ kiểm thử Collab Token & Yjs CRDT",
            "document_type": "KE_HOACH",
            "orientation_text": "Kiểm thử tách token cộng tác và đồng bộ CRDT",
            "leader_id": "user-an",
        },
        headers=h_ha,
    )
    assert t_res.status_code == 200, t_res.text
    task_id = t_res.json()["id"]

    # Thêm Lê Văn Nam làm SECTION_AUTHOR
    add_m = await client.post(
        f"/api/v1/tasks/{task_id}/members",
        json={"user_id": "user-nam", "task_role": "SECTION_AUTHOR"},
        headers=h_ha,
    )
    assert add_m.status_code == 200, add_m.text

    # Tạo 2 đề mục và phân quyền EDIT cho cả Hà và Nam ở đề mục 1
    out_res = await client.put(
        f"/api/v1/tasks/{task_id}/outline",
        json={
            "orientation_text": "Định hướng kiểm thử CRDT",
            "sections": [
                {"code": "SEC_1", "title": "I. Mục cộng tác CRDT", "description": "", "assignee_user_id": "user-ha"},
                {"code": "SEC_2", "title": "II. Mục tách phạm vi token", "description": "", "assignee_user_id": "user-ha"},
            ],
        },
        headers=h_ha,
    )
    assert out_res.status_code == 200, out_res.text

    # Đưa hồ sơ sang giai đoạn V1_DRAFTING
    assert (await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "SUBMIT_OUTLINE"}, headers=h_ha)).status_code == 200
    assert (await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "APPROVE_OUTLINE"}, headers=h_an)).status_code == 200
    assert (await client.post(f"/api/v1/tasks/{task_id}/transitions", json={"action": "START_DRAFTING"}, headers=h_ha)).status_code == 200

    secs_res = await client.get(f"/api/v1/tasks/{task_id}/sections?kind=DU_THAO&version=V1", headers=h_ha)
    assert secs_res.status_code == 200, secs_res.text
    secs = secs_res.json()
    assert len(secs) >= 2
    sec1_id = secs[0]["id"]
    sec2_id = secs[1]["id"]

    # Cấp quyền EDIT cho Lê Văn Nam trên sec1 để 2 cán bộ cùng cộng tác trên 1 đề mục
    perm_res = await client.put(
        f"/api/v1/tasks/{task_id}/section-permissions",
        json=[{"section_id": sec1_id, "user_id": "user-nam", "permission": "EDIT"}],
        headers=h_ha,
    )
    assert perm_res.status_code == 200, perm_res.text

    return ha, nam, task_id, sec1_id, sec2_id


def test_access_vs_collab_token_isolation_and_if_match():
    anyio.run(_test_access_vs_collab_token_isolation_and_if_match)


async def _test_access_vs_collab_token_isolation_and_if_match():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        ha, _nam, task_id, sec1_id, sec2_id = await _create_drafting_task_with_two_sections(client)
        h_ha = {"Authorization": f"Bearer {ha['access_token']}"}

        # 1. Access Token chỉ mang Auth/RBAC, tuyệt đối không chứa draft_ver hay section_id
        access_claims = _decode_payload(ha["access_token"])
        assert access_claims["typ"] == "access"
        assert access_claims["aud"] == settings.JWT_AUDIENCE
        assert "authz_ver" in access_claims
        assert "draft_ver" not in access_claims
        assert "section_id" not in access_claims

        # 2. Cấp Document Collaboration Token riêng cho sec1
        ct_res = await client.post(f"/api/v1/sections/{sec1_id}/collab-token", headers=h_ha)
        assert ct_res.status_code == 200, ct_res.text
        ct_body = ct_res.json()
        collab_token = ct_body["collab_token"]
        assert ct_res.headers.get("etag") == f'"{ct_body["draft_ver"]}"'

        collab_claims = _decode_payload(collab_token)
        assert collab_claims["typ"] == "collab"
        assert collab_claims["aud"] == settings.COLLAB_JWT_AUDIENCE
        assert collab_claims["section_id"] == sec1_id
        assert collab_claims["task_id"] == task_id
        assert collab_claims["can_edit"] is True
        assert collab_claims["draft_ver"] == ct_body["draft_ver"]

        # 3. Cách ly token: dùng collab_token gọi API thường bị chặn 401
        bad_me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {collab_token}"})
        assert bad_me.status_code == 401

        # 4. Cách ly phạm vi đề mục: dùng collab_token của sec1 gọi yjs-state cho sec2 bị chặn 403
        cross_sec = await client.get(
            f"/api/v1/sections/{sec2_id}/yjs-state",
            headers={"X-Collab-Token": collab_token},
        )
        assert cross_sec.status_code == 403

        # 5. Header If-Match ưu tiên kiểm soát draft_ver khi gọi PUT /content
        lk = await client.post(f"/api/v1/sections/{sec1_id}/lock", headers=h_ha)
        lock_token = lk.json()["lock_token"]
        mismatch_put = await client.put(
            f"/api/v1/sections/{sec1_id}/content",
            json={
                "content_html": "<p>Thử lệch If-Match</p>",
                "lock_token": lock_token,
                "base_version": ct_body["draft_ver"],
            },
            headers={
                **h_ha,
                "X-Collab-Token": collab_token,
                "If-Match": 'W/"999"',
            },
        )
        assert mismatch_put.status_code == 409

        ok_put = await client.put(
            f"/api/v1/sections/{sec1_id}/content",
            json={
                "content_html": "<p>Nội dung chuẩn qua If-Match</p>",
                "lock_token": lock_token,
                "base_version": 999,  # If-Match đúng sẽ ghi đè ưu tiên
            },
            headers={
                **h_ha,
                "X-Collab-Token": collab_token,
                "If-Match": f'"{ct_body["draft_ver"]}"',
            },
        )
        assert ok_put.status_code == 200, ok_put.text
        assert ok_put.headers.get("etag") == f'"{ct_body["draft_ver"] + 1}"'

        # 6. Khi user logout-all (bump authz_ver), collab_token đang giữ lập tức bị 401 AUTHZ_VERSION_STALE
        await client.post("/api/v1/auth/logout-all", headers=h_ha)
        stale_collab = await client.get(
            f"/api/v1/sections/{sec1_id}/yjs-state",
            headers={"X-Collab-Token": collab_token},
        )
        assert stale_collab.status_code == 401
        assert stale_collab.json()["detail"]["code"] == "AUTHZ_VERSION_STALE"


def test_yjs_crdt_merges_two_clients_with_different_draft_versions():
    anyio.run(_test_yjs_crdt_merges_two_clients_with_different_draft_versions)


async def _test_yjs_crdt_merges_two_clients_with_different_draft_versions():
    """
    Kịch bản trọng tâm:
    - Khởi tạo nội dung gốc chung trên Yjs CRDT ở mốc draft_ver = v1.
    - Client A (Hà) cập nhật trước ở mốc v1 -> server tăng lên v2.
    - Client B (Nam) vẫn giữ mốc cũ draft_ver = v1 (chưa biết v2 của A), sửa đồng thời
      và gửi request với If-Match: "v1" + X-Collab-Token riêng.
    - Server hợp nhất bằng CRDT (pycrdt/YATA) -> không 409, giữ trọn sửa đổi của cả A và B,
      trả về server_diff_b64 theo state_vector để cả 2 client hội tụ về đúng 1 văn bản.
    """
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        ha, nam, _task_id, sec1_id, _sec2_id = await _create_drafting_task_with_two_sections(client)
        h_ha = {"Authorization": f"Bearer {ha['access_token']}"}
        h_nam = {"Authorization": f"Bearer {nam['access_token']}"}

        # Cấp Collab Token riêng cho từng cán bộ trên cùng đề mục sec1
        ct_ha = (await client.post(f"/api/v1/sections/{sec1_id}/collab-token", headers=h_ha)).json()
        ct_nam = (await client.post(f"/api/v1/sections/{sec1_id}/collab-token", headers=h_nam)).json()

        # Bước 1: Seed văn bản gốc chung lên Yjs CRDT
        doc_seed = Doc()
        seed_text = doc_seed.get("content", type=Text)
        seed_text += "Dieu 1: Muc tieu chung."
        seed_res = await client.post(
            f"/api/v1/sections/{sec1_id}/yjs-sync",
            json={
                "draft_ver": ct_ha["draft_ver"],
                "update_b64": _b64(doc_seed.get_update()),
                "state_vector_b64": _b64(doc_seed.get_state()),
                "content_html": "<p>Dieu 1: Muc tieu chung.</p>",
            },
            headers={
                "X-Collab-Token": ct_ha["collab_token"],
                "If-Match": f'"{ct_ha["draft_ver"]}"',
            },
        )
        assert seed_res.status_code == 200, seed_res.text
        v_base = seed_res.json()["draft_ver"]

        # Cả Client A (Hà) và Client B (Nam) đều nạp trạng thái gốc v_base
        state_a = (await client.get(f"/api/v1/sections/{sec1_id}/yjs-state", headers={"X-Collab-Token": ct_ha["collab_token"]})).json()
        state_b = (await client.get(f"/api/v1/sections/{sec1_id}/yjs-state", headers={"X-Collab-Token": ct_nam["collab_token"]})).json()
        assert state_a["draft_ver"] == v_base
        assert state_b["draft_ver"] == v_base

        doc_a = Doc()
        doc_a.apply_update(_unb64(state_a["yjs_update_b64"]))
        text_a = doc_a.get("content", type=Text)

        doc_b = Doc()
        doc_b.apply_update(_unb64(state_b["yjs_update_b64"]))
        text_b = doc_b.get("content", type=Text)

        # Bước 2: Client A sửa ở đầu câu và gửi lên với draft_ver = v_base
        sv_a_before = doc_a.get_state()
        text_a.insert(0, "[Ha-sua] ")
        upd_a = doc_a.get_update(sv_a_before)

        sync_a = await client.post(
            f"/api/v1/sections/{sec1_id}/yjs-sync",
            json={
                "draft_ver": v_base,
                "update_b64": _b64(upd_a),
                "state_vector_b64": _b64(doc_a.get_state()),
            },
            headers={
                "X-Collab-Token": ct_ha["collab_token"],
                "If-Match": f'"{v_base}"',
            },
        )
        assert sync_a.status_code == 200, sync_a.text
        body_a = sync_a.json()
        assert body_a["merged_from_stale_ver"] is False
        v_after_a = body_a["draft_ver"]
        assert v_after_a == v_base + 1

        # Bước 3: Client B vẫn ở draft_ver cũ (v_base != v_after_a), sửa cuối câu và gửi lên
        sv_b_before = doc_b.get_state()
        text_b += " [Nam-bo-sung]"
        upd_b = doc_b.get_update(sv_b_before)

        sync_b = await client.post(
            f"/api/v1/sections/{sec1_id}/yjs-sync",
            json={
                "draft_ver": v_base,  # Cố tình gửi draft_ver cũ hơn server (v_base vs v_after_a)
                "update_b64": _b64(upd_b),
                "state_vector_b64": _b64(doc_b.get_state()),
            },
            headers={
                "X-Collab-Token": ct_nam["collab_token"],
                "If-Match": f'"{v_base}"',
            },
        )
        assert sync_b.status_code == 200, sync_b.text
        body_b = sync_b.json()
        assert body_b["merged_from_stale_ver"] is True
        assert body_b["draft_ver"] == v_after_a + 1
        assert sync_b.headers.get("etag") == f'"{body_b["draft_ver"]}"'

        # Client B áp dụng phần diff trả về từ server -> lập tức nhận cả sửa đổi của A
        doc_b.apply_update(_unb64(body_b["server_diff_b64"]))

        # Client A gọi sync không kèm update để kéo phần diff mới nhất từ B dựa theo state_vector của A
        pull_a = await client.post(
            f"/api/v1/sections/{sec1_id}/yjs-sync",
            json={
                "draft_ver": v_after_a,
                "state_vector_b64": _b64(doc_a.get_state()),
            },
            headers={"X-Collab-Token": ct_ha["collab_token"]},
        )
        assert pull_a.status_code == 200
        doc_a.apply_update(_unb64(pull_a.json()["server_diff_b64"]))

        # Kiểm chứng tính hội tụ CRDT (Strong Eventual Consistency): A == B == Server
        expected = "[Ha-sua] Dieu 1: Muc tieu chung. [Nam-bo-sung]"
        assert str(text_a) == expected
        assert str(text_b) == expected
        assert body_b["overlap_checked"] is True


def test_hybrid_guard_blocks_semantic_overlap_replace_and_same_point_insert():
    anyio.run(_test_hybrid_guard_blocks_semantic_overlap_replace_and_same_point_insert)


async def _test_hybrid_guard_blocks_semantic_overlap_replace_and_same_point_insert():
    """
    Kiểm chứng Hybrid Semantic Conflict Guard:
    1) Replace đè cùng giá trị nghiệp vụ: Base='Thoi han la 30 ngay.', A->'60', B (draft_ver cũ)->'90'
       => Chặn 409 SEMANTIC_CONFLICT (tuyệt đối không để CRDT nối thành '6090 ngay').
    2) Insert cùng 1 vị trí: Base='Hello world', A->'Hello beautiful world', B (draft_ver cũ)->'Hello dark world'
       => Chặn 409 SEMANTIC_CONFLICT (không tự nối 'Hello beautiful dark world').
    """
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        ha, nam, _task_id, sec1_id, sec2_id = await _create_drafting_task_with_two_sections(client)
        h_ha = {"Authorization": f"Bearer {ha['access_token']}"}
        h_nam = {"Authorization": f"Bearer {nam['access_token']}"}

        # Cấp quyền EDIT cho Nam ở cả sec2 để test kịch bản 2 độc lập
        perm2 = await client.put(
            f"/api/v1/tasks/{_task_id}/section-permissions",
            json=[
                {"section_id": sec1_id, "user_id": "user-nam", "permission": "EDIT"},
                {"section_id": sec2_id, "user_id": "user-nam", "permission": "EDIT"},
            ],
            headers=h_ha,
        )
        assert perm2.status_code == 200

        # --- Kịch bản 1: Replace cùng con số (30 -> 60 vs 90) ---
        ct_ha_1 = (await client.post(f"/api/v1/sections/{sec1_id}/collab-token", headers=h_ha)).json()
        ct_nam_1 = (await client.post(f"/api/v1/sections/{sec1_id}/collab-token", headers=h_nam)).json()

        doc_seed = Doc()
        doc_seed.get("content", type=Text).__iadd__("Thoi han la 30 ngay.")
        s1 = await client.post(
            f"/api/v1/sections/{sec1_id}/yjs-sync",
            json={
                "draft_ver": ct_ha_1["draft_ver"],
                "update_b64": _b64(doc_seed.get_update()),
                "state_vector_b64": _b64(doc_seed.get_state()),
                "content_html": "<p>Thoi han la 30 ngay.</p>",
            },
            headers={"X-Collab-Token": ct_ha_1["collab_token"]},
        )
        assert s1.status_code == 200
        v_base = s1.json()["draft_ver"]

        st = (await client.get(f"/api/v1/sections/{sec1_id}/yjs-state", headers={"X-Collab-Token": ct_ha_1["collab_token"]})).json()
        doc_a, doc_b = Doc(), Doc()
        doc_a.apply_update(_unb64(st["yjs_update_b64"]))
        doc_b.apply_update(_unb64(st["yjs_update_b64"]))
        ta = doc_a.get("content", type=Text)
        tb = doc_b.get("content", type=Text)

        # A sửa 30 -> 60
        sv_a0 = doc_a.get_state()
        del ta[12:14]
        ta.insert(12, "60")
        res_a = await client.post(
            f"/api/v1/sections/{sec1_id}/yjs-sync",
            json={"draft_ver": v_base, "update_b64": _b64(doc_a.get_update(sv_a0)), "state_vector_b64": _b64(doc_a.get_state())},
            headers={"X-Collab-Token": ct_ha_1["collab_token"], "If-Match": f'"{v_base}"'},
        )
        assert res_a.status_code == 200

        # B (từ draft_ver cũ v_base) sửa 30 -> 90
        sv_b0 = doc_b.get_state()
        del tb[12:14]
        tb.insert(12, "90")
        res_b = await client.post(
            f"/api/v1/sections/{sec1_id}/yjs-sync",
            json={"draft_ver": v_base, "update_b64": _b64(doc_b.get_update(sv_b0)), "state_vector_b64": _b64(doc_b.get_state())},
            headers={"X-Collab-Token": ct_nam_1["collab_token"], "If-Match": f'"{v_base}"'},
        )
        assert res_b.status_code == 409, res_b.text
        detail = res_b.json()["detail"]
        assert detail["code"] == "SEMANTIC_CONFLICT"
        assert detail["base_version"] == v_base
        assert detail["server_version"] == v_base + 1
        assert len(detail["overlapping_regions"]) >= 1
        region = detail["overlapping_regions"][0]
        assert "30" in region["base_excerpt"]
        assert "60" in region["server_excerpt"]
        assert "90" in region["client_excerpt"]

        # Đảm bảo state trên server vẫn sạch 'Thoi han la 60 ngay.', không bị nối thành '6090'
        after_st = (await client.get(f"/api/v1/sections/{sec1_id}/yjs-state", headers={"X-Collab-Token": ct_ha_1["collab_token"]})).json()
        srv_doc = Doc()
        srv_doc.apply_update(_unb64(after_st["yjs_update_b64"]))
        assert str(srv_doc.get("content", type=Text)) == "Thoi han la 60 ngay."

        # --- Kịch bản 2: Insert đồng thời cùng 1 vị trí (Hello [beautiful|dark] world) ---
        ct_ha_2 = (await client.post(f"/api/v1/sections/{sec2_id}/collab-token", headers=h_ha)).json()
        ct_nam_2 = (await client.post(f"/api/v1/sections/{sec2_id}/collab-token", headers=h_nam)).json()

        doc_seed2 = Doc()
        doc_seed2.get("content", type=Text).__iadd__("Hello world")
        s2 = await client.post(
            f"/api/v1/sections/{sec2_id}/yjs-sync",
            json={
                "draft_ver": ct_ha_2["draft_ver"],
                "update_b64": _b64(doc_seed2.get_update()),
                "state_vector_b64": _b64(doc_seed2.get_state()),
                "content_html": "<p>Hello world</p>",
            },
            headers={"X-Collab-Token": ct_ha_2["collab_token"]},
        )
        assert s2.status_code == 200
        v_base2 = s2.json()["draft_ver"]

        st2 = (await client.get(f"/api/v1/sections/{sec2_id}/yjs-state", headers={"X-Collab-Token": ct_ha_2["collab_token"]})).json()
        da2, db2 = Doc(), Doc()
        da2.apply_update(_unb64(st2["yjs_update_b64"]))
        db2.apply_update(_unb64(st2["yjs_update_b64"]))

        sv_a2 = da2.get_state()
        da2.get("content", type=Text).insert(6, "beautiful ")
        r_a2 = await client.post(
            f"/api/v1/sections/{sec2_id}/yjs-sync",
            json={"draft_ver": v_base2, "update_b64": _b64(da2.get_update(sv_a2)), "state_vector_b64": _b64(da2.get_state())},
            headers={"X-Collab-Token": ct_ha_2["collab_token"]},
        )
        assert r_a2.status_code == 200

        sv_b2 = db2.get_state()
        db2.get("content", type=Text).insert(6, "dark ")
        r_b2 = await client.post(
            f"/api/v1/sections/{sec2_id}/yjs-sync",
            json={"draft_ver": v_base2, "update_b64": _b64(db2.get_update(sv_b2)), "state_vector_b64": _b64(db2.get_state())},
            headers={"X-Collab-Token": ct_nam_2["collab_token"]},
        )
        assert r_b2.status_code == 409, r_b2.text
        detail2 = r_b2.json()["detail"]
        assert detail2["code"] == "SEMANTIC_CONFLICT"
        assert any("beautiful" in r["server_excerpt"] and "dark" in r["client_excerpt"] for r in detail2["overlapping_regions"])


def test_document_ws_realtime_crdt_and_cross_section_broadcast():
    """
    Kiểm chứng Phương án A (Google Docs mode):
    - Chỉ gửi Document Collab Token 1 lần duy nhất lúc handshake WebSocket /ws/documents/{doc_id}.
    - Người A gõ ở Section 1 -> Người B đang đứng ở Section 2 nhận live update của Section 1 ngay lập tức.
    - Người A và Người B cùng gõ đồng thời vào đúng 1 vị trí trên Section 1 -> CRDT hội tụ trực tiếp không báo 409.
    - Nút Lưu (create_revision=True) tạo checkpoint lịch sử SectionRevision thành công.
    """
    async def _setup():
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            ha, nam, task_id, sec1_id, sec2_id = await _create_drafting_task_with_two_sections(client)
            h_ha = {"Authorization": f"Bearer {ha['access_token']}"}
            h_nam = {"Authorization": f"Bearer {nam['access_token']}"}
            sec1_detail = (await client.get(f"/api/v1/sections/{sec1_id}", headers=h_ha)).json()
            doc_id = sec1_detail["document_id"]
            dt_ha = (await client.post(f"/api/v1/documents/{doc_id}/collab-token", headers=h_ha)).json()
            dt_nam = (await client.post(f"/api/v1/documents/{doc_id}/collab-token", headers=h_nam)).json()
            return ha["access_token"], doc_id, sec1_id, sec2_id, dt_ha["collab_token"], dt_nam["collab_token"]

    ha_access, doc_id, sec1_id, sec2_id, tok_ha, tok_nam = anyio.run(_setup)

    with TestClient(app) as tc:
        with tc.websocket_connect(f"/api/v1/ws/documents/{doc_id}?token={tok_ha}") as ws_ha:
            init_ha = ws_ha.receive_json()
            assert init_ha["type"] == "init"
            assert init_ha["doc_id"] == doc_id

            with tc.websocket_connect(f"/api/v1/ws/documents/{doc_id}?token={tok_nam}") as ws_nam:
                init_nam = ws_nam.receive_json()
                assert init_nam["type"] == "init"

                # 1. Nam báo hiện diện đang đứng ở Section 2 -> Hà nhận presence
                ws_nam.send_json({"type": "presence", "section_id": sec2_id})
                pres = ws_ha.receive_json()
                assert pres["type"] == "presence"
                assert pres["section_id"] == sec2_id

                # 2. Hà gõ nội dung gốc vào Section 1 (không gửi JWT trong frame!) -> Nam đang ở Section 2 nhận live update ngay
                doc_ha = Doc()
                t_ha = doc_ha.get("content", type=Text)
                t_ha += "Hello world"
                ws_ha.send_json(
                    {
                        "type": "sync",
                        "section_id": sec1_id,
                        "update_b64": _b64(doc_ha.get_update()),
                        "state_vector_b64": _b64(doc_ha.get_state()),
                        "content_html": "<p>Hello world</p>",
                        "create_revision": False,
                    }
                )
                ack1 = ws_ha.receive_json()
                assert ack1["type"] == "sync_ack"
                assert ack1["section_id"] == sec1_id

                live_for_nam = ws_nam.receive_json()
                assert live_for_nam["type"] == "section_update"
                assert live_for_nam["section_id"] == sec1_id
                assert live_for_nam["content_html"] == "<p>Hello world</p>"

                # Nam nạp state Section 1 vào Y.Doc cục bộ
                doc_nam = Doc()
                doc_nam.apply_update(_unb64(live_for_nam["update_b64"]))
                t_nam = doc_nam.get("content", type=Text)
                assert str(t_nam) == "Hello world"

                # 3. Hà và Nam cùng gõ đồng thời tại đúng vị trí 6 trên Section 1 (real-time Google Docs: không báo 409!)
                sv_ha0 = doc_ha.get_state()
                t_ha.insert(6, "beautiful ")
                upd_ha = doc_ha.get_update(sv_ha0)

                sv_nam0 = doc_nam.get_state()
                t_nam.insert(6, "dark ")
                upd_nam = doc_nam.get_update(sv_nam0)

                ws_ha.send_json(
                    {
                        "type": "sync",
                        "section_id": sec1_id,
                        "draft_ver": ack1["draft_ver"],
                        "update_b64": _b64(upd_ha),
                        "state_vector_b64": _b64(doc_ha.get_state()),
                    }
                )
                ack_ha2 = ws_ha.receive_json()
                assert ack_ha2["type"] == "sync_ack"
                bc_to_nam = ws_nam.receive_json()
                assert bc_to_nam["type"] == "section_update"

                # Nam gửi delta song song từ mốc draft_ver cũ (ack1["draft_ver"]) -> real-time mode hội tụ trực tiếp, không 409
                ws_nam.send_json(
                    {
                        "type": "sync",
                        "section_id": sec1_id,
                        "draft_ver": ack1["draft_ver"],
                        "update_b64": _b64(upd_nam),
                        "state_vector_b64": _b64(doc_nam.get_state()),
                    }
                )
                ack_nam2 = ws_nam.receive_json()
                assert ack_nam2["type"] == "sync_ack"
                bc_to_ha = ws_ha.receive_json()
                assert bc_to_ha["type"] == "section_update"

                # Cả 2 áp dụng delta của nhau -> hội tụ cùng 1 chuỗi giữ cả 2 từ
                doc_ha.apply_update(_unb64(bc_to_ha["update_b64"]))
                doc_nam.apply_update(_unb64(bc_to_nam["update_b64"]))
                assert str(t_ha) == str(t_nam)
                assert "beautiful" in str(t_ha) and "dark" in str(t_ha)

                # 4. Nút Lưu chốt mốc lịch sử (create_revision=True)
                ws_ha.send_json(
                    {
                        "type": "sync",
                        "section_id": sec1_id,
                        "content_html": f"<p>{str(t_ha)}</p>",
                        "create_revision": True,
                    }
                )
                cp = ws_ha.receive_json()
                assert cp["type"] == "checkpoint_saved"

        revs = tc.get(
            f"/api/v1/sections/{sec1_id}/revisions",
            headers={"Authorization": f"Bearer {ha_access}"},
        )
        assert revs.status_code == 200
        assert len(revs.json()) >= 1


def test_ws_seq_id_ack_and_idle_heartbeat_timeout():
    """
    Kiểm chứng 2 cơ chế độ tin cậy WebSocket Internet:
    1. Echo seq_id trong sync_ack và checkpoint_saved để client xác nhận in-flight ACK.
    2. Server Idle Reaper tự động đóng kết nối với mã 4408 khi quá thời hạn không nhận ping/frame.
    """
    import time
    from starlette.websockets import WebSocketDisconnect as StarletteWsDisconnect

    async def _setup():
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            ha, _nam, _task_id, sec1_id, _sec2_id = await _create_drafting_task_with_two_sections(client)
            h_ha = {"Authorization": f"Bearer {ha['access_token']}"}
            sec1_detail = (await client.get(f"/api/v1/sections/{sec1_id}", headers=h_ha)).json()
            doc_id = sec1_detail["document_id"]
            dt_ha = (await client.post(f"/api/v1/documents/{doc_id}/collab-token", headers=h_ha)).json()
            return doc_id, sec1_id, dt_ha["collab_token"]

    doc_id, sec1_id, tok_ha = anyio.run(_setup)

    orig_timeout = settings.WS_IDLE_TIMEOUT_SECONDS
    settings.WS_IDLE_TIMEOUT_SECONDS = 0.25
    try:
        with TestClient(app) as tc:
            with tc.websocket_connect(f"/api/v1/ws/documents/{doc_id}?token={tok_ha}") as ws_ha:
                init_msg = ws_ha.receive_json()
                assert init_msg["type"] == "init"

                doc_ha = Doc()
                t_ha = doc_ha.get("content", type=Text)
                t_ha += "Seq check"
                ws_ha.send_json(
                    {
                        "type": "sync",
                        "seq_id": 42,
                        "section_id": sec1_id,
                        "update_b64": _b64(doc_ha.get_update()),
                        "state_vector_b64": _b64(doc_ha.get_state()),
                        "content_html": "<p>Seq check</p>",
                        "create_revision": False,
                    }
                )
                ack = ws_ha.receive_json()
                assert ack["type"] == "sync_ack"
                assert ack["seq_id"] == 42

                ws_ha.send_json(
                    {
                        "type": "sync",
                        "seq_id": 43,
                        "section_id": sec1_id,
                        "content_html": "<p>Seq check</p>",
                        "create_revision": True,
                    }
                )
                cp = ws_ha.receive_json()
                assert cp["type"] == "checkpoint_saved"
                assert cp["seq_id"] == 43

                # Giữ im lặng quá WS_IDLE_TIMEOUT_SECONDS (0.25s) -> server đóng mã 4408
                time.sleep(0.35)
                try:
                    ws_ha.receive_json()
                    assert False, "Kỳ vọng server đóng socket với mã 4408 khi idle timeout"
                except StarletteWsDisconnect as exc:
                    assert exc.code == 4408
    finally:
        settings.WS_IDLE_TIMEOUT_SECONDS = orig_timeout


def test_room_hub_redis_pubsub_cross_node_bridge():
    """
    Kiểm chứng cầu nối Redis Pub/Sub đa nút của SectionRoomHub:
    - Node A phát tán tới socket cục bộ của Node A và publish lên Redis channel.
    - Node A tự bỏ qua echo cùng origin_node_id.
    - Node B nhận qua subscriber và chuyển tiếp tới socket cục bộ của Node B.
    - leave() dọn sạch subscriber task không rò rỉ.
    """
    import asyncio
    from backend.app.services.yjs_collab_service import SectionRoomHub

    class _FakePubSub:
        def __init__(self, bus: dict[str, list[asyncio.Queue]]) -> None:
            self._bus = bus
            self._queues: dict[str, asyncio.Queue] = {}

        async def subscribe(self, channel: str) -> None:
            q: asyncio.Queue = asyncio.Queue()
            self._queues[channel] = q
            self._bus.setdefault(channel, []).append(q)

        async def get_message(self, ignore_subscribe_messages: bool = True, timeout: float = 1.0):
            for q in list(self._queues.values()):
                if not q.empty():
                    data = await q.get()
                    return {"type": "message", "data": data}
            await asyncio.sleep(min(timeout, 0.02))
            return None

        async def unsubscribe(self, channel: str) -> None:
            q = self._queues.pop(channel, None)
            if q and channel in self._bus and q in self._bus[channel]:
                self._bus[channel].remove(q)

        async def close(self) -> None:
            self._queues.clear()

    class _FakeRedis:
        def __init__(self, bus: dict[str, list[asyncio.Queue]]) -> None:
            self._bus = bus

        def pubsub(self) -> _FakePubSub:
            return _FakePubSub(self._bus)

        async def publish(self, channel: str, data: str) -> None:
            for q in self._bus.get(channel, []):
                await q.put(data)

    class _FakeWs:
        def __init__(self) -> None:
            self.messages: list[dict] = []

        async def send_json(self, msg: dict) -> None:
            self.messages.append(msg)

    async def _run():
        shared_bus: dict[str, list[asyncio.Queue]] = {}
        hub_a = SectionRoomHub(hub_prefix="doc")
        hub_b = SectionRoomHub(hub_prefix="doc")
        hub_a._redis = _FakeRedis(shared_bus)
        hub_b._redis = _FakeRedis(shared_bus)

        ws_a = _FakeWs()
        ws_b = _FakeWs()
        await hub_a.join("doc-99", ws_a)  # type: ignore[arg-type]
        await hub_b.join("doc-99", ws_b)  # type: ignore[arg-type]
        await asyncio.sleep(0.05)

        payload = {"type": "section_update", "section_id": "sec-1", "draft_ver": 7}
        await hub_a.broadcast("doc-99", payload)
        await asyncio.sleep(0.08)

        # Node A nhận 1 lần qua _deliver_local (đã lọc echo Redis cùng node_id)
        assert ws_a.messages == [payload]
        # Node B nhận 1 lần qua Redis Pub/Sub bridge
        assert ws_b.messages == [payload]

        await hub_a.leave("doc-99", ws_a)  # type: ignore[arg-type]
        await hub_b.leave("doc-99", ws_b)  # type: ignore[arg-type]
        assert not hub_a._sub_tasks
        assert not hub_b._sub_tasks

    anyio.run(_run)
