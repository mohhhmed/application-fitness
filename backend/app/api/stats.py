from datetime import date, timedelta

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends

from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.stats import MetricStats
from app.services import stats as service

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/metric", response_model=MetricStats)
async def metric_stats(
    activity_id: PydanticObjectId,
    metric: str,
    start: date | None = None,
    end: date | None = None,
    current_user: User = Depends(get_current_user),
) -> MetricStats:
    """Graphique, total, moyenne, record et régularité d'une métrique sur une période (3 derniers mois par défaut)."""
    end = end or date.today()
    start = start or end - timedelta(days=90)
    return await service.metric_stats(current_user.id, activity_id, metric, start, end)
