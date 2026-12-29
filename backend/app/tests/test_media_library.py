from contextlib import closing
from datetime import datetime, timedelta, timezone
from io import BytesIO
import os
import sqlite3
from urllib.parse import quote
import zipfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core import database_backup
from app.core.config import settings
from app.core.media_files import MEDIA_URL_PREFIX
from app.main import app

PASSWORD = "media-test-password-123"
ACCOUNTS = (
    ("media-admin", PASSWORD, "admin"),
    ("media-president", PASSWORD, "president"),
    ("media-vice", PASSWORD, "vice_president"),
)
PDF = b"%PDF-1.7\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n"


@pytest.fixture(autouse=True)
def media_setup(monkeypatch, tmp_path, seed_accounts):
    monkeypatch.setattr(settings, "auth_secret_key", "media-test-secret-with-at-least-32-chars")
    monkeypatch.setattr(settings, "media_dir", tmp_path / "media")
    seed_accounts(ACCOUNTS)
    yield
    database = settings.database_url.split("///", 1)[1]
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("DELETE FROM media_assets")
        connection.execute("DELETE FROM posts WHERE slug LIKE 'media-%'")
        connection.execute("DELETE FROM documents WHERE category = 'media-test'")
        connection.execute("UPDATE team_members SET photo_url = NULL")


def login(username: str = "media-admin", address: str = "198.51.100.150") -> TestClient:
    browser = TestClient(app, client=(address, 5000))
    response = browser.post(
        "/api/v1/auth/login", json={"username": username, "password": PASSWORD}
    )
    assert response.status_code == 200
    return browser


def image_bytes(size=(1200, 800), image_format="JPEG", **options) -> bytes:
    buffer = BytesIO()
    Image.new("RGB", size, (2, 3, 122)).save(buffer, image_format, **options)
    return buffer.getvalue()


def upload(browser, content=None, *, kind="image", name="fotografie.jpg", alt="Elevi la târg", **headers):
    values = {"X-File-Name": quote(name), **headers}
    if alt is not None:
        values["X-Alt-Text"] = quote(alt)
    return browser.post(
        f"/api/v1/media?kind={kind}",
        content=image_bytes() if content is None else content,
        headers=values,
    )


def stored_files() -> list[str]:
    return sorted(path.name for path in settings.media_dir.glob("*")) if settings.media_dir.exists() else []


def test_image_is_reencoded_without_location_data_and_gets_variants() -> None:
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    exif[0x0112] = 6  # turned a quarter
    exif.get_ifd(0x8825)[2] = (45.0, 39.0, 0.0)
    admin = login()

    response = upload(admin, image_bytes((2600, 1300), exif=exif))

    assert response.status_code == 201, response.text
    asset = response.json()
    assert asset["content_type"] == "image/webp"
    assert asset["url"].startswith(MEDIA_URL_PREFIX) and asset["url"].endswith(".webp")
    assert "fotografie" not in asset["url"]
    assert (asset["width"], asset["height"]) == (1024, 2048)
    assert asset["widths"] == [480, 960]
    assert asset["alt_text"] == "Elevi la târg"
    assert len(stored_files()) == 3
    for name in stored_files():
        data = (settings.media_dir / name).read_bytes()
        assert b"SecretCamera" not in data
        with Image.open(BytesIO(data)) as image:
            assert image.format == "WEBP"
            assert not dict(image.getexif())


@pytest.mark.parametrize(
    ("content", "kind", "name"),
    [
        (b"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>", "image", "a.svg"),
        (b"<html><script>alert(1)</script></html>", "image", "a.jpg"),
        (image_bytes(image_format="GIF"), "image", "a.gif"),
        (image_bytes()[:400], "image", "cut.jpg"),
        (b"<html></html>", "document", "a.pdf"),
        (b"%PDF-1.7\nno end marker", "document", "cut.pdf"),
        (PDF, "document", "a.html"),
        (PDF, "document", "a.docx"),
    ],
)
def test_wrong_or_broken_files_are_refused_and_leave_nothing(content, kind, name) -> None:
    response = upload(login(), content, kind=kind, name=name)

    assert response.status_code == 422, response.text
    assert stored_files() == []


def office_file(*names: str) -> bytes:
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name in names:
            archive.writestr(name, "x")
    return buffer.getvalue()


