from datetime import date

from beanie import PydanticObjectId

from app.models import Objective


async def active_for(user_id: PydanticObjectId, activity_id: PydanticObjectId, day: date) -> list[Objective]:
    """Les objectifs de l'utilisateur sur cette activité dont la période contient ce jour (bornes incluses)."""
    return await Objective.find(
        Objective.user_id == user_id,
        Objective.activity_id == activity_id,
        Objective.start_date <= day,
        Objective.end_date >= day,
    ).to_list()


async def overlapping(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
    start: date,
    end: date,
    exclude_id: PydanticObjectId | None = None,
) -> Objective | None:
    """Un objectif de la même activité dont la période chevauche [start, end] (RG4)."""
    filters = [
        Objective.user_id == user_id,
        Objective.activity_id == activity_id,
        Objective.start_date <= end,
        Objective.end_date >= start,
    ]
    if exclude_id is not None:
        filters.append(Objective.id != exclude_id)
    return await Objective.find_one(*filters)


async def list_for_user(user_id: PydanticObjectId) -> list[Objective]:
    return await Objective.find(Objective.user_id == user_id).sort(-Objective.start_date).to_list()


async def get_own(objective_id: PydanticObjectId, user_id: PydanticObjectId) -> Objective | None:
    return await Objective.find_one(Objective.id == objective_id, Objective.user_id == user_id)


async def save(objective: Objective) -> Objective:
    await objective.save()
    return objective
