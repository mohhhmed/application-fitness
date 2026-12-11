"""Sprint 3 : métriques obligatoires avec un objectif actif (RG5) et statistiques d'une métrique."""

import time
from collections.abc import Iterator
from datetime import date, datetime

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.deps import get_current_user
from app.main import app
from app.models import ExerciseLog, Objective, ObjectiveMetric, RecordedMetric, SportActivity
from app.models.user import Role, User


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:
        yield client


@pytest.fixture(autouse=True)
def me() -> Iterator[PydanticObjectId]:
    """Chaque test est connecté en sportif neuf : aucune séance ni aucun objectif existant."""
    user = User.model_construct(email="test@example.com", hashed_password="x", role=Role.SPORTIF, is_active=True)
    user.id = PydanticObjectId()
    app.dependency_overrides[get_current_user] = lambda: user
    yield user.id
    app.dependency_overrides.clear()


def run(client: TestClient, coroutine_function, *args):
    return client.portal.call(coroutine_function, *args)


def activity_id(client: TestClient, name: str) -> PydanticObjectId:
    async def find() -> SportActivity | None:
        return await SportActivity.find_one(SportActivity.name == name, SportActivity.user_id == None)  # noqa: E711

    return run(client, find).id


@pytest.fixture
def course(client: TestClient) -> PydanticObjectId:
    return activity_id(client, "Course à pied")


def post_log(client: TestClient, activity: PydanticObjectId, day: str, metrics: list[dict]):
    body = {
        "date": f"{day}T08:00:00Z",
        "difficulty": 2,
        "activity_id": str(activity),
        "metrics": metrics,
    }
    return client.post("/exercise-logs", json=body)


DISTANCE_8 = {"name": "Distance", "value": 8.2, "unit": "km"}


# ---------------------------------------------------------------------------
# RG5 : métriques obligatoires si un objectif est actif
# ---------------------------------------------------------------------------


@pytest.fixture
def october_objective(client: TestClient, me: PydanticObjectId, course: PydanticObjectId) -> Objective:
    """« 100 km en octobre » sur la course : la distance est obligatoire pendant ce mois."""
    objective = Objective(
        user_id=me,
        activity_id=course,
        name="100 km en octobre",
        start_date=date(2026, 10, 1),
        end_date=date(2026, 10, 31),
        metrics=[ObjectiveMetric(name="Distance", target_value=100, unit="km")],
    )
    return run(client, objective.insert)


def test_active_objective_makes_its_metrics_mandatory(client: TestClient, course, october_objective) -> None:
    response = post_log(client, course, "2026-10-14", [{"name": "Durée", "value": 42, "unit": "min"}])
    assert response.status_code == 422
    assert "Distance" in response.json()["detail"]
    assert "100 km en octobre" in response.json()["detail"]
    assert post_log(client, course, "2026-10-14", []).status_code == 422

    assert post_log(client, course, "2026-10-14", [DISTANCE_8]).status_code == 201


def test_objective_period_bounds_are_included(client: TestClient, course, october_objective) -> None:
    assert post_log(client, course, "2026-10-01", []).status_code == 422
    assert post_log(client, course, "2026-10-31", []).status_code == 422
    assert post_log(client, course, "2026-09-30", []).status_code == 201  # avant l'objectif : saisie libre
    assert post_log(client, course, "2026-11-01", []).status_code == 201  # après l'objectif


def test_without_active_objective_entry_is_free(client: TestClient, course, october_objective) -> None:
    gym = activity_id(client, "Musculation")  # l'objectif ne porte que sur la course
    assert post_log(client, gym, "2026-10-14", []).status_code == 201


def test_objective_of_another_user_does_not_apply(client: TestClient, course) -> None:
    other = Objective(
        user_id=PydanticObjectId(),
        activity_id=course,
        name="Objectif d'un autre",
        start_date=date(2026, 10, 1),
        end_date=date(2026, 10, 31),
        metrics=[ObjectiveMetric(name="Distance", target_value=10, unit="km")],
    )
    run(client, other.insert)
    try:
        assert post_log(client, course, "2026-10-14", []).status_code == 201
    finally:
        run(client, other.delete)


