from datetime import date, datetime, timezone
from typing import Literal

from beanie import Document, Indexed
from pydantic import EmailStr, Field


class User(Document):
    """Un compte : sportif ou administrateur. Collection « users »."""

    first_name: str
    last_name: str
    email: Indexed(EmailStr, unique=True)  # type: ignore[valid-type]  # deux comptes ne peuvent pas avoir le même e-mail
    password_hash: str  # empreinte du mot de passe, jamais le mot de passe lui-même (voir app/security.py)
    role: Literal["athlete", "admin"] = "athlete"
    is_active: bool = True  # False = compte désactivé par un administrateur

    # Profil sportif (facultatif, modifiable à tout moment)
    birth_date: date | None = None
    sex: str | None = None
    height: float | None = None  # en cm
    weight: float | None = None  # en kg
    # Niveau sportif de la personne (ex. "beginner", "intermediate", "advanced").
    # Facultatif : les valeurs exactes restent à définir par l'équipe.
    level: str | None = None

    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "users"
