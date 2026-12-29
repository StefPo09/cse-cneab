import run

from app.core.config import settings


def test_run_uses_configured_backend_address_and_production_mode(
    monkeypatch,
) -> None:
    migration_calls = []
    server_calls = []

    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "backend_host", "0.0.0.0")
    monkeypatch.setattr(settings, "backend_port", 8123)
    monkeypatch.setattr(
        run.command,
        "upgrade",
        lambda config, revision: migration_calls.append((config, revision)),
    )
    monkeypatch.setattr(
        run.uvicorn,
        "run",
        lambda app, **kwargs: server_calls.append((app, kwargs)),
    )

    run.main()

    assert len(migration_calls) == 1
    assert migration_calls[0][1] == "head"
    assert server_calls == [
        (
            "app.main:app",
            {
                "host": "0.0.0.0",
                "port": 8123,
                "reload": False,
                "access_log": False,
            },
        )
    ]
