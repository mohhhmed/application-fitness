from datetime import date, datetime, time, timedelta, timezone

from beanie import PydanticObjectId

from app.models import ExerciseLog, Objective


async def active_for(user_id: PydanticObjectId, activity_id: PydanticObjectId, day: date) -> list[Objective]:
    """Les objectifs de l'utilisateur sur cette activité dont la période contient ce jour (bornes incluses)."""
    return await Objective.find(
        Objective.user_id == user_id,
        Objective.activity_id == activity_id,
        Objective.start_date <= day,
        Objective.end_date >= day,
        Objective.abandoned != True,  # noqa: E712
    ).to_list()


async def overlapping(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
    start: date,
    end: date,
    exclude_id: PydanticObjectId | None = None,
) -> list[Objective]:
    """Les objectifs non abandonnés de la même activité dont la période chevauche [start, end] (RG4)."""
    filters = [
        Objective.user_id == user_id,
        Objective.activity_id == activity_id,
        Objective.start_date <= end,
        Objective.end_date >= start,
        Objective.abandoned != True,  # noqa: E712
    ]
    if exclude_id is not None:
        filters.append(Objective.id != exclude_id)
    return await Objective.find(*filters).to_list()


async def list_for_user(user_id: PydanticObjectId) -> list[Objective]:
    return await Objective.find(Objective.user_id == user_id).sort(-Objective.start_date).to_list()


async def get_own(objective_id: PydanticObjectId, user_id: PydanticObjectId) -> Objective | None:
    return await Objective.find_one(Objective.id == objective_id, Objective.user_id == user_id)


async def save(objective: Objective) -> Objective:
    await objective.save()
    return objective


async def logs_in_period(objective: Objective) -> list[ExerciseLog]:
    """Séances de l'activité comprises dans la période de l'objectif, bornes incluses (RG6)."""
    start = datetime.combine(objective.start_date, time.min, tzinfo=timezone.utc)
    end = datetime.combine(objective.end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
    return await ExerciseLog.find(
        ExerciseLog.user_id == objective.user_id,
        ExerciseLog.activity_id == objective.activity_id,
        ExerciseLog.date >= start,
        ExerciseLog.date < end,
    ).sort(+ExerciseLog.date).to_list()
