"""Schémas Pydantic d'entrée/sortie pour les utilisateurs."""

from beanie import PydanticObjectId
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.user import Role


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: PydanticObjectId
    email: EmailStr
    first_name: str | None = None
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

    email: EmailStr | None = None


class AdminUserUpdate(BaseModel):
    """Champs modifiables par un admin sur n'importe quel compte."""

    role: Role | None = None
    is_active: bool | None = None
    archived: bool | None = None
