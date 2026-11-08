"""Activités du catalogue cochées par l'utilisateur (« Mes activités »)."""

from collections.abc import Iterator

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.models.sport_activity import SportActivity
from app.models.user import User


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


@pytest.fixture
def me(client: TestClient) -> Iterator[User]:
    user = User(email=f"{PydanticObjectId()}@example.com", hashed_password="x")
    client.portal.call(user.insert)
    app.dependency_overrides[get_current_user] = lambda: user
    yield user
    app.dependency_overrides.clear()
    client.portal.call(user.delete)


def catalogue_id(client: TestClient, name: str = "Yoga") -> str:
    async def find() -> SportActivity | None:
        return await SportActivity.find_one(SportActivity.name == name, SportActivity.user_id == None)  # noqa: E711

    return str(client.portal.call(find).id)


def test_no_chosen_activity_at_first(client: TestClient, me: User) -> None:
    assert client.get("/activities/chosen").json() == []


def test_choosing_a_catalogue_activity_is_kept(client: TestClient, me: User) -> None:
    yoga = catalogue_id(client)
    assert client.post(f"/activities/{yoga}/choose").status_code == 200
    assert client.post(f"/activities/{yoga}/choose").status_code == 200  # déjà choisie : sans effet
    assert client.get("/activities/chosen").json() == [yoga]


def test_only_a_catalogue_activity_can_be_chosen(client: TestClient, me: User) -> None:
    personal = client.post("/activities", json={"name": f"Perso {PydanticObjectId()}"}).json()
    assert client.post(f"/activities/{personal['id']}/choose").status_code == 404
    assert client.post(f"/activities/{PydanticObjectId()}/choose").status_code == 404
    client.delete(f"/activities/{personal['id']}")


def test_choosing_requires_login(client: TestClient) -> None:
    assert client.post(f"/activities/{PydanticObjectId()}/choose").status_code == 401
