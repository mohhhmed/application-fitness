"""Carte 7 : enregistrer une séance, la modifier, la supprimer et consulter l'historique."""

import time
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.deps import get_current_user
from app.main import app
from app.models import ExerciseLog, SportActivity
from app.models.user import Role, User


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    # Un client MongoDB neuf pour ce fichier (voir tests/test_metrics.py)
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:  # démarre l'app : connexion à MongoDB et seed du catalogue
        yield client


def login_as() -> dict:
    """Se fait passer pour un nouvel utilisateur connecté (aucune séance existante)."""
    user = User.model_construct(email="test@example.com", hashed_password="x", role=Role.SPORTIF, is_active=True)
    user.id = PydanticObjectId()
    app.dependency_overrides[get_current_user] = lambda: user
    return {"id": str(user.id)}


@pytest.fixture(autouse=True)
def me() -> Iterator[dict]:
    yield login_as()
    app.dependency_overrides.clear()


def catalog_id(client: TestClient, name: str) -> str:
    async def find() -> SportActivity | None:
        return await SportActivity.find_one(SportActivity.name == name, SportActivity.user_id == None)  # noqa: E711

    return str(client.portal.call(find).id)


@pytest.fixture
def run(client: TestClient) -> str:
    return catalog_id(client, "Course à pied")


@pytest.fixture
def gym(client: TestClient) -> str:
    return catalog_id(client, "Musculation")


def body(activity_id: str, days: int = 0, **kw) -> dict:
    date = datetime.now(timezone.utc) + timedelta(days=days)
    return {
        "date": date.isoformat(),
        "difficulty": 2,
        "note": "Sortie facile",
        "activity_id": activity_id,
        "metrics": [{"name": "Durée", "value": 42, "unit": "min"}],
        **kw,
    }


def add(client: TestClient, activity_id: str, days: int = 0, **kw) -> dict:
    response = client.post("/exercise-logs", json=body(activity_id, days, **kw))
    assert response.status_code == 201, response.text
    return response.json()


def history(client: TestClient, activity_id: str) -> list[dict]:
    response = client.get(f"/activities/{activity_id}/exercise-logs")
    assert response.status_code == 200
    return response.json()


def parse(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def test_requires_login(client: TestClient, run: str) -> None:
    app.dependency_overrides.clear()
    assert client.post("/exercise-logs", json=body(run)).status_code == 401
    assert client.get(f"/activities/{run}/exercise-logs").status_code == 401


def test_create(client: TestClient, run: str, me: dict) -> None:
    start = time.perf_counter()
    response = client.post("/exercise-logs", json=body(run))
    assert time.perf_counter() - start < 1  # performance : < 1 s
    assert response.status_code == 201
    log = response.json()
    assert len(log["_id"]) == 24 and log["user_id"] == me["id"]
    assert log["activity_id"] == run and log["difficulty"] == 2 and log["note"] == "Sortie facile"
    assert log["metrics"] == [{"name": "Durée", "value": 42.0, "unit": "min"}]


def test_log_is_stored_in_mongodb(client: TestClient, run: str) -> None:
    """La séance est écrite dans MongoDB, pas gardée en mémoire : elle survit à un redémarrage."""
    log = add(client, run)
    stored = client.portal.call(ExerciseLog.get, PydanticObjectId(log["_id"]))
    assert stored is not None and str(stored.activity_id) == run


def test_future_date_refused_past_date_accepted(client: TestClient, run: str) -> None:  # RG2
    assert client.post("/exercise-logs", json=body(run, days=1)).status_code == 422
    assert history(client, run) == []
    assert client.post("/exercise-logs", json=body(run, days=-30)).status_code == 201


def test_unknown_activity_refused(client: TestClient) -> None:
    response = client.post("/exercise-logs", json=body(str(PydanticObjectId())))
    assert response.status_code == 404


def test_someone_elses_personal_activity_refused(client: TestClient) -> None:  # RG1
    other_activity = client.post("/activities", json={"name": "Escalade"}).json()["id"]
    login_as()
    assert client.post("/exercise-logs", json=body(other_activity)).status_code == 404


def test_personal_activity_accepted(client: TestClient) -> None:  # carte 6
    activity = client.post("/activities", json={"name": "Padel"}).json()["id"]
    assert add(client, activity)["activity_id"] == activity


def test_archived_activity_keeps_history_but_refuses_new_logs(client: TestClient) -> None:  # RG8
    activity = client.post("/activities", json={"name": "Boxe"}).json()["id"]
    log = add(client, activity, days=-1)
    assert client.delete(f"/activities/{activity}").status_code == 200
    assert [item["_id"] for item in history(client, activity)] == [log["_id"]]
    assert client.post("/exercise-logs", json=body(activity)).status_code == 404


def test_unknown_metric_refused(client: TestClient, run: str) -> None:  # carte 8
    response = client.post("/exercise-logs", json=body(run, metrics=[{"name": "Bonheur", "value": 3, "unit": "pts"}]))
    assert response.status_code == 422


def test_update(client: TestClient, run: str) -> None:
    log = add(client, run)
    response = client.put(f"/exercise-logs/{log['_id']}", json=body(run, -2, difficulty=3, note="Dur"))
    assert response.status_code == 200
    updated = response.json()
    assert updated["_id"] == log["_id"] and updated["difficulty"] == 3 and updated["note"] == "Dur"
    # modifier vers une date future est aussi refusé
    assert client.put(f"/exercise-logs/{log['_id']}", json=body(run, days=2)).status_code == 422


def test_update_someone_elses_log_refused(client: TestClient, run: str) -> None:  # RG1
    log = add(client, run)
    owner = app.dependency_overrides[get_current_user]
    login_as()
    assert client.put(f"/exercise-logs/{log['_id']}", json=body(run, difficulty=1)).status_code == 404
    app.dependency_overrides[get_current_user] = owner
    assert history(client, run)[0]["difficulty"] == 2


def test_delete(client: TestClient, run: str) -> None:
    log = add(client, run)
    assert client.delete(f"/exercise-logs/{log['_id']}").status_code == 204
    assert history(client, run) == []
    assert client.delete(f"/exercise-logs/{log['_id']}").status_code == 404


def test_delete_someone_elses_log_refused(client: TestClient, run: str) -> None:  # RG1
    log = add(client, run)
    owner = app.dependency_overrides[get_current_user]
    login_as()
    assert client.delete(f"/exercise-logs/{log['_id']}").status_code == 404
    app.dependency_overrides[get_current_user] = owner
    assert [item["_id"] for item in history(client, run)] == [log["_id"]]


def test_history_most_recent_first(client: TestClient, run: str, gym: str) -> None:
    for days in (-3, -10, 0, -1):  # saisie dans le désordre (a posteriori)
        add(client, run, days)
    add(client, gym)  # autre activité
    owner = app.dependency_overrides[get_current_user]
    login_as()
    add(client, run)  # autre utilisateur
    app.dependency_overrides[get_current_user] = owner

    dates = [parse(item["date"]) for item in history(client, run)]
    assert len(dates) == 4 and dates == sorted(dates, reverse=True)

    journal = client.get("/exercise-logs").json()  # toutes les activités
    assert len(journal) == 5


def test_new_log_appears_immediately_in_history(client: TestClient, run: str) -> None:
    log = add(client, run, -5)
    assert [item["_id"] for item in history(client, run)] == [log["_id"]]
