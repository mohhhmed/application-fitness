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
