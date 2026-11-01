from datetime import datetime, timezone

from beanie import Document, PydanticObjectId
from pydantic import BaseModel, field_validator


class RecordedMetric(BaseModel):
    """Une valeur mesurée pendant une séance. Entièrement libre : ex. 8.2 « km », 42 « min », 9000 « pas »."""

    name: str
    value: float
    unit: str


class ExerciseLog(Document):
    """Une séance enregistrée par un utilisateur. Collection « exercise_logs »."""

    user_id: PydanticObjectId
    activity_id: PydanticObjectId  # une séance est toujours liée à une activité
    date: datetime
    difficulty: int | None = None  # ressenti : 1 = Facile, 2 = Correct, 3 = Difficile
    note: str | None = None  # commentaire
    metrics: list[RecordedMetric] = []

    @field_validator("date")
    @classmethod
    def date_not_in_future(cls, value: datetime) -> datetime:
        """RG2 : une séance ne peut pas être datée dans le futur."""
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        if value > datetime.now(timezone.utc):
            raise ValueError("Une séance ne peut pas être datée dans le futur.")
        return value

    class Settings:
        name = "exercise_logs"
        indexes = [[("user_id", 1), ("date", -1)]]  # pour afficher vite le journal d'un utilisateur
