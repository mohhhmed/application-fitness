from datetime import date, datetime, timezone
from enum import StrEnum

from beanie import Document, Indexed, PydanticObjectId
from pydantic import EmailStr, Field


class Role(StrEnum):
    SPORTIF = "sportif"
    ADMIN = "admin"


class User(Document):
    """Un compte : sportif ou administrateur. Collection « users »."""

    first_name: str | None = None
    last_name: str | None = None
    email: Indexed(EmailStr, unique=True)
    hashed_password: str
    health_data_consent: bool = False
    role: Role = Role.SPORTIF
    is_active: bool = True
    archived_at: datetime | None = None

    # Profil sportif
    birth_date: date | None = None
    sex: str | None = None
    height: float | None = None
    weight: float | None = None
    level: str | None = None

    # Activités du catalogue que l'utilisateur a cochées (« Mes activités »)
    chosen_activity_ids: list[PydanticObjectId] = Field(default_factory=list)

    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "users"
