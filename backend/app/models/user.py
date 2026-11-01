"""Document MongoDB représentant un utilisateur (sportif ou admin)."""

from datetime import datetime, timezone
from enum import StrEnum

from beanie import Document
from pydantic import EmailStr, Field


class Role(StrEnum):
    SPORTIF = "sportif"
    ADMIN = "admin"


class User(Document):
    email: EmailStr
    first_name: str = ""
    hashed_password: str
    health_data_consent: bool = False
    role: Role = Role.SPORTIF
    is_active: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "users"
        indexes = ["email"]
