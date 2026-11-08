from datetime import datetime, timezone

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
    year: int | None = None,
    month: int | None = None,
    day: int | None = None,
) -> list[ExerciseLog]:
    """Historique de l'utilisateur, du plus récent au plus ancien.

    Filtres optionnels :
    - activity_id : une activité précise
    - year + month : tout le mois (day ignoré si absent)
    - year + month + day : un jour précis
    """
    filters: dict = {"user_id": user_id}
    if activity_id is not None:
        filters["activity_id"] = activity_id
    if year is not None and month is not None:
        if day is not None:
            # Jour précis : de 00:00:00 à 23:59:59 UTC
            start = datetime(year, month, day, 0, 0, 0, tzinfo=timezone.utc)
            # dernier instant du jour
            import calendar as _cal
            if month == 12 and day == _cal.monthrange(year, month)[1]:
                end = datetime(year + 1, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
            elif day == _cal.monthrange(year, month)[1]:
                end = datetime(year, month + 1, 1, 0, 0, 0, tzinfo=timezone.utc)
            else:
                end = datetime(year, month, day + 1, 0, 0, 0, tzinfo=timezone.utc)
        else:
            # Mois entier
            import calendar as _cal
            start = datetime(year, month, 1, 0, 0, 0, tzinfo=timezone.utc)
            last_day = _cal.monthrange(year, month)[1]
            if month == 12:
                end = datetime(year + 1, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
            else:
                end = datetime(year, month + 1, 1, 0, 0, 0, tzinfo=timezone.utc)
        filters["date"] = {"$gte": start, "$lt": end}
    return await ExerciseLog.find(filters).sort(-ExerciseLog.date).to_list()


async def search_for_user(
    user_id: PydanticObjectId,
    query: str,
) -> list[ExerciseLog]:
    """Recherche les séances de l'utilisateur par nom d'activité ou commentaire (note).

    Le filtrage par nom d'activité est fait en Python car le nom est dans une autre collection.
    Le filtrage par commentaire est fait via MongoDB ($regex, insensible à la casse).
    """
    from app.models import SportActivity

    q = query.strip().lower()
    if not q:
        return []

    # Activités dont le nom correspond à la recherche
    matching_activities = await SportActivity.find(
        {"name": {"$regex": q, "$options": "i"}}
    ).to_list()
    matching_ids = [a.id for a in matching_activities]

    conditions: list[dict] = [{"note": {"$regex": q, "$options": "i"}}]
    if matching_ids:
        conditions.append({"activity_id": {"$in": matching_ids}})

    return await ExerciseLog.find(
        {"user_id": user_id, "$or": conditions}
    ).sort(-ExerciseLog.date).to_list()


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
