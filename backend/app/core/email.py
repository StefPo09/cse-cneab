"""Sending one e-mail over SMTP. The queue in email_queue.py decides what and when."""

import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings


class EmailNotConfigured(Exception):
    pass


class EmailFailed(Exception):
    """The message is safe to store and show: it never quotes the server's reply."""


def configuration_problem() -> str | None:
    if not settings.smtp_host or not settings.smtp_from_email:
        return "Serverul de e-mail nu este configurat (SMTP_HOST și SMTP_FROM_EMAIL)."
    if settings.smtp_use_ssl and settings.smtp_starttls:
        return "Alege SMTP_USE_SSL sau SMTP_STARTTLS, nu ambele."
    if bool(settings.smtp_username) != bool(settings.smtp_password):
        return "Completează atât SMTP_USERNAME, cât și SMTP_PASSWORD."
    return None


def send_email(
    recipient: str, *, subject: str, message: str, reply_to: str | None = None
) -> None:
    problem = configuration_problem()
    if problem:
        raise EmailNotConfigured(problem)

    email = EmailMessage()
    email["From"] = str(settings.smtp_from_email)
    email["To"] = recipient.strip()
    if reply_to:
        email["Reply-To"] = reply_to
    email["Subject"] = " ".join(subject.splitlines()).strip()
    email.set_content(message)

    smtp_class = smtplib.SMTP_SSL if settings.smtp_use_ssl else smtplib.SMTP
    smtp_options: dict[str, object] = {
        "timeout": settings.smtp_timeout_seconds,
        # Otherwise smtplib looks this machine's name up for every message.
        "local_hostname": str(settings.smtp_from_email).rpartition("@")[2],
    }
    if settings.smtp_use_ssl:
        smtp_options["context"] = ssl.create_default_context()

    try:
        with smtp_class(settings.smtp_host, settings.smtp_port, **smtp_options) as server:
            server.ehlo()
            if settings.smtp_starttls:
                server.starttls(context=ssl.create_default_context())
                server.ehlo()
            if settings.smtp_username and settings.smtp_password:
                server.login(settings.smtp_username, settings.smtp_password)
            refused = server.send_message(email)
    except smtplib.SMTPAuthenticationError as error:
        raise EmailFailed("Autentificarea la serverul de e-mail a eșuat.") from error
    except smtplib.SMTPRecipientsRefused as error:
        raise EmailFailed("Serverul de e-mail a refuzat adresa destinatarului.") from error
    except (OSError, ssl.SSLError, smtplib.SMTPException) as error:
        raise EmailFailed(
            f"Trimiterea prin serverul de e-mail a eșuat ({type(error).__name__})."
        ) from error
    if refused:
        raise EmailFailed("Serverul de e-mail a refuzat adresa destinatarului.")
