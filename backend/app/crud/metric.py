import re

from beanie import PydanticObjectId
from beanie.operators import In

from app.models import ExerciseLog, Metric, SportActivity, TrackedMetrics


async def list_for_user(user_id: PydanticObjectId) -> list[Metric]:
    """Le catalogue commun et les métriques personnelles de cet utilisateur."""
    return await Metric.find({"$or": [{"user_id": None}, {"user_id": user_id}]}).sort(+Metric.name).to_list()


async def get(metric_id: PydanticObjectId) -> Metric | None:
    return await Metric.get(metric_id)


async def get_many(metric_ids: list[PydanticObjectId]) -> list[Metric]:
    return await Metric.find(In(Metric.id, metric_ids)).to_list()


async def get_by_names(names: list[str]) -> list[Metric]:
    return await Metric.find(In(Metric.name, names)).to_list()


async def name_exists(name: str) -> bool:
    """Vrai si une métrique porte déjà ce nom, sans tenir compte des majuscules."""
    return await Metric.find_one({"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}}) is not None


async def save(metric: Metric) -> Metric:
    return await metric.save()


async def is_used(metric: Metric) -> bool:
    """Vrai si au moins une séance contient une valeur de cette métrique."""
    return await ExerciseLog.find_one({"metrics.name": metric.name}) is not None


async def used_names() -> set[str]:
    """Les noms des métriques présentes dans au moins une séance (RG9)."""
    return set(await ExerciseLog.get_pymongo_collection().distinct("metrics.name"))


async def get_activity(activity_id: PydanticObjectId) -> SportActivity | None:
    return await SportActivity.get(activity_id)


async def get_tracked(user_id: PydanticObjectId, activity_id: PydanticObjectId) -> TrackedMetrics | None:
    return await TrackedMetrics.find_one(
        TrackedMetrics.user_id == user_id,
        TrackedMetrics.activity_id == activity_id,
    )


async def save_tracked(tracked: TrackedMetrics) -> TrackedMetrics:
    return await tracked.save()