def test_office_documents_are_checked_and_macros_refused() -> None:
    admin = login()
    good = upload(admin, office_file("[Content_Types].xml", "word/document.xml"), kind="document", name="raport.docx")
    macros = upload(
        admin,
        office_file("word/document.xml", "word/vbaProject.bin"),
        kind="document",
        name="macro.docx",
    )

    assert good.status_code == 201, good.text
    assert good.json()["alt_text"] is None
    assert macros.status_code == 422
    served = admin.get(good.json()["url"])
    assert served.headers["content-disposition"].startswith("attachment")


def test_an_informative_image_needs_alternative_text() -> None:
    admin = login()

    assert upload(admin, alt=None).status_code == 422
    assert upload(admin, alt="   ").status_code == 422
    decorative = upload(admin, alt=None, **{"X-Decorative": "true"})
    assert decorative.status_code == 201
    assert decorative.json()["is_decorative"] is True
    asset_id = decorative.json()["id"]
    assert admin.patch(f"/api/v1/media/{asset_id}", json={"is_decorative": False}).status_code == 422
    described = admin.patch(
        f"/api/v1/media/{asset_id}", json={"is_decorative": False, "alt_text": "Sala festivă"}
    )
    assert described.json()["alt_text"] == "Sala festivă"


def test_file_names_cannot_choose_the_stored_path() -> None:
    response = upload(login(), name="../../etc/cron.d/x.jpg")

    assert response.status_code == 201
    assert response.json()["original_name"] == "x.jpg"
    assert all(name.startswith(response.json()["url"].rsplit("/", 1)[1][:32]) for name in stored_files())


def test_size_limits_apply_with_and_without_a_declared_length() -> None:
    admin = login()
    too_big = b"%PDF-1.7\n" + b"0" * (10 * 1024 * 1024) + b"%%EOF"

    assert upload(admin, too_big, kind="document", name="mare.pdf").status_code == 413

    def chunks():
        for start in range(0, len(too_big), 1024 * 1024):
            yield too_big[start : start + 1024 * 1024]

    assert upload(admin, chunks(), kind="document", name="mare.pdf").status_code == 413
    # Every other request keeps the 1 MB limit.
    assert admin.post("/api/v1/posts", content=b"0" * 1_100_000).status_code == 413
    assert stored_files() == []


def test_hourly_and_total_limits(monkeypatch) -> None:
    from app.api.v1.endpoints import media

    admin = login()
    monkeypatch.setattr(media, "UPLOADS_PER_HOUR", 1)
    assert upload(admin, PDF, kind="document", name="unu.pdf").status_code == 201
    assert upload(admin, PDF, kind="document", name="doi.pdf").status_code == 429

    monkeypatch.setattr(media, "UPLOADS_PER_HOUR", 40)
    monkeypatch.setattr(settings, "media_max_total_mb", 1)
    big = b"%PDF-1.7\n" + b"0" * (1024 * 1024) + b"\n%%EOF"
    assert upload(admin, big, kind="document", name="mare.pdf").status_code == 507
    assert len(stored_files()) == 1


def test_a_storage_error_is_reported_and_records_nothing(monkeypatch) -> None:
    from app.api.v1.endpoints import media

    def fail(_files) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(media, "write_files", fail)
    admin = login()

    assert upload(admin).status_code == 503
    assert admin.get("/api/v1/media").json() == []


def test_only_permitted_roles_upload_change_and_delete() -> None:
    admin = login()
    president = login("media-president", "198.51.100.151")
    vice = login("media-vice", "198.51.100.152")
    anonymous = TestClient(app, client=("198.51.100.153", 5000))
    admin_image = upload(admin).json()
    admin_document = upload(admin, PDF, kind="document", name="a.pdf").json()

    assert upload(anonymous).status_code == 401
    assert anonymous.get("/api/v1/media").status_code == 401
    assert upload(vice).status_code == 403
    assert vice.get("/api/v1/media").status_code == 403
    assert upload(president, PDF, kind="document", name="b.pdf").status_code == 403
    assert upload(admin, **{"Origin": "https://evil.example"}).status_code == 403

    own = upload(president)
    assert own.status_code == 201
    listed = {item["id"]: item for item in president.get("/api/v1/media").json()}
    assert admin_document["id"] not in listed
    assert listed[admin_image["id"]]["can_manage"] is False
    assert listed[own.json()["id"]]["can_manage"] is True
    path = f"/api/v1/media/{admin_image['id']}"
    assert president.patch(path, json={"alt_text": "Altul"}).status_code == 403
    assert president.delete(path).status_code == 403
    assert anonymous.delete(path).status_code == 401
    assert president.delete(f"/api/v1/media/{admin_document['id']}").status_code == 404
    assert president.delete(f"/api/v1/media/{own.json()['id']}").status_code == 204
    assert president.delete(f"/api/v1/media/{own.json()['id']}/permanent").status_code == 403


