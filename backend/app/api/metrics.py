from beanie import PydanticObjectId
from fastapi import APIRouter, Depends

from app.core.deps import get_current_user, require_admin
from app.models.user import User
from app.schemas.metric import MetricRead, MetricUnitUpdate, TrackedMetricsUpdate
from app.services import metric as service

router = APIRouter(tags=["metrics"])


@router.get("/metrics", response_model=list[MetricRead])
async def list_metrics(current_user: User = Depends(get_current_user)) -> list[MetricRead]:
    """Catalogue des métriques (distance, durée, répétitions, charge, allure…) avec leur unité."""
    return [MetricRead(**metric.model_dump()) for metric in await service.list_metrics()]


@router.patch("/metrics/{metric_id}", response_model=MetricRead)
async def change_unit(
    metric_id: PydanticObjectId,
    data: MetricUnitUpdate,
    admin: User = Depends(require_admin),
) -> MetricRead:
    """Change l'unité d'une métrique du catalogue (administrateur). 409 si des séances l'utilisent déjà (RG9)."""
    metric = await service.change_unit(metric_id, data.unit)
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
