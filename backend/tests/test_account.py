"""Gestion du compte (B28) : mot de passe, export RGPD, archivage — RG1 toujours respectée."""

import json
import uuid
from collections.abc import Iterator
from datetime import datetime, timezone

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings

from app.core.deps import get_current_user
from app.main import app
from app.core.security import (
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    refresh_token_expiry,
    verify_password,
)
from app.models.exercise_log import ExerciseLog
from app.models.refresh_token import RefreshToken
from app.models.sport_activity import SportActivity
from app.models.user import User

PASSWORD = "Motdepasse123"


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def athlete(client: TestClient) -> Iterator[User]:
    """Un sportif avec un vrai mot de passe (hashé) et un refresh token actif."""
    async def create() -> User:
        user = await User(
            email=f"account-{uuid.uuid4().hex}@example.com",
            hashed_password=hash_password(PASSWORD),
            first_name="Camille",
        ).insert()
        plain = generate_refresh_token()
        await RefreshToken(
            user_id=PydanticObjectId(user.id),
            token_hash=hash_refresh_token(plain),
            expires_at=refresh_token_expiry(),
        ).insert()
        return user

    user = client.portal.call(create)
    app.dependency_overrides[get_current_user] = lambda: user
    yield user
    app.dependency_overrides.clear()
    client.portal.call(user.delete)


def _active_refresh_count(client: TestClient, user: User) -> int:
    async def count() -> int:
        return await RefreshToken.find(
            RefreshToken.user_id == user.id, RefreshToken.revoked == False  # noqa: E712
        ).count()

    return client.portal.call(count)


# --- Changement de mot de passe ---


def test_change_password_success(client: TestClient, athlete: User) -> None:
    response = client.post(
        "/users/me/password",
        json={"current_password": PASSWORD, "new_password": "NouveauMdp456"},
    )
    assert response.status_code == 200

    async def reload() -> User:
        return await User.get(athlete.id)

    saved = client.portal.call(reload)
    assert verify_password("NouveauMdp456", saved.hashed_password)
    assert not verify_password(PASSWORD, saved.hashed_password)


def test_change_password_revokes_sessions(client: TestClient, athlete: User) -> None:
    assert _active_refresh_count(client, athlete) == 1
    client.post(
        "/users/me/password",
        json={"current_password": PASSWORD, "new_password": "NouveauMdp456"},
    )
    assert _active_refresh_count(client, athlete) == 0


def test_change_password_wrong_current(client: TestClient, athlete: User) -> None:
    response = client.post(
        "/users/me/password",
        json={"current_password": "Mauvais999", "new_password": "NouveauMdp456"},
    )
    assert response.status_code == 400


def test_change_password_same_as_current(client: TestClient, athlete: User) -> None:
    response = client.post(
        "/users/me/password",
        json={"current_password": PASSWORD, "new_password": PASSWORD},
    )
    assert response.status_code == 400


def test_change_password_weak_rejected(client: TestClient, athlete: User) -> None:
    for weak in ["court", "sanschiffreabcd"]:
        response = client.post(
            "/users/me/password",
            json={"current_password": PASSWORD, "new_password": weak},
        )
        assert response.status_code == 422


# --- Export ---


def test_export_json_contains_all_data(client: TestClient, athlete: User) -> None:
    async def seed() -> None:
        activity = await SportActivity(name="Natation", user_id=athlete.id).insert()
        await ExerciseLog(
            user_id=athlete.id,
            activity_id=activity.id,
            date=datetime(2026, 10, 1, tzinfo=timezone.utc),
            note="Piscine",
            metrics=[{"name": "distance", "value": 1500, "unit": "m"}],
        ).insert()
        other = await User(
            email=f"other-{uuid.uuid4().hex}@example.com", hashed_password="x"
        ).insert()
        await ExerciseLog(
            user_id=other.id,
            activity_id=activity.id,
            date=datetime(2026, 10, 2, tzinfo=timezone.utc),
        ).insert()

    client.portal.call(seed)

    response = client.get("/users/me/export")
    assert response.status_code == 200
    assert "attachment" in response.headers["content-disposition"]

    data = json.loads(response.content)
    assert data["profile"]["email"] == athlete.email
    assert "hashed_password" not in data["profile"]
    assert len(data["sessions"]) == 1
    assert data["sessions"][0]["note"] == "Piscine"
    assert len(data["activities"]) == 1
    assert data["activities"][0]["name"] == "Natation"


def test_export_csv_returns_sessions_table(client: TestClient, athlete: User) -> None:
    async def seed() -> None:
        activity = await SportActivity(name="Course", user_id=athlete.id).insert()
        await ExerciseLog(
            user_id=athlete.id,
            activity_id=activity.id,
            date=datetime(2026, 10, 1, tzinfo=timezone.utc),
            metrics=[{"name": "distance", "value": 8.2, "unit": "km"}],
        ).insert()

    client.portal.call(seed)

    response = client.get("/users/me/export", params={"format": "csv"})
    assert response.status_code == 200
    assert "text/csv" in response.headers["content-type"]
    lines = response.text.strip().split("\r\n")
    assert lines[0] == "date,activite,difficulte,note,metriques"
    assert "Course" in lines[1]
    assert "distance=8.2 km" in lines[1]


def test_export_rejects_bad_format(client: TestClient, athlete: User) -> None:
    assert client.get("/users/me/export", params={"format": "xml"}).status_code == 422


def test_export_requires_auth(client: TestClient) -> None:
    assert client.get("/users/me/export").status_code == 401


# --- Archivage du compte ---


def test_delete_me_archives_account(client: TestClient, athlete: User) -> None:
    response = client.request("DELETE", "/users/me", json={"password": PASSWORD})
    assert response.status_code == 200

    async def reload() -> User:
        return await User.get(athlete.id)

    saved = client.portal.call(reload)
    assert saved.archived_at is not None
    assert saved.is_active is False
    assert _active_refresh_count(client, athlete) == 0


def test_delete_me_wrong_password(client: TestClient, athlete: User) -> None:
    response = client.request("DELETE", "/users/me", json={"password": "Faux12345"})
    assert response.status_code == 400

    async def reload() -> User:
        return await User.get(athlete.id)

    saved = client.portal.call(reload)
    assert saved.archived_at is None


def test_delete_me_data_is_preserved(client: TestClient, athlete: User) -> None:
    async def seed() -> None:
        activity = await SportActivity(name="Vélo", user_id=athlete.id).insert()
        await ExerciseLog(
            user_id=athlete.id,
            activity_id=activity.id,
            date=datetime(2026, 10, 1, tzinfo=timezone.utc),
        ).insert()

    client.portal.call(seed)
    client.request("DELETE", "/users/me", json={"password": PASSWORD})

    async def count_sessions() -> int:
        return await ExerciseLog.find(ExerciseLog.user_id == athlete.id).count()

    assert client.portal.call(count_sessions) == 1


def test_archived_user_cannot_login(client: TestClient) -> None:
    """Parcours complet sans override : archive puis tentative de connexion (403)."""
    email = f"login-{uuid.uuid4().hex}@example.com"

    async def create() -> None:
        await User(
            email=email,
            hashed_password=hash_password(PASSWORD),
            archived_at=datetime.now(timezone.utc),
            is_active=False,
        ).insert()

    client.portal.call(create)
    response = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 403
