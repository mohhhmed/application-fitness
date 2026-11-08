"""Objectifs (B17, B18, B19) : créer, lister et consulter ses objectifs."""

from datetime import date

from beanie import PydanticObjectId
from fastapi import HTTPException

from app.crud import exercise_log as log_crud
from app.crud import objective as crud
from app.models import Objective, ObjectiveMetric, SportActivity
from app.schemas.objective import ObjectiveIn


def _fr(day: date) -> str:
    return day.strftime("%d/%m/%Y")


def _number(value: float) -> str:
    return f"{value:g}".replace(".", ",")


async def _activity(user_id: PydanticObjectId, activity_id: PydanticObjectId) -> SportActivity:
    """Une activité du catalogue ou une activité personnelle active de l'utilisateur (RG1, RG8)."""
    activity = await log_crud.get_activity(activity_id)
    if activity is None or activity.user_id not in (None, user_id) or activity.is_archived:
        raise HTTPException(status_code=404, detail="Activité introuvable")
    return activity


async def _check_overlap(user_id: PydanticObjectId, data: ObjectiveIn, activity: SportActivity,
                         exclude_id: PydanticObjectId | None = None) -> None:
    """RG4 : deux objectifs de la même activité ne peuvent pas avoir de périodes qui se chevauchent."""
    conflict = await crud.overlapping(user_id, data.activity_id, data.start_date, data.end_date, exclude_id)
    if conflict is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Un objectif {activity.name} existe déjà du {_fr(conflict.start_date)} au "
            f"{_fr(conflict.end_date)} (« {conflict.name} »). Deux objectifs sur la même activité "
            "ne peuvent pas se chevaucher.",
        )


def _fields(data: ObjectiveIn, activity: SportActivity) -> dict:
    metrics = [ObjectiveMetric(**metric.model_dump()) for metric in data.metrics]
    first = metrics[0]
    name = (data.name or "").strip() or f"{activity.name} · {_number(first.target_value)} {first.unit}"
    return {
        "activity_id": data.activity_id,
        "name": name,
        "description": data.description,
        "start_date": data.start_date,
        "end_date": data.end_date,
        "metrics": metrics,
    }


async def create(user_id: PydanticObjectId, data: ObjectiveIn) -> Objective:
    activity = await _activity(user_id, data.activity_id)
    await _check_overlap(user_id, data, activity)
    return await crud.save(Objective(user_id=user_id, **_fields(data, activity)))


async def get_own(objective_id: PydanticObjectId, user_id: PydanticObjectId) -> Objective:
    objective = await crud.get_own(objective_id, user_id)
    if objective is None:
        raise HTTPException(status_code=404, detail="Objectif introuvable")
    return objective


async def list_for_user(user_id: PydanticObjectId) -> list[Objective]:
    return await crud.list_for_user(user_id)
