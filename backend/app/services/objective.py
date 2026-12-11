"""Objectifs (B17 à B23) : créer, suivre, modifier et abandonner ses objectifs."""

import math
from datetime import date, timedelta

from beanie import PydanticObjectId
from fastapi import HTTPException

from app.crud import exercise_log as log_crud
from app.crud import objective as crud
from app.models import ExerciseLog, Objective, ObjectiveMetric, SportActivity
from app.schemas.objective import DayTarget, MetricProgress, ObjectiveIn, ObjectiveOut, ProgressPoint, SessionResult

# Une cible dans cette unité compte les séances au lieu d'additionner une métrique
SESSIONS_UNIT = "séances"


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
    """RG4 : deux objectifs de la même activité ne peuvent pas avoir de périodes qui se chevauchent.

    Un objectif abandonné ou déjà atteint est terminé : il ne bloque plus la période.
    """
    for conflict in await crud.overlapping(user_id, data.activity_id, data.start_date, data.end_date, exclude_id):
        if (await with_progress(conflict)).status == "atteint":
            continue
        raise HTTPException(
            status_code=409,
            detail=f"Un objectif {activity.name} existe déjà du {_fr(conflict.start_date)} au "
            f"{_fr(conflict.end_date)} (« {conflict.name} »). Deux objectifs sur la même activité "
            "ne peuvent pas se chevaucher.",
        )


def _target_text(metric: ObjectiveMetric, once: bool) -> str:
    """« 100 km » ; pour une cible maximum en une fois, « ≤ 15 s »."""
    prefix = "≤ " if once and metric.direction == "max" else ""
    return f"{prefix}{_number(metric.target_value)} {metric.unit}"


