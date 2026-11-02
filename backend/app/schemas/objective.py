from datetime import date

from beanie import PydanticObjectId
from pydantic import BaseModel

from app.models.objective import ObjectiveMetric


class ObjectiveRead(BaseModel):
    """Un objectif actif, pour le bandeau du formulaire de séance."""

    id: PydanticObjectId
    name: str
    start_date: date
    end_date: date
    metrics: list[ObjectiveMetric]
