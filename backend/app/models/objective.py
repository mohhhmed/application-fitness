from datetime import date
from typing import Literal

from beanie import Document, PydanticObjectId
from pydantic import BaseModel, model_validator


# Cumulé : les séances de la période s'additionnent. En une fois : toute la cible dans une seule séance.
ObjectiveType = Literal["cumule", "une_fois"]
# Sens d'une cible « en une fois » : minimum (distance, charge) ou maximum (durée, allure)
Direction = Literal["min", "max"]


class ObjectiveMetric(BaseModel):
    """Une cible à atteindre. Ex. 100 « km »."""

    name: str
    target_value: float
    unit: str
    direction: Direction = "min"  # ne compte que pour un objectif en une fois


class Objective(Document):
    """Un objectif d'un utilisateur sur une activité. Collection « objectives »."""

    user_id: PydanticObjectId
    activity_id: PydanticObjectId
    name: str
    description: str | None = None
    start_date: date
    end_date: date
    type: ObjectiveType = "cumule"  # les objectifs existants sont cumulés
    metrics: list[ObjectiveMetric] = []
    abandoned: bool = False  # B23 : abandonné, il ne compte plus pour RG4 ni RG5

    @model_validator(mode="after")
    def end_after_start(self) -> "Objective":
        """RG3 : la date de fin doit être strictement après la date de début."""
        if self.end_date <= self.start_date:
            raise ValueError("La date de fin doit être postérieure à la date de début.")
        return self

    class Settings:
        name = "objectives"
        indexes = ["user_id"]
