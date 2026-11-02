"""Envoi du lien de réinitialisation du mot de passe (B4).

Pas encore de service d'e-mail : en développement, le lien est écrit dans les logs de l'API
(`docker compose logs backend`). Pour brancher un vrai envoi (SMTP, Brevo, SendGrid...),
il suffit de remplacer le corps de `send_reset_link`.
"""

import logging
from urllib.parse import urlencode

from app.config import settings

# Logger d'uvicorn : ses messages apparaissent dans `docker compose logs backend`
logger = logging.getLogger("uvicorn.error")


def build_reset_link(token: str) -> str:
    return f"{settings.password_reset_url}?{urlencode({'token': token})}"


def send_reset_link(email: str, link: str) -> None:
    logger.info("Lien de réinitialisation pour %s (valable %s min) : %s",
                email, settings.password_reset_expire_minutes, link)
