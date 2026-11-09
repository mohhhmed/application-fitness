from beanie import PydanticObjectId
from pydantic import BaseModel, Field


class ActivityFrequencyIn(BaseModel):
    """Fréquence hebdomadaire cible envoyée par l'utilisateur."""

    activity_id: PydanticObjectId
    target_per_week: int = Field(gt=0)


class ActivityFrequencyOut(BaseModel):
    """Fréquence hebdomadaire cible renvoyée par l'API."""

    id: PydanticObjectId
    activity_id: PydanticObjectId
    target_per_week: int