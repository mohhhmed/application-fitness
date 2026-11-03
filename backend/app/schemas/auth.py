"""Schémas Pydantic pour l'authentification."""

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.user import check_password_rules


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=1)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("password")
    @classmethod
    def password_must_contain_digit(cls, value: str) -> str:
        return check_password_rules(value)


class MessageOut(BaseModel):
    detail: str
