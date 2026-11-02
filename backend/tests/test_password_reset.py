"""Carte B4 : mot de passe oublié (demande de lien) et réinitialisation."""

import uuid
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.security import hash_refresh_token
from app.main import app
from app.models import PasswordResetToken, RefreshToken, User
from app.routers import auth

PASSWORD = "ancien12345"
NEW_PASSWORD = "nouveau12345"


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def sent_links(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Remplace l'envoi du lien : on récupère les liens au lieu de les écrire dans les logs."""
    links: list[str] = []
    monkeypatch.setattr(auth, "send_reset_link", lambda email, link: links.append(link))
    return links


@pytest.fixture
def email(client: TestClient) -> Iterator[str]:
    """Crée un compte neuf, puis le supprime avec ses jetons à la fin du test."""
    address = f"reset-{uuid.uuid4().hex[:8]}@example.com"
    response = client.post("/auth/register", json={
        "email": address, "first_name": "Test", "password": PASSWORD, "health_data_consent": True,
    })
    assert response.status_code == 201
    yield address

    async def cleanup() -> None:
        user = await User.find_one(User.email == address)
        if user is not None:
            await PasswordResetToken.find(PasswordResetToken.user_id == user.id).delete()
            await RefreshToken.find(RefreshToken.user_id == user.id).delete()
            await user.delete()

    client.portal.call(cleanup)


def token_from(link: str) -> str:
    return parse_qs(urlparse(link).query)["token"][0]


def request_link(client: TestClient, email: str, sent_links: list[str]) -> str:
    assert client.post("/auth/forgot-password", json={"email": email}).status_code == 202
    return token_from(sent_links[-1])


def login(client: TestClient, email: str, password: str) -> int:
    return client.post("/auth/login", json={"email": email, "password": password}).status_code


# ---------------------------------------------------------------------------
# Demande de lien
# ---------------------------------------------------------------------------


def test_same_response_for_existing_and_unknown_account(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    known = client.post("/auth/forgot-password", json={"email": email})
    unknown = client.post("/auth/forgot-password", json={"email": "inconnu-b4@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    # Un seul lien envoyé : celui du compte existant
    assert len(sent_links) == 1


def test_link_contains_token_and_is_stored_hashed(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    token = request_link(client, email, sent_links)
    assert sent_links[-1].startswith(settings.password_reset_url)

    async def stored(value: str) -> PasswordResetToken | None:
        return await PasswordResetToken.find_one(PasswordResetToken.token_hash == value)

    assert client.portal.call(stored, token) is None
    assert client.portal.call(stored, hash_refresh_token(token)) is not None


# ---------------------------------------------------------------------------
# Réinitialisation
# ---------------------------------------------------------------------------


def test_reset_success_changes_password_and_closes_sessions(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    session = client.post("/auth/login", json={"email": email, "password": PASSWORD}).json()
    token = request_link(client, email, sent_links)

    response = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 200

    assert login(client, email, PASSWORD) == 401
    assert login(client, email, NEW_PASSWORD) == 200
    # L'ancienne session ne peut plus être prolongée
    refreshed = client.post("/auth/refresh", json={"refresh_token": session["refresh_token"]})
    assert refreshed.status_code == 401


def test_token_can_only_be_used_once(client: TestClient, email: str, sent_links: list[str]) -> None:
    token = request_link(client, email, sent_links)
    first = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    second = client.post("/auth/reset-password", json={"token": token, "password": "autre123456"})
    assert first.status_code == 200
    assert second.status_code == 400


def test_new_request_invalidates_previous_link(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    old_token = request_link(client, email, sent_links)
    request_link(client, email, sent_links)
    response = client.post("/auth/reset-password", json={"token": old_token, "password": NEW_PASSWORD})
    assert response.status_code == 400


def test_expired_token_is_refused(client: TestClient, email: str, sent_links: list[str]) -> None:
    token = request_link(client, email, sent_links)

    async def expire() -> None:
        await PasswordResetToken.find(
            PasswordResetToken.token_hash == hash_refresh_token(token)
        ).update({"$set": {"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}})

    client.portal.call(expire)
    response = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 400
    assert login(client, email, PASSWORD) == 200


def test_unknown_token_is_refused(client: TestClient) -> None:
    response = client.post("/auth/reset-password", json={"token": "faux-jeton", "password": NEW_PASSWORD})
    assert response.status_code == 400
    assert response.json()["detail"] == "Lien de réinitialisation invalide ou expiré"


@pytest.mark.parametrize("password", ["court1", "sanschiffreaucun"])
def test_invalid_new_password_is_refused(
    client: TestClient, email: str, sent_links: list[str], password: str
) -> None:
    token = request_link(client, email, sent_links)
    response = client.post("/auth/reset-password", json={"token": token, "password": password})
    assert response.status_code == 422
    # Le jeton n'a pas été consommé : il reste utilisable avec un mot de passe valide
    valid = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    assert valid.status_code == 200
