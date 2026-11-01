"""Refresh tokens persistés : permet la déconnexion réelle (révocation) et l'expiration."""

from datetime import datetime

from beanie import Document, PydanticObjectId


class RefreshToken(Document):
    user_id: PydanticObjectId
    token_hash: str  # SHA-256 du jeton opaque — jamais stocké en clair
    expires_at: datetime
    revoked: bool = False

    class Settings:
        name = "refresh_tokens"
        indexes = ["token_hash", "user_id"]
