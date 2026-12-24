from email.message import EmailMessage

from app.core.config import settings
from app.core.email import send_staff_email


def test_staff_email_uses_individual_recipients_and_starttls(monkeypatch) -> None:
    sent_messages: list[EmailMessage] = []
    starttls_used = False

    class FakeSMTP:
        def __init__(self, host: str, port: int, timeout: float) -> None:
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

    send_staff_email(
        ["admin@example.test", "member@example.test"],
        subject="Sesizare nouă",
        message="Autentifică-te în panou.",
    )

    assert starttls_used
    assert [message["To"] for message in sent_messages] == [
        "admin@example.test",
        "member@example.test",
    ]
    assert all(message["From"] == "noreply@example.test" for message in sent_messages)
