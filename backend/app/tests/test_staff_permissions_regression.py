import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


STAFF_ACCOUNTS = (
    ("admin-test", "admin-test-password-123", "admin", "198.51.100.101"),
    ("president-test", "bex-test-password-1-long", "president", "198.51.100.102"),
    ("vice1-test", "bex-test-password-2-long", "vice_president", "198.51.100.103"),
    ("vice2-test", "bex-test-password-3-long", "vice_president", "198.51.100.104"),
    ("vice3-test", "bex-test-password-4-long", "vice_president", "198.51.100.105"),
    ("secretary-test", "bex-test-password-5-long", "secretary", "198.51.100.106"),
)


@pytest.fixture(autouse=True)
def configure_permission_test_accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(
        settings, "auth_secret_key", "staff-permission-regression-secret-at-least-32"
    )
    seed_accounts([account[:3] for account in STAFF_ACCOUNTS])


def login(account: tuple[str, str, str, str]) -> TestClient:
    username, password, expected_role, address = account
    browser = TestClient(app, client=(address, 5000))
    response = browser.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert response.status_code == 200
    assert response.json()["role"] == expected_role
    assert browser.get("/api/v1/auth/me").json()["role"] == expected_role
    return browser


def test_all_staff_accounts_keep_their_role_permission_matrix() -> None:
    admin = login(STAFF_ACCOUNTS[0])
    presentation = admin.get("/api/v1/team-presentation")
    assert presentation.status_code == 200
    original_presentation = presentation.json()

    for index, account in enumerate(STAFF_ACCOUNTS):
        username, _, role, _ = account
        member = login(account)

        # Every staff member can read notifications and manage polls by design.
        assert member.get("/api/v1/notifications").status_code == 200
        poll = member.post(
            "/api/v1/polls",
            json={
                "question": f"Permission regression poll {index}",
                "status": "open",
                "options": [{"text": "Yes"}, {"text": "No"}],
            },
        )
        assert poll.status_code == 201, f"{username} must be able to create polls"
        poll_id = poll.json()["id"]
        poll_update = member.patch(
            f"/api/v1/polls/{poll_id}",
            json={"question": f"Updated by {role}"},
        )
        assert poll_update.status_code == (200 if role == "admin" else 403)
        if role != "admin":
            assert member.delete(f"/api/v1/polls/{poll_id}").status_code == 403
        assert admin.delete(f"/api/v1/polls/{poll_id}").status_code == 204

        # Only the president, secretary, and administrator can create events.
        event = member.post(
            "/api/v1/events",
            json={
                "title": f"Permission event {index}",
                "slug": f"permission-event-{index}",
                "description": "Event used by the CI permission regression test.",
                "starts_at": "2035-05-10T10:00:00",
            },
        )
        can_create_events = role in {"admin", "president", "secretary"}
        assert event.status_code == (201 if can_create_events else 403)
        if event.status_code == 201:
            assert admin.delete(f"/api/v1/events/{event.json()['id']}").status_code == 204

        # The administrator and president add FAQ entries, drafts included;
        # only the administrator changes or deletes them.
        faq = member.post(
            "/api/v1/faq",
            json={"question": f"Permission FAQ {index}?", "answer": "CI", "category": "about"},
        )
        can_add_faqs = role in {"admin", "president"}
        assert faq.status_code == (201 if can_add_faqs else 403)
        if can_add_faqs:
            url = f"/api/v1/faq/{faq.json()['id']}"
            listed = member.get("/api/v1/faq?public_only=false").json()
            assert faq.json()["id"] in [entry["id"] for entry in listed]
            if role != "admin":
                assert member.patch(url, json={"status": "published"}).status_code == 403
                assert member.delete(url).status_code == 403
            assert admin.delete(url).status_code == 204

        # Only the administrator can create site documents and news posts.
        document = member.post(
            "/api/v1/documents",
            json={
                "title": f"Permission document {index}",
                "category": "CI",
                "file_url": "https://example.test/permission-document.pdf",
                "is_public": False,
            },
        )
        assert document.status_code == (201 if role == "admin" else 403)
        if document.status_code == 201:
            assert admin.delete(
                f"/api/v1/documents/{document.json()['id']}"
            ).status_code == 204

        post = member.post(
            "/api/v1/posts",
            json={
                "title": f"Permission post {index}",
                "slug": f"permission-post-{index}",
                "content": "Post used by the CI permission regression test.",
            },
        )
        assert post.status_code == (201 if role == "admin" else 403)
        if post.status_code == 201:
            assert admin.delete(f"/api/v1/posts/{post.json()['id']}").status_code == 204

        # Only the administrator and president can edit the team presentation.
        update_presentation = member.put(
            "/api/v1/team-presentation",
            json={
                "title": original_presentation["title"],
                "description": original_presentation["description"],
            },
        )
        can_edit_presentation = role in {"admin", "president"}
        assert update_presentation.status_code == (
            200 if can_edit_presentation else 403
        )

        # Every BEx member may edit their own profile, but not another member's bio.
        if role != "admin":
            current_member_id = member.get("/api/v1/auth/me").json()["member_id"]
            assert current_member_id is not None
            own_profile = admin.get(
                f"/api/v1/team-members/{current_member_id}"
            ).json()
            own_profile_update = member.patch(
                f"/api/v1/team-members/{current_member_id}",
                json={"bio": f"Profil CI pentru {role}"},
            )
            assert own_profile_update.status_code == 200
            if role in {"vice_president", "secretary"}:
                president_member = next(
                    item
                    for item in admin.get(
                        "/api/v1/team-members?active_only=true"
                    ).json()
                    if item["name"] == "Munteanu Iustinian"
                )
                assert member.patch(
                    f"/api/v1/team-members/{president_member['id']}",
                    json={"bio": "Modificare nepermisă din CI"},
                ).status_code == 403
            assert admin.patch(
                f"/api/v1/team-members/{current_member_id}",
                json={"bio": own_profile["bio"]},
            ).status_code == 200

    # Keep the fixture database unchanged even if the implementation evolves.
    assert admin.put(
        "/api/v1/team-presentation",
        json={
            "title": original_presentation["title"],
            "description": original_presentation["description"],
        },
    ).status_code == 200
