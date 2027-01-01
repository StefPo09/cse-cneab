"""The request size limit also holds for a body sent in chunks."""

from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.main import app


def in_chunks(size: int):
    """Sent without Content-Length."""
    return iter([b'{"message":"', *([b"a" * 1000] * (size // 1000)), b'"}'])


def client() -> TestClient:
    return TestClient(app, client=("198.51.100.180", 5000))


@pytest.fixture(autouse=True)
def secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "body-limit-tests-secret-key-32-characters")


@pytest.mark.parametrize("path, size", [
    ("/api/v1/feedback", 2_000_000),
    ("/api/v1/auth/login", 2_000_000),
    ("/api/v1/vitals", 5_000),
])
def test_an_oversized_body_is_refused_with_or_without_its_length(path: str, size: int) -> None:
    headers = {"content-type": "application/json"}
    chunked = client().post(path, content=in_chunks(size), headers=headers)
    declared = client().post(path, content=b"".join(in_chunks(size)), headers=headers)

    assert (chunked.status_code, declared.status_code) == (413, 413)
    assert chunked.json() == declared.json()
    assert chunked.headers["Cache-Control"] == "no-store"


def test_a_small_chunked_body_is_read() -> None:
    response = client().post(
        "/api/v1/auth/login", content=in_chunks(1000), headers={"content-type": "application/json"}
    )
    # Parsed, and refused only for the missing fields.
    assert response.status_code == 422
