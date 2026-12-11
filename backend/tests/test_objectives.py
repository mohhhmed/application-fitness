"""Objectifs : création (B17, B18), RG3, chevauchement (B19, RG4), avancement et état (B22, B23, RG6, RG7)."""

from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.models import ExerciseLog, Objective, SportActivity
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
    client.portal.call(ExerciseLog.find(ExerciseLog.user_id == user.id).delete)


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


def log(client: TestClient, activity: str, day: str | date, km: float) -> None:
    body = {
        "date": f"{day}T08:00:00Z",
        "difficulty": 2,
        "activity_id": activity,
        "metrics": [{"name": "Distance", "value": km, "unit": "km"}],
    }
    assert client.post("/exercise-logs", json=body).status_code == 201


def test_progress_counts_only_sessions_of_the_period(client: TestClient, me) -> None:  # RG6, RG7
    course = catalogue(client, "Course à pied")
    created = client.post("/objectives", json=objective(course, "2026-03-01", "2026-03-31")).json()
    for day, km in [("2026-02-28", 10), ("2026-03-01", 30), ("2026-03-31", 30), ("2026-04-01", 50)]:
        log(client, course, day, km)

    result = client.get(f"/objectives/{created['id']}").json()
    assert result["progress_by_metric"][0]["current_value"] == 60
    assert result["progress"] == 60
    assert result["sessions_count"] == 2
    assert result["status"] == "echoue"  # période finie sans atteindre 100 km
    assert [p["value"] for p in result["points"]] == [30, 60]

    log(client, course, "2026-03-20", 40)
    result = client.get(f"/objectives/{created['id']}").json()
    assert (result["progress"], result["status"]) == (100, "atteint")


def test_projection_and_late_alert(client: TestClient, me) -> None:  # B27, B28
    course = catalogue(client, "Course à pied")
    today = date.today()
    body = objective(course, str(today - timedelta(days=9)), str(today + timedelta(days=20)))
    created = client.post("/objectives", json=body).json()
    assert created["status"] == "en_cours"
    assert created["late"] is True  # aucune séance : pas de date prévue

    log(client, course, today - timedelta(days=5), 20)  # 20 km en 10 jours, soit 2 km par jour
    result = client.get(f"/objectives/{created['id']}").json()
    assert result["projected_date"] == str(today + timedelta(days=40))
    assert result["late"] is True

    log(client, course, today, 60)  # 80 km en 10 jours : 20 km restants à 8 km par jour
    result = client.get(f"/objectives/{created['id']}").json()
    assert result["projected_date"] == str(today + timedelta(days=3))
    assert result["late"] is False


def test_sessions_count_target(client: TestClient, me) -> None:
    course = catalogue(client, "Course à pied")
    body = objective(course, "2026-06-01", "2026-06-30")
    body["metrics"] = [{"name": "Nombre de séances", "target_value": 4, "unit": "séances"}]
    created = client.post("/objectives", json=body).json()
    for day in ("2026-06-02", "2026-06-09"):
        assert client.post("/exercise-logs", json={"date": f"{day}T08:00:00Z", "difficulty": 1,
                                                   "activity_id": course, "metrics": []}).status_code == 201
    assert client.get(f"/objectives/{created['id']}").json()["progress"] == 50


def test_progress_is_the_average_of_metrics(client: TestClient, me) -> None:  # RG5, RG6
    course = catalogue(client, "Course à pied")
    body = objective(course, "2026-05-01", "2026-05-31")
    body["metrics"].append({"name": "Calories", "target_value": 50, "unit": "kcal"})
    body["metrics"][0]["target_value"] = 50
    created = client.post("/objectives", json=body).json()
    assert created["name"] == "Course à pied · 50 km + 50 kcal"

    session = {"date": "2026-05-10T08:00:00Z", "difficulty": 2, "activity_id": course,
               "metrics": [{"name": "Distance", "value": 25, "unit": "km"}]}
    assert client.post("/exercise-logs", json=session).status_code == 422  # les calories sont obligatoires

    session["metrics"].append({"name": "Calories", "value": 25, "unit": "kcal"})
    assert client.post("/exercise-logs", json=session).status_code == 201
    result = client.get(f"/objectives/{created['id']}").json()
    assert result["progress"] == 50  # 50 % de chaque côté
    assert [p["value"] for p in result["points"]] == [50]  # courbe en % avec plusieurs métriques


