"""Tests unitaires du hachage des mots de passe et des jetons JWT."""

import jwt
import pytest

from app.config import settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)


def test_password_is_hashed_and_verified() -> None:
    hashed = hash_password("motdepasse123")
    assert hashed != "motdepasse123"
    assert verify_password("motdepasse123", hashed)
    assert not verify_password("autre", hashed)


def test_access_token_roundtrip() -> None:
    token = create_access_token("abc123", "sportif")
    payload = decode_access_token(token)
    assert payload["sub"] == "abc123"
    assert payload["role"] == "sportif"
    assert "exp" in payload


def test_expired_token_rejected() -> None:
    settings.access_token_expire_minutes = -1
    try:
        token = create_access_token("abc", "sportif")
        with pytest.raises(jwt.PyJWTError):
            decode_access_token(token)
    finally:
        settings.access_token_expire_minutes = 15


def test_refresh_token_is_opaque_and_hashed() -> None:
    token = generate_refresh_token()
    assert len(token) > 32
    assert hash_refresh_token(token) != token
    assert hash_refresh_token(token) == hash_refresh_token(token)
