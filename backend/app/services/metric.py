from beanie import PydanticObjectId
from fastapi import HTTPException

from app.crud import metric as crud
from app.models import Metric, RecordedMetric, SportActivity, TrackedMetrics
from app.models.user import Role, User
from app.schemas.metric import MetricCreate

# Unités possibles d'une métrique de type « duration », en secondes
DURATION_UNITS = {"s": 1, "min": 60, "h": 3600}

# Bornes plausibles (valeurs aberrantes refusées) : une séance dure au plus 24 h,
# une allure se situe entre 0,5 et 60 minutes par unité de distance (ex. min/km)
MAX_DURATION_SECONDS = 24 * 3600
PACE_RANGE = (0.5, 60)


# ---------------------------------------------------------------------------
# Catalogue
# ---------------------------------------------------------------------------


async def list_metrics(user_id: PydanticObjectId) -> list[Metric]:
    return await crud.list_for_user(user_id)


async def used_metric_names() -> set[str]:
    """Noms des métriques dont l'unité est figée par des séances (RG9)."""
    return await crud.used_names()


async def create_metric(user_id: PydanticObjectId, data: MetricCreate) -> Metric:
    """Crée une métrique personnelle. Son nom doit être libre, même parmi celles du catalogue."""
    _check_unit(data.kind, data.unit)
    if await crud.get_by_names([data.name]):
        raise HTTPException(status_code=409, detail=f"La métrique « {data.name} » existe déjà.")
    return await crud.save(Metric(name=data.name, unit=data.unit, kind=data.kind, user_id=user_id))


async def get_metric(metric_id: PydanticObjectId) -> Metric:
    metric = await crud.get(metric_id)
    if not metric:
        raise HTTPException(status_code=404, detail="Métrique introuvable.")
    return metric


async def change_unit(user: User, metric_id: PydanticObjectId, unit: str) -> Metric:
    """RG9 : l'unité d'une métrique ne change plus une fois des valeurs saisies.

    Le catalogue est réservé aux administrateurs ; une métrique personnelle à son créateur.
    """
    metric = await get_metric(metric_id)
    if metric.user_id is None and user.role != Role.ADMIN:
        raise HTTPException(status_code=403, detail="Accès réservé aux administrateurs")
    if metric.user_id is not None and metric.user_id != user.id:
        raise HTTPException(status_code=404, detail="Métrique introuvable.")
    if unit == metric.unit:
        return metric
    _check_unit(metric.kind, unit)
    if await crud.is_used(metric):
        raise HTTPException(
            status_code=409,
            detail=f"L'unité de « {metric.name} » ne peut plus être modifiée : "
            f"des séances l'utilisent déjà en {metric.unit}.",
        )
    metric.unit = unit
    return await crud.save(metric)


def _check_unit(kind: str, unit: str) -> None:
    """Une durée ou une allure est convertie dans son unité : seules certaines unités ont un sens."""
    if kind == "duration" and unit not in DURATION_UNITS:
        raise HTTPException(status_code=422, detail="Une durée s'exprime en s, min ou h.")
    if kind == "pace" and not unit.startswith("min/"):
        raise HTTPException(status_code=422, detail="Une allure s'exprime en min par distance, ex. min/km.")


# ---------------------------------------------------------------------------
# Métriques suivies par activité (B9)
# ---------------------------------------------------------------------------


async def _get_activity(user_id: PydanticObjectId, activity_id: PydanticObjectId) -> SportActivity:
    """Une activité du catalogue ou une activité personnelle de l'utilisateur, non archivée (RG8)."""
    activity = await crud.get_activity(activity_id)
    if not activity or activity.is_archived or activity.user_id not in (None, user_id):
        raise HTTPException(status_code=404, detail="Activité introuvable.")
    return activity


async def get_tracked_metrics(user_id: PydanticObjectId, activity_id: PydanticObjectId) -> list[Metric]:
    """Les métriques que l'utilisateur suit pour cette activité, dans l'ordre choisi."""
    await _get_activity(user_id, activity_id)
    tracked = await crud.get_tracked(user_id, activity_id)
    if not tracked:
        return []
    metrics = {metric.id: metric for metric in await crud.get_many(tracked.metric_ids)}
    return [metrics[metric_id] for metric_id in tracked.metric_ids if metric_id in metrics]


async def set_tracked_metrics(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
    metric_ids: list[PydanticObjectId],
) -> list[Metric]:
    """Remplace les métriques suivies pour cette activité. Une liste vide n'en suit aucune."""
    await _get_activity(user_id, activity_id)
    metric_ids = list(dict.fromkeys(metric_ids))  # sans doublon, en gardant l'ordre
    metrics = await crud.get_many(metric_ids)
    if len(metrics) != len(metric_ids) or any(metric.user_id not in (None, user_id) for metric in metrics):
        raise HTTPException(status_code=404, detail="Métrique introuvable.")

    tracked = await crud.get_tracked(user_id, activity_id) or TrackedMetrics(user_id=user_id, activity_id=activity_id)
    tracked.metric_ids = metric_ids
    await crud.save_tracked(tracked)
    return await get_tracked_metrics(user_id, activity_id)


# ---------------------------------------------------------------------------
# Valeurs saisies dans une séance (B13)
# ---------------------------------------------------------------------------


async def check_recorded_metrics(recorded: list[RecordedMetric]) -> None:
    """Vérifie les métriques d'une séance reçues sous la forme { name, value, unit }.

    Chaque métrique doit exister dans le catalogue, avec la même unité (RG9), et sa valeur doit
    être un nombre positif, plausible pour une durée ou une allure. Le format h:mm:ss ou m:ss est
    saisi côté mobile, qui envoie un nombre (minutes décimales) : l'API ne reçoit que des nombres.
    Sans objectif actif, aucune métrique n'est obligatoire (RG5, B21).
    """
    names = [item.name for item in recorded]
    if len(set(names)) != len(names):
        raise HTTPException(status_code=422, detail="Une métrique ne peut être saisie qu'une fois par séance.")

    catalog = {metric.name: metric for metric in await crud.get_by_names(names)}
    for item in recorded:
        metric = catalog.get(item.name)
        if not metric:
            raise HTTPException(status_code=422, detail=f"Métrique inconnue : « {item.name} ».")
        if item.unit != metric.unit:
            raise HTTPException(
                status_code=409,
                detail=f"« {metric.name} » s'exprime en {metric.unit} (et non en {item.unit}).",
            )
        if not item.value > 0:  # refuse aussi NaN
            raise _invalid(metric, "la valeur doit être positive")
        if metric.kind == "integer" and not item.value.is_integer():
            raise _invalid(metric, "nombre entier attendu")
        if metric.kind == "duration" and item.value * DURATION_UNITS[metric.unit] > MAX_DURATION_SECONDS:
            raise _invalid(metric, "une durée ne peut pas dépasser 24 h")
        if metric.kind == "pace" and not PACE_RANGE[0] <= item.value <= PACE_RANGE[1]:
            raise _invalid(metric, "allure aberrante : entre 0,5 et 60 min par unité de distance attendue")


def _invalid(metric: Metric, reason: str) -> HTTPException:
    return HTTPException(status_code=422, detail=f"« {metric.name} » : {reason}.")
