"""Jetons de réinitialisation du mot de passe : usage unique, expiration courte (B4)."""

from datetime import datetime

from beanie import Document, PydanticObjectId


class PasswordResetToken(Document):
    user_id: PydanticObjectId
    token_hash: str  # SHA-256 du jeton envoyé dans le lien — jamais stocké en clair
    expires_at: datetime
    used: bool = False

    class Settings:
        name = "password_reset_tokens"
        indexes = ["token_hash", "user_id"]
