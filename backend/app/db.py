"""Connexion MongoDB (Atlas ou local) et initialisation Beanie."""

from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient

from app.config import settings
from app.models.refresh_token import RefreshToken
from app.models.user import User


async def init_db() -> None:
    """Initialise Beanie sur la base configurée. Sans URI, laisse l'API démarrer (tests/dev)."""
    if not settings.mongodb_uri:
        return
    client = AsyncIOMotorClient(settings.mongodb_uri)
    await init_beanie(
        database=client[settings.mongodb_db_name],
        document_models=[User, RefreshToken],
    )
