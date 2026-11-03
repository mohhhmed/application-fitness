"""Statistiques d'une métrique (B11) : graphique, total, moyenne, record et régularité."""

from datetime import date, datetime, time, timedelta, timezone

from beanie import PydanticObjectId
from fastapi import HTTPException

from app.crud import exercise_log as crud
from app.crud import metric as metric_crud
from app.schemas.stats import MetricStats, StatPoint
from app.services.exercise_log import _check_activity


def _monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


async def metric_stats(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
    metric_name: str,
    start: date,
    end: date,
) -> MetricStats:
    """Calcule les statistiques de la métrique sur les séances de l'utilisateur, bornes incluses."""
    if end < start:
        raise HTTPException(status_code=422, detail="La date de fin doit être postérieure à la date de début.")
    await _check_activity(user_id, activity_id, allow_archived=True)
    metrics = await metric_crud.get_by_names([metric_name])
    if not metrics:
        raise HTTPException(status_code=404, detail="Métrique introuvable.")
    metric = metrics[0]

    first = datetime.combine(start, time.min, tzinfo=timezone.utc)
    last = datetime.combine(end + timedelta(days=1), time.min, tzinfo=timezone.utc)
    logs = await crud.list_in_period(user_id, activity_id, first, last)

    per_day: dict[date, float] = {}
    values: list[float] = []
    weeks: set[date] = set()
    for log in logs:
        recorded = next((item for item in log.metrics if item.name == metric.name), None)
        if recorded is None:
            continue
        day = log.date.date()
        per_day[day] = per_day.get(day, 0) + recorded.value
        values.append(recorded.value)
        weeks.add(_monday(day))

    best = min if metric.kind == "pace" else max
    return MetricStats(
        metric=metric.name,
        unit=metric.unit,
        start=start,
        end=end,
        points=[StatPoint(date=day, value=value) for day, value in sorted(per_day.items())],
        sessions=len(values),
        total=sum(values),
        average=sum(values) / len(values) if values else 0,
        record=best(values) if values else None,
        active_weeks=len(weeks),
        period_weeks=(_monday(end) - _monday(start)).days // 7 + 1,
    )
