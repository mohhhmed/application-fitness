from datetime import date

from beanie import PydanticObjectId
from pydantic import BaseModel, Field, model_validator

from app.models.objective import ObjectiveMetric


class ObjectiveMetricIn(BaseModel):
    """Une cible choisie librement (B18). Ex. 100 « km » de « Distance »."""

    name: str = Field(min_length=1, max_length=50)
    target_value: float = Field(gt=0, allow_inf_nan=False)
    unit: str = Field(min_length=1, max_length=20)


class ObjectiveIn(BaseModel):
    """Un objectif envoyé par le formulaire (création ou modification)."""

    activity_id: PydanticObjectId
    name: str | None = Field(default=None, max_length=100)  # généré si vide : « Course · 100 km »
    description: str | None = Field(default=None, max_length=500)
    start_date: date
    end_date: date
    metrics: list[ObjectiveMetricIn] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def end_after_start(self) -> "ObjectiveIn":
        """RG3 : la date de fin doit être strictement après la date de début."""
        if self.end_date <= self.start_date:
            raise ValueError("La date de fin doit être postérieure à la date de début.")
        return self


class ObjectiveRead(BaseModel):
    """Un objectif actif, pour le bandeau du formulaire de séance."""

    id: PydanticObjectId
    name: str
    start_date: date
    end_date: date
    metrics: list[ObjectiveMetric]


class ObjectiveOut(BaseModel):
    """Un objectif renvoyé par l'API."""

    id: PydanticObjectId
    activity_id: PydanticObjectId
    name: str
    description: str | None = None
    start_date: date
    end_date: date
    metrics: list[ObjectiveMetric]