def test_an_upload_is_public_only_while_published_content_uses_it() -> None:
    admin = login()
    anonymous = TestClient(app, client=("198.51.100.154", 5000))
    asset = upload(admin).json()

    assert anonymous.get(asset["url"]).status_code == 404
    preview = admin.get(asset["url"])
    assert preview.status_code == 200
    assert preview.headers["cache-control"] == "private, no-store"

    post = admin.post(
        "/api/v1/posts",
        json={"title": "Media", "slug": "media-post", "content": "x", "cover_image_url": asset["url"]},
    )
    assert post.status_code == 201
    assert post.json()["cover_image_media"] == {
        "alt": "Elevi la târg",
        "decorative": False,
        "width": 1200,
        "height": 800,
        "widths": [480, 960],
    }
    assert anonymous.get(asset["url"]).status_code == 404, "a draft publishes nothing"

    admin.patch(f"/api/v1/posts/{post.json()['id']}", json={"status": "published"})
    public = anonymous.get(asset["url"])
    assert public.status_code == 200
    assert public.headers["content-type"] == "image/webp"
    assert public.headers["x-content-type-options"] == "nosniff"
    assert public.headers["cache-control"] == "private, max-age=60"
    assert "set-cookie" not in public.headers
    assert anonymous.get(asset["url"].replace(".webp", "-480.webp")).status_code == 200
    anonymous.cookies.set("cse_admin_session", "expired")
    assert anonymous.get(asset["url"]).status_code == 200

    admin.patch(f"/api/v1/posts/{post.json()['id']}", json={"status": "archived"})
    anonymous.cookies.clear()
    hidden = anonymous.get(asset["url"])
    assert hidden.status_code == 404
    assert hidden.headers["cache-control"] == "no-store"
    for wrong in ("..%2F..%2Fcse_cneab.db", "0" * 32 + ".webp", asset["url"].rsplit("/", 1)[1] + "x"):
        assert anonymous.get(MEDIA_URL_PREFIX + wrong).status_code == 404


def test_the_news_feed_carries_the_upload_details() -> None:
    admin = login()
    asset = upload(admin).json()
    created = admin.post(
        "/api/v1/posts",
        json={"title": "Media", "slug": "media-feed", "content": "x", "cover_image_url": asset["url"], "status": "published"},
    )
    assert created.status_code == 201

    items = TestClient(app).get("/api/v1/posts/feed?type=news&q=Media").json()["items"]
    card = next(item for item in items if item["slug"] == "media-feed")
    assert card["cover_image_media"] == created.json()["cover_image_media"]
    assert card["cover_image_media"]["widths"]


def test_content_can_only_point_at_existing_uploads_of_the_right_kind() -> None:
    admin = login()
    document = upload(admin, PDF, kind="document", name="a.pdf").json()
    image = upload(admin).json()

    def create_post(url):
        return admin.post(
            "/api/v1/posts",
            json={"title": "Media", "slug": "media-ref", "content": "x", "cover_image_url": url},
        )

    assert create_post(document["url"]).status_code == 422
    assert create_post(MEDIA_URL_PREFIX + "0" * 32 + ".webp").status_code == 422
    assert admin.post(
        "/api/v1/documents",
        json={"title": "x", "category": "media-test", "file_url": image["url"]},
    ).status_code == 422
    created = admin.post(
        "/api/v1/documents",
        json={"title": "x", "category": "media-test", "file_url": document["url"], "is_public": False},
    )
    assert created.status_code == 201
    anonymous = TestClient(app, client=("198.51.100.155", 5000))
    assert anonymous.get(document["url"]).status_code == 404, "a private document stays private"
    # External links keep working and carry no upload details.
    external = create_post("https://cneab.ro/wp/wp-content/uploads/a.jpg")
    assert external.status_code == 201
    assert external.json()["cover_image_media"] is None


