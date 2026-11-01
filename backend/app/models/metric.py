from typing import Literal

from beanie import Document, Indexed, PydanticObjectId
from pymongo import IndexModel

# Format de saisie d'une valeur, contrôlé par services/metric.py :
#   "number"   : nombre positif, ex. 8.2
#   "integer"  : nombre entier positif, ex. 12
#   "duration" : « h:mm:ss » ou « mm:ss », ex. "1:05:30", converti dans l'unité (s, min ou h)
#   "pace"     : « m:ss » par unité de distance, ex. "5:30" pour 5:30 /km, converti en minutes
MetricKind = Literal["number", "integer", "duration", "pace"]


class Metric(Document):
    """Une métrique du catalogue (B9) : ce qu'on peut mesurer pendant une séance. Collection « metrics »."""

    name: Indexed(str, unique=True)  # type: ignore[valid-type]  # les séances retrouvent la métrique par son nom
    unit: str  # RG9 : ne change plus dès qu'une séance contient une valeur de cette métrique
    kind: MetricKind = "number"

    class Settings:
        name = "metrics"


class TrackedMetrics(Document):
    """Les métriques qu'un utilisateur suit pour une activité (B9). Collection « tracked_metrics »."""

    user_id: PydanticObjectId
    activity_id: PydanticObjectId
    metric_ids: list[PydanticObjectId] = []  # dans l'ordre d'affichage du formulaire de séance

    class Settings:
        name = "tracked_metrics"
        # un seul choix de métriques par utilisateur et par activité
        indexes = [IndexModel([("user_id", 1), ("activity_id", 1)], unique=True)]
