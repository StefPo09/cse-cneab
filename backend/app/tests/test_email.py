import ssl
from email.message import EmailMessage

import pytest

from app.core.config import settings
from app.core.email import EmailNotConfigured, send_email


def test_email_goes_to_one_recipient_over_starttls(monkeypatch) -> None:
    sent_messages: list[EmailMessage] = []
    starttls_used = False

    class FakeSMTP:
        def __init__(self, host: str, port: int, timeout: float, local_hostname: str) -> None:
            assert local_hostname == "example.test"
            assert host == "smtp.example.test"
            assert port == 587
            assert timeout == 10

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_value, traceback) -> None:
            return None

        def ehlo(self) -> None:
            return None

        def starttls(self, context) -> None:
            nonlocal starttls_used
            starttls_used = True

        def send_message(self, message: EmailMessage) -> dict:
            sent_messages.append(message)
            return {}

    monkeypatch.setattr(settings, "smtp_host", "smtp.example.test")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_username", None)
    monkeypatch.setattr(settings, "smtp_password", None)
    monkeypatch.setattr(settings, "smtp_from_email", "noreply@example.test")
    monkeypatch.setattr(settings, "smtp_use_ssl", False)
    monkeypatch.setattr(settings, "smtp_starttls", True)
    monkeypatch.setattr(settings, "smtp_timeout_seconds", 10)
    monkeypatch.setattr("app.core.email.smtplib.SMTP", FakeSMTP)

    send_email("admin@example.test", subject="Sesizare\nnouă", message="Text.")

    assert starttls_used
    [message] = sent_messages
    assert (message["To"], message["From"], message["Subject"]) == (
        "admin@example.test", "noreply@example.test", "Sesizare nouă"
    )


def test_missing_server_settings_are_reported(monkeypatch) -> None:
    monkeypatch.setattr(settings, "smtp_host", None)
    with pytest.raises(EmailNotConfigured, match="SMTP_HOST"):
        send_email("admin@example.test", subject="S", message="M")


def test_email_logs_in_over_implicit_ssl(monkeypatch) -> None:
    calls: list[object] = []

    class FakeSMTPSSL:
        def __init__(
            self, host: str, port: int, timeout: float, local_hostname: str,
            context: ssl.SSLContext,
        ) -> None:
            assert (host, port) == ("smtp.example.test", 465)
            # The server's certificate must be checked.
            assert context.verify_mode == ssl.CERT_REQUIRED
            assert context.check_hostname

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_value, traceback) -> None:
            return None

        def ehlo(self) -> None:
            return None

        def starttls(self, context) -> None:
            raise AssertionError("STARTTLS must not be used over SSL")

        def login(self, username: str, password: str) -> None:
            calls.append((username, password))

        def send_message(self, message: EmailMessage) -> dict:
            calls.append(message["To"])
            return {}

    for name, value in (
        ("smtp_host", "smtp.example.test"), ("smtp_port", 465),
        ("smtp_username", "noreply@example.test"), ("smtp_password", "test-password"),
        ("smtp_from_email", "noreply@example.test"), ("smtp_use_ssl", True),
        ("smtp_starttls", False),
    ):
        monkeypatch.setattr(settings, name, value)
    monkeypatch.setattr("app.core.email.smtplib.SMTP_SSL", FakeSMTPSSL)

    send_email("admin@example.test", subject="S", message="M")

    assert calls == [("noreply@example.test", "test-password"), "admin@example.test"]