def _fields(data: ObjectiveIn, activity: SportActivity) -> dict:
    once = data.type == "une_fois"
    if once and any(metric.unit == SESSIONS_UNIT for metric in data.metrics):
        raise HTTPException(status_code=422, detail="Le nombre de séances ne peut pas être visé en une seule séance.")
    # Le sens (minimum ou maximum) n'existe que pour une cible en une fois : un cumul est toujours un minimum
    metrics = [ObjectiveMetric(**{**m.model_dump(), "direction": m.direction if once else "min"}) for m in data.metrics]
    targets = " + ".join(_target_text(m, once) for m in metrics)
    name = (data.name or "").strip() or f"{activity.name} · {targets}"
    return {
        "activity_id": data.activity_id,
        "name": name,
        "description": data.description,
        "start_date": data.start_date,
        "end_date": data.end_date,
        "type": data.type,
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


async def update(objective_id: PydanticObjectId, user_id: PydanticObjectId, data: ObjectiveIn) -> Objective:
    """B23 : modifier un objectif non abandonné, toujours sous RG3 et RG4."""
    objective = await get_own(objective_id, user_id)
    if objective.abandoned:
        raise HTTPException(status_code=409, detail="Un objectif abandonné ne peut plus être modifié.")
    activity = await _activity(user_id, data.activity_id)
    await _check_overlap(user_id, data, activity, exclude_id=objective.id)
    for field, value in _fields(data, activity).items():
        setattr(objective, field, value)
    return await crud.save(objective)


async def abandon(objective_id: PydanticObjectId, user_id: PydanticObjectId) -> Objective:
    """B23 : abandonner un objectif. Il reste dans les objectifs passés."""
    objective = await get_own(objective_id, user_id)
    objective.abandoned = True
    return await crud.save(objective)


def _log_value(log: ExerciseLog, target: ObjectiveMetric) -> float:
    if target.unit == SESSIONS_UNIT:
        return 1
    return sum(m.value for m in log.metrics if m.name == target.name and m.unit == target.unit)


async def with_progress(objective: Objective, today: date | None = None) -> ObjectiveOut:
    """Avancement sur les séances de la période (RG6), état (RG7) et projection au rythme actuel (B27, B28)."""
    today = today or date.today()
    logs = await crud.logs_in_period(objective)
    if objective.type == "une_fois":
        return _once_progress(objective, logs, today)
    progress = [
        MetricProgress(**target.model_dump(), current_value=sum(_log_value(log, target) for log in logs))
        for target in objective.metrics
    ]
    ratios = [min(p.current_value / p.target_value, 1) for p in progress] or [0]
    # Chaque métrique pèse autant : 2 métriques à 50 % chacune donnent 50 %
    average = sum(ratios) / len(ratios)
    reached = min(ratios) >= 1

    if objective.abandoned:
        status = "abandonne"
    elif reached:
        status = "atteint"  # RG7 : dès la cible franchie
    elif today > objective.end_date:
        status = "echoue"  # RG7 : à la date de fin sinon
    else:
        status = "en_cours"

    projected, late = None, False
    if status == "en_cours" and today >= objective.start_date:
        # Rythme moyen par jour depuis le début ; l'objectif est atteint quand la dernière cible l'est
        days = (today - objective.start_date).days + 1
        dates = []
        for p in progress:
            if p.current_value >= p.target_value:
                continue
            rate = p.current_value / days
            if rate <= 0:
                dates = None
                break
            dates.append(today + timedelta(days=math.ceil((p.target_value - p.current_value) / rate)))
        if dates:
            projected = max(dates)
        late = projected is None or projected > objective.end_date

    # Courbe : valeur cumulée pour une seule métrique, avancement global en % pour plusieurs
    points, totals = [], [0.0] * len(objective.metrics)
    for log in logs:
        totals = [t + _log_value(log, target) for t, target in zip(totals, objective.metrics)]
        if len(totals) == 1:
            value = totals[0]
        else:
            value = sum(min(t / m.target_value, 1) for t, m in zip(totals, objective.metrics)) / len(totals) * 100
        points.append(ProgressPoint(date=log.date.date(), value=round(value, 2)))

    # Cible du jour : cible x jours écoulés / nombre de jours de l'objectif, et écart avec le réel (B27, B28)
    total_days = max((objective.end_date - objective.start_date).days + 1, 1)
    elapsed_days = min(max((today - objective.start_date).days + 1, 0), total_days)
    day_targets = []
    for p in progress:
        expected = p.target_value * elapsed_days / total_days
        day_targets.append(
            DayTarget(name=p.name, unit=p.unit, day_target=round(expected, 2), gap=round(p.current_value - expected, 2))
        )

    return ObjectiveOut(
        **objective.model_dump(exclude={"abandoned"}),
        status=status,
        progress=math.floor(average * 100 + 1e-9),
        progress_by_metric=progress,
        sessions_count=len(logs),
        projected_date=projected,
        late=late,
        points=points,
        day_targets=day_targets,
    )


def _session_value(log: ExerciseLog, target: ObjectiveMetric) -> float | None:
    """Valeur d'une cible dans une séance ; vide si la séance ne l'a pas saisie."""
    values = [m.value for m in log.metrics if m.name == target.name and m.unit == target.unit]
    return sum(values) if values else None


def _hit(value: float | None, target: ObjectiveMetric) -> bool:
    if value is None:
        return False
    return value >= target.target_value if target.direction == "min" else value <= target.target_value


def _ratio(value: float | None, target: ObjectiveMetric) -> float:
    """Part de la cible atteinte dans cette séance, de 0 à 1 (une durée plus courte vaut mieux)."""
    if not value:
        return 0
    ratio = value / target.target_value if target.direction == "min" else target.target_value / value
    return min(ratio, 1)


def _once_progress(objective: Objective, logs: list[ExerciseLog], today: date) -> ObjectiveOut:
    """Objectif en une fois : atteint dès qu'une séance réussit toutes les cibles ; l'avancement est la meilleure séance."""
    results = []
    for log in logs:
        values = [_session_value(log, target) for target in objective.metrics]
        hits = [_hit(value, target) for value, target in zip(values, objective.metrics)]
        score = sum(_ratio(value, target) for value, target in zip(values, objective.metrics)) / len(values)
        results.append((score, SessionResult(date=log.date.date(), values=values, hits=hits, reached=all(hits))))

    # La meilleure séance : la plus proche de toutes les cibles (la plus ancienne si égalité)
    best = max(results, key=lambda result: result[0], default=None)
    progress = []
    for i, target in enumerate(objective.metrics):
        value = best[1].values[i] if best else None
        gap = None if value is None else max(
            target.target_value - value if target.direction == "min" else value - target.target_value, 0
        )
        progress.append(
            MetricProgress(
                **target.model_dump(),
                current_value=value or 0,
                reached=bool(best and best[1].hits[i]),
                missing=round(gap, 4) if gap is not None else None,
            )
        )

    reached = any(result.reached for _, result in results)
    if objective.abandoned:
        status = "abandonne"
    elif reached:
        status = "atteint"
    elif today > objective.end_date:
        status = "echoue"
    else:
        status = "en_cours"

    return ObjectiveOut(
        **objective.model_dump(exclude={"abandoned"}),
        status=status,
        progress=100 if reached else math.floor((best[0] if best else 0) * 100 + 1e-9),
        progress_by_metric=progress,
        sessions_count=len(logs),
        sessions=[result for _, result in results],
    )
