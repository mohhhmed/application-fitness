from beanie import PydanticObjectId
from fastapi import APIRouter, Depends

from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.metric import MetricCreate, MetricRead, MetricUnitUpdate, TrackedMetricsUpdate
from app.services import metric as service

router = APIRouter(tags=["metrics"])


@router.get("/metrics", response_model=list[MetricRead])
async def list_metrics(current_user: User = Depends(get_current_user)) -> list[MetricRead]:
    """Catalogue des métriques (distance, durée, répétitions, charge, allure…) avec leur unité, plus les siennes."""
    used = await service.used_metric_names()
    return [
        MetricRead(**metric.model_dump(), unit_locked=metric.name in used)
        for metric in await service.list_metrics(current_user.id)
    ]


@router.post("/metrics", response_model=MetricRead, status_code=201)
async def create_metric(data: MetricCreate, current_user: User = Depends(get_current_user)) -> MetricRead:
    """Crée une métrique personnelle (nom, unité). 409 si le nom existe déjà."""
    metric = await service.create_metric(current_user.id, data)
    return MetricRead(**metric.model_dump())


@router.patch("/metrics/{metric_id}", response_model=MetricRead)
async def change_unit(
    metric_id: PydanticObjectId,
    data: MetricUnitUpdate,
    current_user: User = Depends(get_current_user),
) -> MetricRead:
    """Change l'unité d'une métrique : catalogue (administrateur) ou personnelle (son créateur). 409 si utilisée (RG9)."""
    metric = await service.change_unit(current_user, metric_id, data.unit)
    return MetricRead(**metric.model_dump())


@router.get("/activities/{activity_id}/metrics", response_model=list[MetricRead])
async def get_tracked_metrics(
    activity_id: PydanticObjectId,
    current_user: User = Depends(get_current_user),
) -> list[MetricRead]:
    """Métriques suivies par l'utilisateur pour cette activité : les champs du formulaire de séance."""
    metrics = await service.get_tracked_metrics(current_user.id, activity_id)
    return [MetricRead(**metric.model_dump()) for metric in metrics]


@router.put("/activities/{activity_id}/metrics", response_model=list[MetricRead])
async def set_tracked_metrics(
    activity_id: PydanticObjectId,
    data: TrackedMetricsUpdate,
    current_user: User = Depends(get_current_user),
) -> list[MetricRead]:
    """Choisit les métriques suivies pour cette activité, dans l'ordre d'affichage."""
    metrics = await service.set_tracked_metrics(current_user.id, activity_id, data.metric_ids)
    return [MetricRead(**metric.model_dump()) for metric in metrics]