def test_a_used_file_cannot_be_deleted_and_the_trash_is_reversible() -> None:
    admin = login()
    asset = upload(admin).json()
    member = admin.get("/api/v1/team-members").json()[0]
    member_path = f"/api/v1/team-members/{member['id']}"
    updated = admin.patch(member_path, json={"photo_url": asset["url"]})
    assert updated.json()["photo_media"]["alt"] == "Elevi la târg"

    refused = admin.delete(f"/api/v1/media/{asset['id']}")
    assert refused.status_code == 409
    assert member["name"] in refused.json()["detail"]
    assert admin.get("/api/v1/media").json()[0]["used_by"][0]["type"] == "team_member"
    assert admin.delete(f"/api/v1/media/{asset['id']}/permanent").status_code == 409

    assert admin.patch(member_path, json={"photo_url": None}).json()["photo_media"] is None
    assert admin.delete(f"/api/v1/media/{asset['id']}").status_code == 204
    assert admin.get("/api/v1/media").json() == []
    assert len(admin.get("/api/v1/media?deleted=true").json()) == 1
    assert len(stored_files()) == 3
    assert admin.patch(member_path, json={"photo_url": asset["url"]}).status_code == 422

    assert admin.post(f"/api/v1/media/{asset['id']}/restore").status_code == 200
    assert admin.delete(f"/api/v1/media/{asset['id']}").status_code == 204
    assert admin.delete(f"/api/v1/media/{asset['id']}/permanent").status_code == 204
    assert stored_files() == []


def test_library_search_and_type_filter() -> None:
    admin = login()
    upload(admin, name="balul-bobocilor.jpg", alt="Dans")
    upload(admin, PDF, kind="document", name="regulament.pdf")

    assert [a["original_name"] for a in admin.get("/api/v1/media?q=bobocilor").json()] == ["balul-bobocilor.jpg"]
    assert [a["original_name"] for a in admin.get("/api/v1/media?kind=document").json()] == ["regulament.pdf"]
    assert admin.get("/api/v1/media?q=%25").json() == []


def test_backup_and_restore_include_the_uploaded_files(monkeypatch, tmp_path) -> None:
    admin = login()
    upload(admin)
    monkeypatch.setattr(settings, "backup_dir", tmp_path / "backups")

    first = database_backup.create_backup()
    second = database_backup.create_backup()
    database_backup.verify_backup(second)
    names = stored_files()
    assert sorted(path.name for path in second.with_suffix(".media").iterdir()) == names
    # Unchanged uploads are shared between backups, never with the live files.
    first_copy = first.with_suffix(".media") / names[0]
    assert first_copy.stat().st_ino == (second.with_suffix(".media") / names[0]).stat().st_ino
    assert first_copy.stat().st_ino != (settings.media_dir / names[0]).stat().st_ino

    restored_url = f"sqlite+aiosqlite:///{(tmp_path / 'restored.sqlite3').as_posix()}"
    with pytest.raises(ValueError, match="RESTORE_MEDIA_DIR"):
        database_backup.restore_backup(second, restored_url)
    database_backup.restore_backup(second, restored_url, tmp_path / "restored-media")
    for name in names:
        assert (tmp_path / "restored-media" / name).read_bytes() == (settings.media_dir / name).read_bytes()
    assert database_backup.run_restore_drill().is_file()

    (second.with_suffix(".media") / names[0]).unlink()
    with pytest.raises(RuntimeError, match="missing"):
        database_backup.verify_backup(second)

    # An expired backup takes its media directory with it.
    old = (datetime.now(timezone.utc) - timedelta(days=40)).timestamp()
    os.utime(first, (old, old))
    database_backup.create_backup()
    assert not first.exists() and not first.with_suffix(".media").exists()


def test_a_backup_reports_files_that_are_gone(monkeypatch, tmp_path) -> None:
    upload(login())
    monkeypatch.setattr(settings, "backup_dir", tmp_path / "backups")
    for name in stored_files():
        (settings.media_dir / name).unlink()

    with pytest.raises(RuntimeError, match="database was backed up"):
        database_backup.create_backup()
    assert len(list((tmp_path / "backups").glob("*.sqlite3"))) == 1
