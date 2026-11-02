from datetime import datetime

from beanie import PydanticObjectId

from app.models import ExerciseLog, SportActivity


async def get_activity(activity_id: PydanticObjectId) -> SportActivity | None:
    return await SportActivity.get(activity_id)


async def get_own(log_id: PydanticObjectId, user_id: PydanticObjectId) -> ExerciseLog | None:
    """Une séance de cet utilisateur, ou None (RG1 : jamais celle d'un autre)."""
    return await ExerciseLog.find_one(ExerciseLog.id == log_id, ExerciseLog.user_id == user_id)


async def list_for_user(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId | None = None,
) -> list[ExerciseLog]:
    """Historique de l'utilisateur, du plus récent au plus ancien, éventuellement filtré par activité."""
    filters = {"user_id": user_id}
    if activity_id is not None:
        filters["activity_id"] = activity_id
    return await ExerciseLog.find(filters).sort(-ExerciseLog.date).to_list()


async def save(log: ExerciseLog) -> ExerciseLog:
    return await log.save()


async def delete(log: ExerciseLog) -> None:
    await log.delete()


async def list_in_period(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
    start: datetime,
    end: datetime,
) -> list[ExerciseLog]:
    """Séances de l'utilisateur sur cette activité, de `start` (inclus) à `end` (exclu)."""
    return await ExerciseLog.find(
        ExerciseLog.user_id == user_id,
        ExerciseLog.activity_id == activity_id,
        ExerciseLog.date >= start,
        ExerciseLog.date < end,
    ).to_list()
