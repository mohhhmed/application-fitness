"""Envoi du lien de réinitialisation du mot de passe (B4).

- SMTP configuré (SMTP_USER / SMTP_PASSWORD, ex. Gmail + mot de passe d'application) :
  le lien est envoyé par e-mail.
- Sinon (dev, tests) : le lien est écrit dans les logs de l'API (`docker compose logs backend`).

L'e-mail pointe vers une page http de l'API (`/auth/reset-password/open`) qui ouvre l'app :
les clients mail ne rendent pas cliquables les liens exp:// ou appfitness://.
"""

import logging
import smtplib
from email.message import EmailMessage
from urllib.parse import urlencode

from app.config import settings

# Logger d'uvicorn : ses messages apparaissent dans `docker compose logs backend`
logger = logging.getLogger("uvicorn.error")


def build_app_link(token: str) -> str:
    """Lien ouvert dans l'app mobile (écran Nouveau mot de passe)."""
    return f"{settings.password_reset_url}?{urlencode({'token': token})}"


def build_email_link(token: str) -> str:
    """Lien http envoyé par e-mail : page de l'API qui redirige vers l'app."""
    return f"{settings.api_public_url.rstrip('/')}/auth/reset-password/open?{urlencode({'token': token})}"


def _build_message(email: str, link: str) -> EmailMessage:
    minutes = settings.password_reset_expire_minutes
    message = EmailMessage()
    message["Subject"] = "Chiron Track — Réinitialisation de votre mot de passe"
    message["From"] = settings.mail_from or settings.smtp_user
    message["To"] = email
    message.set_content(
        "Bonjour,\n\n"
        "Vous avez demandé à réinitialiser votre mot de passe Chiron Track.\n"
        f"Ouvrez ce lien sur votre téléphone (valable {minutes} minutes, une seule fois) :\n\n"
        f"{link}\n\n"
        "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.\n"
    )
    message.add_alternative(
        f"""\
<p>Bonjour,</p>
<p>Vous avez demandé à réinitialiser votre mot de passe <strong>Chiron Track</strong>.</p>
<p><a href="{link}" style="display:inline-block;padding:12px 20px;background:#0B0F14;color:#fff;
border-radius:10px;text-decoration:none;font-weight:600">Choisir un nouveau mot de passe</a></p>
<p style="color:#8A8D90">Ouvrez ce lien sur votre téléphone. Il est valable {minutes} minutes et ne sert qu'une fois.</p>
<p style="color:#8A8D90">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>
""",
        subtype="html",
    )
    return message


def send_reset_link(email: str, token: str) -> None:
    """Exécuté en tâche de fond, après la réponse : le délai d'envoi ne révèle pas si le compte existe."""
    if not (settings.smtp_user and settings.smtp_password):
        logger.info("SMTP non configuré — lien de réinitialisation pour %s (valable %s min) : %s",
                    email, settings.password_reset_expire_minutes, build_app_link(token))
        return
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            smtp.starttls()
            smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(_build_message(email, build_email_link(token)))
        logger.info("E-mail de réinitialisation envoyé à %s", email)
    except (smtplib.SMTPException, OSError):
        logger.exception("Échec de l'envoi de l'e-mail de réinitialisation à %s", email)
