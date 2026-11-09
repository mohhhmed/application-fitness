from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel


class ActivityFrequency(Document):
    """Fréquence hebdomadaire cible d'un utilisateur pour une activité."""

    user_id: PydanticObjectId
    activity_id: PydanticObjectId
    target_per_week: int = Field(gt=0)

    class Settings:
        name = "activity_frequencies"
        indexes = [
            IndexModel(
                [("user_id", 1), ("activity_id", 1)],
                unique=True,
            )
        ]