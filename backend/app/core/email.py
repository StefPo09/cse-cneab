import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


def send_staff_email(
    recipients: list[str],
    *,
    subject: str,
    message: str,
) -> None:
    unique_recipients = list(dict.fromkeys(address.strip() for address in recipients))
    if not unique_recipients:
        return
    if not settings.smtp_host or not settings.smtp_from_email:
        logger.warning(
            "Email notification skipped: configure SMTP_HOST and SMTP_FROM_EMAIL."
        )
        return
    if settings.smtp_use_ssl and settings.smtp_starttls:
        logger.error("Email notification skipped: choose SMTP SSL or STARTTLS, not both.")
        return
    if bool(settings.smtp_username) != bool(settings.smtp_password):
        logger.error(
            "Email notification skipped: configure both SMTP_USERNAME and SMTP_PASSWORD."
        )
        return

    smtp_class = smtplib.SMTP_SSL if settings.smtp_use_ssl else smtplib.SMTP
    smtp_options: dict[str, object] = {"timeout": settings.smtp_timeout_seconds}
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

            for recipient in unique_recipients:
                email = EmailMessage()
                email["From"] = str(settings.smtp_from_email)
                email["To"] = recipient
                email["Subject"] = " ".join(subject.splitlines()).strip()
                email.set_content(message)
                try:
                    refused = server.send_message(email)
                    if refused:
                        logger.error("SMTP refused a staff notification email.")
                except (OSError, smtplib.SMTPException) as error:
                    logger.error(
                        "Could not deliver a staff notification email (%s).",
                        type(error).__name__,
                    )
    except (OSError, ssl.SSLError, smtplib.SMTPException) as error:
        logger.error(
            "Could not connect to the configured SMTP server (%s).",
            type(error).__name__,
        )


def feedback_email_message(category: str) -> tuple[str, str]:
    is_complaint = category == "sesizare"
    subject = (
        "IMPORTANTĂ: sesizare nouă — CȘE CNEAB"
        if is_complaint
        else "Idee nouă — CȘE CNEAB"
    )
    description = (
        "A fost trimisă o sesizare nouă. Te rugăm să o verifici cât mai curând."
        if is_complaint
        else f"A fost trimisă o idee nouă la categoria „{category}”."
    )
    message = (
        f"{description}\n\n"
        "Autentifică-te în panoul CȘE CNEAB pentru a o consulta:\n"
        f"{settings.frontend_url.rstrip('/')}/admin/login"
    )
    return subject, message


def event_email_message(title: str) -> tuple[str, str]:
    subject = f"Eveniment nou — {title}"
    message = (
        f"A fost adăugat evenimentul „{title}”.\n\n"
        "Autentifică-te în panoul CȘE CNEAB pentru detalii:\n"
        f"{settings.frontend_url.rstrip('/')}/admin/login"
    )
    return subject, message
