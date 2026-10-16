from beanie import init_beanie
from pymongo import AsyncMongoClient

from app.config import settings
from app.models import ALL_MODELS

# tz_aware=True : les dates relues depuis MongoDB gardent leur fuseau (UTC)
client: AsyncMongoClient = AsyncMongoClient(settings.mongodb_url, tz_aware=True)


async def init_db() -> None:
    """Connecte Beanie à MongoDB. Crée les collections et les index déclarés dans app/models."""
    await init_beanie(database=client[settings.mongodb_db], document_models=ALL_MODELS)


async def ping_db() -> bool:
    try:
        await client.admin.command("ping")
        return True
    except Exception:
        return False
