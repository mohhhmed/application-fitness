from fastapi import APIRouter

from app.database import ping_db

router = APIRouter(tags=["system"])


@router.get("/health")
async def health() -> dict[str, str]:
    """Vérifie que l'API répond et qu'elle joint la base (utilisé par Docker et par les fronts)."""
    return {"status": "ok", "database": "ok" if await ping_db() else "injoignable"}
