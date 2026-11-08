"""Schémas Pydantic d'entrée/sortie pour les utilisateurs."""

from datetime import date

from beanie import PydanticObjectId
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.user import Role


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: PydanticObjectId
    email: EmailStr
    first_name: str | None = None
    birth_date: date | None = None
    sex: str | None = None
    height: float | None = None
    weight: float | None = None
    level: str | None = None
    chosen_activity_ids: list[PydanticObjectId] = []
    role: Role
    is_active: bool


def check_password_rules(value: str) -> str:
    """Règle commune (inscription, réinitialisation) : la longueur est contrôlée par Field."""
    if not any(c.isdigit() for c in value):
        raise ValueError("Le mot de passe doit contenir au moins un chiffre")
    return value


class RegisterRequest(BaseModel):
    email: EmailStr
    first_name: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=10, max_length=128)
    health_data_consent: bool

    @field_validator("password")
    @classmethod
    def password_must_contain_digit(cls, value: str) -> str:
        return check_password_rules(value)

    @field_validator("health_data_consent")
    @classmethod
    def consent_must_be_given(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("Le consentement aux données de santé est obligatoire")
        return value


class UserUpdate(BaseModel):
    """Champs modifiables par l'utilisateur sur son propre profil."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr | None = None
    birth_date: date | None = None
    sex: str | None = Field(default=None, min_length=1, max_length=30)
    height: float | None = Field(default=None, ge=30, le=300, allow_inf_nan=False, description="Taille en cm")
    weight: float | None = Field(default=None, ge=1, le=700, allow_inf_nan=False, description="Poids en kg")
    level: str | None = Field(default=None, min_length=1, max_length=50)
    chosen_activity_ids: list[PydanticObjectId] | None = Field(default=None, max_length=50)

    @field_validator("birth_date")
    @classmethod
    def validate_birth_date(cls, value: date | None) -> date | None:
        if value is None:
            return value
        today = date.today()
        age = today.year - value.year - ((today.month, today.day) < (value.month, value.day))
        if value > today or age > 120:
            raise ValueError("La date de naissance doit être passée et correspondre à un âge de 120 ans maximum")
        return value

    @field_validator("email")
    @classmethod
    def email_cannot_be_cleared(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("L'adresse e-mail ne peut pas être vide")
        return value


class PasswordChangeRequest(BaseModel):
    """Changement de mot de passe : l'ancien est requis pour confirmer."""

    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def password_must_contain_digit(cls, value: str) -> str:
        return check_password_rules(value)


class AccountDeleteRequest(BaseModel):
    """Archivage de son propre compte : le mot de passe confirme l'action."""

    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=1, max_length=128)


class AdminUserUpdate(BaseModel):
    """Champs modifiables par un admin sur n'importe quel compte."""

    role: Role | None = None
    is_active: bool | None = None
    archived: bool | None = None
