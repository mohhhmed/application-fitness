"""Séances (carte 7) : enregistrer, modifier, supprimer une séance et consulter l'historique."""

from beanie import PydanticObjectId
from fastapi import HTTPException

from app.crud import exercise_log as crud
from app.crud import objective as objective_crud
from app.models import ExerciseLog, RecordedMetric
from app.schemas.exercise_log import ExerciseLogIn
from app.services.metric import check_recorded_metrics
from app.services.objective import SESSIONS_UNIT


async def _check_activity(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
    allow_archived: bool = False,
) -> None:
    """Une activité du catalogue ou une activité personnelle de l'utilisateur (RG1).

    RG8 : on ne peut plus enregistrer de séance sur une activité archivée,
    mais son historique reste consultable.
    """
    activity = await crud.get_activity(activity_id)
    if (
        activity is None
        or activity.user_id not in (None, user_id)
        or (activity.is_archived and not allow_archived)
    ):
        raise HTTPException(status_code=404, detail="Activité introuvable")


async def _get_own(log_id: PydanticObjectId, user_id: PydanticObjectId) -> ExerciseLog:
    log = await crud.get_own(log_id, user_id)
    if log is None:
        raise HTTPException(status_code=404, detail="Séance introuvable")
    return log


async def check_objective_metrics(
    user_id: PydanticObjectId,
    data: ExerciseLogIn,
    metrics: list[RecordedMetric],
) -> None:
    """RG5 : avec un objectif actif, ses métriques sont obligatoires ; sans objectif, la saisie reste libre (B21).

    Un objectif est actif pour une séance de la même activité, du même utilisateur, datée dans sa période.
    La métrique doit être présente avec le même nom et la même unité.
    """
    entered = {(metric.name, metric.unit) for metric in metrics}
    for objective in await objective_crud.active_for(user_id, data.activity_id, data.date.date()):
        for target in objective.metrics:
            if target.unit != SESSIONS_UNIT and (target.name, target.unit) not in entered:
                raise HTTPException(
                    status_code=422,
                    detail=f"L'objectif « {objective.name} » est actif : "
                    f"la métrique « {target.name} » ({target.unit}) est obligatoire.",
                )


async def _checked_fields(user_id: PydanticObjectId, data: ExerciseLogIn) -> dict:
    """Vérifie l'activité et les métriques, puis renvoie les champs à enregistrer."""
    await _check_activity(user_id, data.activity_id)
    metrics = [RecordedMetric(**metric.model_dump()) for metric in data.metrics]
    await check_recorded_metrics(metrics)  # catalogue des métriques (B9) et RG9
    await check_objective_metrics(user_id, data, metrics)  # RG5
    return {**data.model_dump(exclude={"metrics"}), "metrics": metrics}


async def create(user_id: PydanticObjectId, data: ExerciseLogIn) -> ExerciseLog:
    log = ExerciseLog(user_id=user_id, **await _checked_fields(user_id, data))
    return await crud.save(log)


async def update(log_id: PydanticObjectId, user_id: PydanticObjectId, data: ExerciseLogIn) -> ExerciseLog:
    log = await _get_own(log_id, user_id)
    for field, value in (await _checked_fields(user_id, data)).items():
        setattr(log, field, value)
    return await crud.save(log)


async def delete(log_id: PydanticObjectId, user_id: PydanticObjectId) -> None:
    await crud.delete(await _get_own(log_id, user_id))


async def history(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId | None = None,
    year: int | None = None,
    month: int | None = None,
    day: int | None = None,
) -> list[ExerciseLog]:
    if activity_id is not None:
        await _check_activity(user_id, activity_id, allow_archived=True)
    return await crud.list_for_user(user_id, activity_id, year=year, month=month, day=day)


async def search(user_id: PydanticObjectId, query: str) -> list[ExerciseLog]:
    """Recherche les séances par nom d'activité ou commentaire."""
    return await crud.search_for_user(user_id, query)
