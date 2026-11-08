"""Authentification (B1) : inscription, connexion, refresh, déconnexion et rôles (RG1)."""

import uuid
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.refresh_token import RefreshToken
from app.models.user import User

PASSWORD = "Motdepasse123"


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


@pytest.fixture
def email(client: TestClient) -> Iterator[str]:
    """Une adresse neuve ; le compte et ses jetons sont supprimés après le test."""
    address = f"auth-{uuid.uuid4().hex}@example.com"
    yield address

    async def cleanup() -> None:
        user = await User.find_one(User.email == address)
        if user is not None:
            await RefreshToken.find(RefreshToken.user_id == user.id).delete()
            await user.delete()

    client.portal.call(cleanup)


def register(client: TestClient, email: str, **changes):
    body = {"email": email, "first_name": "Léa", "password": PASSWORD, "health_data_consent": True, **changes}
    return client.post("/auth/register", json=body)


def login(client: TestClient, email: str, password: str = PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def test_register_then_login_gives_tokens(client: TestClient, email: str) -> None:
    response = register(client, email)
    assert response.status_code == 201
    assert response.json()["role"] == "sportif"
    assert "hashed_password" not in response.json()

    tokens = login(client, email).json()
    me = client.get("/users/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert me.json()["email"] == email


def test_password_is_hashed(client: TestClient, email: str) -> None:
    register(client, email)
    user = client.portal.call(User.find_one, User.email == email)
    assert user.hashed_password != PASSWORD


def test_register_requires_consent_and_strong_password(client: TestClient, email: str) -> None:
    assert register(client, email, health_data_consent=False).status_code == 422
    assert register(client, email, password="court1").status_code == 422
    assert register(client, email, password="sanschiffreaucun").status_code == 422


def test_register_twice_is_refused(client: TestClient, email: str) -> None:
    register(client, email)
    assert register(client, email).status_code == 409


def test_login_error_is_generic(client: TestClient, email: str) -> None:
    register(client, email)
    wrong_password = login(client, email, "Mauvais12345")
    unknown_email = login(client, f"inconnu-{email}")
    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()  # on ne révèle pas si l'e-mail existe


def test_disabled_account_cannot_login(client: TestClient, email: str) -> None:
    register(client, email)

    async def disable() -> None:
        user = await User.find_one(User.email == email)
        user.is_active = False
        await user.save()

    client.portal.call(disable)
    assert login(client, email).status_code == 403


def test_refresh_rotates_and_logout_revokes(client: TestClient, email: str) -> None:
    register(client, email)
    first = login(client, email).json()

    second = client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert second.status_code == 200
    # L'ancien refresh token ne sert qu'une fois
    assert client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]}).status_code == 401

    refresh = second.json()["refresh_token"]
    assert client.post("/auth/logout", json={"refresh_token": refresh}).status_code == 204
    assert client.post("/auth/refresh", json={"refresh_token": refresh}).status_code == 401


def test_routes_require_a_valid_token(client: TestClient) -> None:
    assert client.get("/users/me").status_code == 401
    assert client.get("/users/me", headers={"Authorization": "Bearer faux"}).status_code == 401
    assert client.get("/objectives").status_code == 401
    assert client.get("/exercise-logs").status_code == 401


def test_sportif_cannot_reach_admin_routes(client: TestClient, email: str) -> None:  # RG1
    register(client, email)
    token = login(client, email).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/admin/users", headers=headers).status_code == 403
    assert client.get("/admin/stats", headers=headers).status_code == 403
