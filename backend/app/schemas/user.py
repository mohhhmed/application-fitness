"""Schémas Pydantic d'entrée/sortie pour les utilisateurs."""

from beanie import PydanticObjectId
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import Role


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: PydanticObjectId
    email: EmailStr
    role: Role
    is_active: bool


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserUpdate(BaseModel):
    """Champs modifiables par l'utilisateur sur son propre profil."""

    email: EmailStr | None = None


class AdminUserUpdate(BaseModel):
    """Champs modifiables par un admin sur n'importe quel compte."""

    role: Role | None = None
    is_active: bool | None = None