def test_editing_a_session_also_requires_the_objective_metrics(client: TestClient, course, october_objective) -> None:
    created = post_log(client, course, "2026-10-14", [DISTANCE_8]).json()
    body = {"date": "2026-10-14T08:00:00Z", "difficulty": 2, "activity_id": str(course), "metrics": []}
    assert client.put(f"/exercise-logs/{created['_id']}", json=body).status_code == 422


def test_active_objectives_route_feeds_the_banner(client: TestClient, course, october_objective) -> None:
    response = client.get("/objectives/active", params={"activity_id": str(course), "day": "2026-10-14"})
    assert [o["name"] for o in response.json()] == ["100 km en octobre"]
    assert response.json()[0]["metrics"] == [{"name": "Distance", "target_value": 100, "unit": "km", "direction": "min"}]

    assert client.get("/objectives/active", params={"activity_id": str(course), "day": "2026-11-15"}).json() == []


# ---------------------------------------------------------------------------
# Statistiques : jeu de test connu
# ---------------------------------------------------------------------------
# Course, distance : 5 km le lundi 07/09, 10 km le mercredi 09/09 (même semaine), 7 km le lundi 21/09
# et 4 km le 12/10 (hors de la période testée). Période : du 07/09 au 04/10 = 4 semaines.


@pytest.fixture
def known_logs(client: TestClient, me: PydanticObjectId, course: PydanticObjectId) -> None:
    def log(day: str, distance: float, pace: float) -> ExerciseLog:
        return ExerciseLog(
            user_id=me,
            activity_id=course,
            date=datetime.fromisoformat(f"{day}T08:00:00+00:00"),
            metrics=[
                RecordedMetric(name="Distance", value=distance, unit="km"),
                RecordedMetric(name="Allure", value=pace, unit="min/km"),
            ],
        )

    logs = [log("2026-09-07", 5, 6.0), log("2026-09-09", 10, 5.0), log("2026-09-21", 7, 5.5), log("2026-10-12", 4, 7.0)]
    for item in logs:
        run(client, item.insert)


def stats(client: TestClient, course, metric: str = "Distance", start="2026-09-07", end="2026-10-04"):
    return client.get(
        "/stats/metric",
        params={"activity_id": str(course), "metric": metric, "start": start, "end": end},
    )


def test_stats_on_a_known_data_set(client: TestClient, course, known_logs) -> None:
    response = stats(client, course)
    assert response.status_code == 200
    data = response.json()
    assert data["unit"] == "km"
    assert data["sessions"] == 3
    assert data["total"] == 22
    assert data["average"] == pytest.approx(22 / 3)
    assert data["record"] == 10
    assert data["active_weeks"] == 2  # semaines du 07/09 et du 21/09
    assert data["period_weeks"] == 4
    assert data["points"] == [
        {"date": "2026-09-07", "value": 5},
        {"date": "2026-09-09", "value": 10},
        {"date": "2026-09-21", "value": 7},
    ]


def test_pace_record_is_the_lowest_value(client: TestClient, course, known_logs) -> None:
    assert stats(client, course, "Allure").json()["record"] == 5.0


def test_stats_only_count_the_period(client: TestClient, course, known_logs) -> None:
    data = stats(client, course, start="2026-10-01", end="2026-10-31").json()
    assert (data["sessions"], data["total"], data["record"]) == (1, 4, 4)
    assert data["period_weeks"] == 5


def test_stats_without_data(client: TestClient, course) -> None:
    data = stats(client, course).json()
    assert data["points"] == []
    assert (data["sessions"], data["total"], data["average"], data["record"]) == (0, 0, 0, None)


def test_stats_are_refused_for_a_bad_request(client: TestClient, course) -> None:
    assert stats(client, course, start="2026-10-05", end="2026-10-01").status_code == 422
    assert stats(client, course, metric="Inconnue").status_code == 404
    assert stats(client, PydanticObjectId()).status_code == 404


def test_stats_are_fast(client: TestClient, course, known_logs) -> None:
    started = time.perf_counter()
    assert stats(client, course).status_code == 200
    assert time.perf_counter() - started < 2


def test_stats_require_login(client: TestClient, course) -> None:
    app.dependency_overrides.clear()
    assert stats(client, course).status_code == 401
