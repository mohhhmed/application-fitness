"""Objectifs : création (B17, B18), RG3 et chevauchement interdit (B19, RG4)."""

from collections.abc import Iterator

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.models import Objective, SportActivity
from app.models.user import Role, User


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


@pytest.fixture
def me(client: TestClient) -> Iterator[PydanticObjectId]:
    """Un sportif neuf, sans objectif. Ses objectifs sont supprimés après le test."""
    user = User.model_construct(email="obj@example.com", hashed_password="x", role=Role.SPORTIF, is_active=True)
    user.id = PydanticObjectId()
    app.dependency_overrides[get_current_user] = lambda: user
    yield user.id
    app.dependency_overrides.clear()
    client.portal.call(Objective.find(Objective.user_id == user.id).delete)


def catalogue(client: TestClient, name: str) -> str:
    async def find() -> SportActivity | None:
        return await SportActivity.find_one(SportActivity.name == name, SportActivity.user_id == None)  # noqa: E711

    return str(client.portal.call(find).id)


def objective(activity: str, start: str, end: str, target: float = 100, name: str | None = None) -> dict:
    return {
        "activity_id": activity,
        "name": name,
        "start_date": start,
        "end_date": end,
        "metrics": [{"name": "Distance", "target_value": target, "unit": "km"}],
    }


def test_create_and_list_objective(client: TestClient, me) -> None:
    course = catalogue(client, "Course à pied")
    response = client.post("/objectives", json=objective(course, "2026-03-01", "2026-03-31"))
    assert response.status_code == 201
    created = response.json()
    assert created["name"] == "Course à pied · 100 km"
    assert [o["id"] for o in client.get("/objectives").json()] == [created["id"]]
    assert client.get(f"/objectives/{created['id']}").json()["metrics"][0]["target_value"] == 100


def test_end_must_be_after_start(client: TestClient, me) -> None:  # RG3
    course = catalogue(client, "Course à pied")
    response = client.post("/objectives", json=objective(course, "2026-03-31", "2026-03-31"))
    assert response.status_code == 422
    assert "postérieure" in response.json()["detail"][0]["msg"]


def test_overlap_on_same_activity_is_refused(client: TestClient, me) -> None:  # B19, RG4
    course = catalogue(client, "Course à pied")
    client.post("/objectives", json=objective(course, "2026-03-01", "2026-03-31"))
    response = client.post("/objectives", json=objective(course, "2026-03-15", "2026-04-15", 120))
    assert response.status_code == 409
    assert "01/03/2026 au 31/03/2026" in response.json()["detail"]


def test_no_overlap_across_activities_or_periods(client: TestClient, me) -> None:
    course, swim = catalogue(client, "Course à pied"), catalogue(client, "Natation")
    assert client.post("/objectives", json=objective(course, "2026-03-01", "2026-03-31")).status_code == 201
    assert client.post("/objectives", json=objective(swim, "2026-03-15", "2026-04-15")).status_code == 201
    assert client.post("/objectives", json=objective(course, "2026-04-01", "2026-04-30")).status_code == 201


def test_metrics_are_free_but_required(client: TestClient, me) -> None:  # B18
    course = catalogue(client, "Course à pied")
    body = objective(course, "2026-05-01", "2026-05-31")
    body["metrics"] = [{"name": "Nombre de séances", "target_value": 12, "unit": "séances"}]
    assert client.post("/objectives", json=body).status_code == 201
    body["metrics"] = []
    assert client.post("/objectives", json=body).status_code == 422


def test_cannot_read_objective_of_another_user(client: TestClient, me) -> None:  # RG1
    course = catalogue(client, "Course à pied")
    other = Objective(user_id=PydanticObjectId(), activity_id=PydanticObjectId(course), name="Autre",
                      start_date="2026-03-01", end_date="2026-03-31")
    client.portal.call(other.insert)
    try:
        assert client.get(f"/objectives/{other.id}").status_code == 404
        assert client.get("/objectives").json() == []
    finally:
        client.portal.call(other.delete)
