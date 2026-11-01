from datetime import datetime, timezone

from beanie import PydanticObjectId
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator


class RecordedMetricIn(BaseModel):
    name: str
    value: float
    unit: str


class ExerciseLogIn(BaseModel):
    """Une séance envoyée par le formulaire (création ou modification)."""

    activity_id: PydanticObjectId
    date: AwareDatetime
    difficulty: int = Field(ge=1, le=3)  # ressenti : 1 Facile, 2 Correct, 3 Difficile
    note: str | None = None
    metrics: list[RecordedMetricIn] = []

    @field_validator("date")
    @classmethod
    def no_future(cls, value: datetime) -> datetime:  # RG2
        if value > datetime.now(timezone.utc):
            raise ValueError("Une séance ne peut pas être datée dans le futur.")
        return value


class ExerciseLogOut(BaseModel):
    """Une séance renvoyée par l'API. L'identifiant est exposé sous « _id », comme dans MongoDB."""

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: PydanticObjectId = Field(serialization_alias="_id")
    user_id: PydanticObjectId
    activity_id: PydanticObjectId
    date: AwareDatetime
    difficulty: int | None = None
    note: str | None = None
    metrics: list[RecordedMetricIn] = []
