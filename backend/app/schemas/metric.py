from typing import Annotated

from beanie import PydanticObjectId
from pydantic import BaseModel, Field, StringConstraints

from app.models.metric import MetricKind


class MetricRead(BaseModel):
    """Une métrique du catalogue, telle que l'API la renvoie."""

    id: PydanticObjectId
    name: str
    unit: str
    kind: MetricKind
    unit_locked: bool = False  # RG9 : renseigné par GET /metrics, vrai dès qu'une séance utilise la métrique
    user_id: PydanticObjectId | None = None  # renseigné pour une métrique personnelle, vide pour le catalogue


class MetricCreate(BaseModel):
    """Une métrique personnelle à créer."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
    unit: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]
    kind: MetricKind = "number"


class MetricUnitUpdate(BaseModel):
    """Nouvelle unité d'une métrique (refusée par RG9 si des séances l'utilisent)."""

    unit: str = Field(min_length=1)


class TrackedMetricsUpdate(BaseModel):
    """Les métriques choisies pour une activité, dans l'ordre d'affichage."""

    metric_ids: list[PydanticObjectId]
