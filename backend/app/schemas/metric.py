from beanie import PydanticObjectId
from pydantic import BaseModel, Field

from app.models.metric import MetricKind


class MetricRead(BaseModel):
    """Une métrique du catalogue, telle que l'API la renvoie."""

    id: PydanticObjectId
    name: str
    unit: str
    kind: MetricKind


class MetricUnitUpdate(BaseModel):
    """Nouvelle unité d'une métrique (refusée par RG9 si des séances l'utilisent)."""

    unit: str = Field(min_length=1)


class TrackedMetricsUpdate(BaseModel):
    """Les métriques choisies pour une activité, dans l'ordre d'affichage."""

    metric_ids: list[PydanticObjectId]


class MetricValueIn(BaseModel):
    """Une valeur saisie dans le formulaire de séance.

    À utiliser dans le schéma de création d'une séance (carte 7), à la place de RecordedMetric :
    le nom et l'unité viennent du catalogue, pas du client.
    """

    metric_id: PydanticObjectId
    # Un nombre (8.2), ou un texte : « 8,2 », une durée « 1:05:30 » ou une allure « 5:30 »
    value: float | str