def test_projection_waits_for_every_metric(client: TestClient, me) -> None:  # B27
    course = catalogue(client, "Course à pied")
    today = date.today()
    body = objective(course, str(today - timedelta(days=9)), str(today + timedelta(days=20)), target=100)
    body["metrics"].append({"name": "Calories", "target_value": 1000, "unit": "kcal"})
    created = client.post("/objectives", json=body).json()
    session = {"date": f"{today - timedelta(days=5)}T08:00:00Z", "difficulty": 2, "activity_id": course,
               "metrics": [{"name": "Distance", "value": 50, "unit": "km"},
                           {"name": "Calories", "value": 100, "unit": "kcal"}]}
    assert client.post("/exercise-logs", json=session).status_code == 201
    result = client.get(f"/objectives/{created['id']}").json()
    # Distance : 5 km par jour, finie dans 10 jours ; calories : 10 kcal par jour, finies dans 90 jours
    assert result["projected_date"] == str(today + timedelta(days=90))
    assert result["late"] is True


def test_update_objective_keeps_rules(client: TestClient, me) -> None:  # B23
    course = catalogue(client, "Course à pied")
    march = client.post("/objectives", json=objective(course, "2026-03-01", "2026-03-31")).json()
    client.post("/objectives", json=objective(course, "2026-04-01", "2026-04-30"))

    response = client.put(f"/objectives/{march['id']}", json=objective(course, "2026-03-01", "2026-03-20", 80))
    assert response.status_code == 200
    assert response.json()["metrics"][0]["target_value"] == 80
    response = client.put(f"/objectives/{march['id']}", json=objective(course, "2026-03-01", "2026-04-10"))
    assert response.status_code == 409


def test_abandoned_objective_is_past_and_frees_the_period(client: TestClient, me) -> None:  # B23
    course = catalogue(client, "Course à pied")
    created = client.post("/objectives", json=objective(course, "2026-03-01", "2026-03-31")).json()
    result = client.post(f"/objectives/{created['id']}/abandon").json()
    assert result["status"] == "abandonne"

    # Il ne bloque plus la période (RG4) et ses métriques ne sont plus obligatoires (RG5)
    assert client.post("/objectives", json=objective(course, "2026-03-10", "2026-04-10")).status_code == 201
    assert client.post("/exercise-logs", json={"date": "2026-03-05T08:00:00Z", "difficulty": 1,
                                               "activity_id": course, "metrics": []}).status_code == 201
    assert client.put(f"/objectives/{created['id']}", json=objective(course, "2026-05-01", "2026-05-31")).status_code == 409


def test_reached_objective_frees_the_period(client: TestClient, me) -> None:  # RG4
    course = catalogue(client, "Course à pied")
    client.post("/objectives", json=objective(course, "2026-03-01", "2026-03-31", target=20))
    assert client.post("/objectives", json=objective(course, "2026-03-10", "2026-04-10")).status_code == 409

    log(client, course, "2026-03-05", 25)  # cible de 20 km atteinte
    assert client.post("/objectives", json=objective(course, "2026-03-10", "2026-04-10")).status_code == 201


def test_reached_once_objective_frees_the_period(client: TestClient, me) -> None:  # RG4
    course = catalogue(client, "Course à pied")
    body = objective(course, "2026-07-01", "2026-07-31", target=10)
    body["type"] = "une_fois"
    client.post("/objectives", json=body)
    log(client, course, "2026-07-03", 6)
    assert client.post("/objectives", json=objective(course, "2026-07-15", "2026-08-15")).status_code == 409

    log(client, course, "2026-07-05", 12)  # 12 km en une séance
    assert client.post("/objectives", json=objective(course, "2026-07-15", "2026-08-15")).status_code == 201
