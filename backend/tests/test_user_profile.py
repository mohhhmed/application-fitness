import uuid
from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.deps import get_current_user
from app.main import app
from app.models.user import User


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def athlete(client: TestClient) -> Iterator[User]:
    async def create() -> User:
        return await User(email=f"profile-{uuid.uuid4().hex}@example.com", hashed_password="x").insert()

    user = client.portal.call(create)
    app.dependency_overrides[get_current_user] = lambda: user
    yield user
    app.dependency_overrides.clear()
    client.portal.call(user.delete)


def test_profile_can_be_completed_and_read(client: TestClient, athlete: User) -> None:
    profile = {"birth_date": "1997-05-14", "sex": "female", "height": 168.5,
               "weight": 62.5, "level": "intermediate"}
    response = client.patch("/users/me", json=profile)
    assert response.status_code == 200
    for field, value in profile.items():
        assert response.json()[field] == value

    async def reload() -> User:
        return await User.get(athlete.id)

    saved = client.portal.call(reload)
    app.dependency_overrides[get_current_user] = lambda: saved
    response = client.get("/users/me")
    assert response.status_code == 200
    for field, value in profile.items():
        assert response.json()[field] == value
    assert "hashed_password" not in response.json()


def test_partial_update_preserves_other_fields(client: TestClient, athlete: User) -> None:
    assert client.patch("/users/me", json={"height": 180, "weight": 80}).status_code == 200
    response = client.patch("/users/me", json={"weight": 78})
    assert response.status_code == 200
    assert response.json()["height"] == 180
    assert response.json()["weight"] == 78


def test_profile_fields_can_be_cleared(client: TestClient, athlete: User) -> None:
    assert client.patch("/users/me", json={"height": 180, "level": "beginner"}).status_code == 200
    response = client.patch("/users/me", json={"height": None, "level": None})
    assert response.status_code == 200
    assert response.json()["height"] is None
    assert response.json()["level"] is None
    assert response.json()["email"] == athlete.email


@pytest.mark.parametrize("payload", [
    {"height": -1}, {"height": 0}, {"height": 301}, {"height": 0.1},
    {"weight": -1}, {"weight": 0}, {"weight": 701}, {"weight": 0.1},
    {"birth_date": (date.today() + timedelta(days=1)).isoformat()},
    {"birth_date": "1800-01-01"}, {"birth_date": "not-a-date"},
    {"sex": " "}, {"level": " "}, {"level": "x" * 51},
    {"email": None}, {"role": "admin"}, {"is_active": False},
    {"id": str(PydanticObjectId())},
])
def test_invalid_profile_is_rejected(client: TestClient, athlete: User, payload: dict) -> None:
    response = client.patch("/users/me", json=payload)
    assert response.status_code == 422
    assert response.json()["detail"]


def test_cannot_modify_another_profile(client: TestClient, athlete: User) -> None:
    async def create() -> User:
        return await User(email=f"other-{uuid.uuid4().hex}@example.com", hashed_password="x", weight=70).insert()

    other = client.portal.call(create)
    try:
        assert client.patch(f"/users/{other.id}", json={"weight": 80}).status_code in (404, 405)
        assert client.patch("/users/me", json={"weight": 80}).status_code == 200

        async def reload() -> User:
            return await User.get(other.id)

        assert client.portal.call(reload).weight == 70
    finally:
        client.portal.call(other.delete)


def test_duplicate_email_is_rejected(client: TestClient, athlete: User) -> None:
    async def create() -> User:
        return await User(email=f"taken-{uuid.uuid4().hex}@example.com", hashed_password="x").insert()

    other = client.portal.call(create)
    try:
        response = client.patch("/users/me", json={"email": other.email, "weight": 80})
        assert response.status_code == 409
        assert athlete.weight is None
    finally:
        client.portal.call(other.delete)


def test_profile_requires_authentication(client: TestClient) -> None:
    assert client.get("/users/me").status_code == 401
    assert client.patch("/users/me", json={"weight": 70}).status_code == 401


def test_favorite_activities_can_be_set_listed_and_cleared(client: TestClient, athlete: User) -> None:
    from app.models.sport_activity import SportActivity

    async def create() -> SportActivity:
        return await SportActivity(name="Course test fav", user_id=athlete.id).insert()

    activity = client.portal.call(create)
    response = client.patch("/users/me", json={"favorite_activity_ids": [str(activity.id)]})
    assert response.status_code == 200
    assert response.json()["favorite_activity_ids"] == [str(activity.id)]
    assert client.get("/users/me").json()["favorite_activity_ids"] == [str(activity.id)]
    response = client.patch("/users/me", json={"favorite_activity_ids": []})
    assert response.status_code == 200
    assert response.json()["favorite_activity_ids"] == []


def test_favorite_activity_must_exist_be_own_and_active(client: TestClient, athlete: User) -> None:
    from app.models.sport_activity import SportActivity

    async def create() -> list:
        other = await User(email=f"other-fav-{uuid.uuid4().hex}@example.com", hashed_password="x").insert()
        own_archived = await SportActivity(name="Archivée", user_id=athlete.id, is_archived=True).insert()
        foreign = await SportActivity(name="Étrangère", user_id=other.id).insert()
        return own_archived, foreign, other

    own_archived, foreign, other = client.portal.call(create)
    try:
        for activity_id in (own_archived.id, foreign.id, PydanticObjectId()):
            assert client.patch("/users/me", json={"favorite_activity_ids": [str(activity_id)]}).status_code == 422
        assert athlete.favorite_activity_ids == []
    finally:
        client.portal.call(own_archived.delete)
        client.portal.call(foreign.delete)
        client.portal.call(other.delete)
