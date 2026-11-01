from beanie import init_beanie
from pymongo import AsyncMongoClient

from app.config import settings
from app.models import ALL_MODELS

client: AsyncMongoClient = AsyncMongoClient(
    settings.mongodb_uri,
    tz_aware=True,
)


async def init_db() -> None:
    """Connecte Beanie à MongoDB et initialise tous les modèles."""
    await init_beanie(
        database=client[settings.mongodb_db_name],
        document_models=ALL_MODELS,
    )


async def ping_db() -> bool:
    try:
        await client.admin.command("ping")
        return True
    except Exception:
        return False
