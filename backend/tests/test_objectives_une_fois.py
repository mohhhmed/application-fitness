"""Objectifs « en une fois » : toute la cible dans une seule séance (minimum ou maximum par cible)."""

from collections.abc import Iterator
from datetime import date, datetime, time, timedelta, timezone

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.models import ExerciseLog, Objective, RecordedMetric, SportActivity
from app.models.user import Role, User

TODAY = date.today()


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


@pytest.fixture
def me(client: TestClient) -> Iterator[PydanticObjectId]:
    user = User.model_construct(email="une-fois@example.com", hashed_password="x", role=Role.SPORTIF, is_active=True)
    user.id = PydanticObjectId()
    app.dependency_overrides[get_current_user] = lambda: user
    yield user.id
    app.dependency_overrides.clear()
    client.portal.call(Objective.find(Objective.user_id == user.id).delete)
    client.portal.call(ExerciseLog.find(ExerciseLog.user_id == user.id).delete)


@pytest.fixture
def course(client: TestClient) -> str:
    async def find() -> SportActivity | None:
        return await SportActivity.find_one(SportActivity.name == "Course à pied", SportActivity.user_id == None)  # noqa: E711

    return str(client.portal.call(find).id)


def create(client: TestClient, activity: str, metrics: list[dict], kind: str = "une_fois", end=None):
    body = {
        "activity_id": activity,
        "type": kind,
        "start_date": str(TODAY - timedelta(days=10)),
        "end_date": str(end or TODAY + timedelta(days=10)),
        "metrics": metrics,
    }
    return client.post("/objectives", json=body)


def add_session(client: TestClient, me, activity: str, days_ago: int, **values: float) -> None:
    units = {"Distance": "km", "Durée": "min"}
    log = ExerciseLog(
        user_id=me,
        activity_id=PydanticObjectId(activity),
        date=datetime.combine(TODAY - timedelta(days=days_ago), time(8), tzinfo=timezone.utc),
        metrics=[RecordedMetric(name=name, value=value, unit=units[name]) for name, value in values.items()],
    )
    client.portal.call(log.insert)


DISTANCE_5 = {"name": "Distance", "target_value": 5, "unit": "km"}
DURATION_15 = {"name": "Durée", "target_value": 15, "unit": "min", "direction": "max"}


def test_type_is_cumulative_by_default(client: TestClient, me, course) -> None:
    created = create(client, course, [DISTANCE_5], kind="cumule").json()
    assert created["type"] == "cumule"
    body = {"activity_id": course, "start_date": "2026-01-01", "end_date": "2026-01-31", "metrics": [DISTANCE_5]}
    assert client.post("/objectives", json=body).json()["type"] == "cumule"


def test_cumulative_objective_ignores_the_direction(client: TestClient, me, course) -> None:
    created = create(client, course, [{**DURATION_15, "direction": "max"}], kind="cumule").json()
    assert created["metrics"][0]["direction"] == "min"


def test_once_objective_is_reached_by_one_session(client: TestClient, me, course) -> None:
    objective = create(client, course, [DISTANCE_5]).json()
    assert objective["type"] == "une_fois"
    add_session(client, me, course, 3, Distance=3)  # deux séances de 3 km ne font pas 5 km en une fois
    add_session(client, me, course, 2, Distance=3)
    assert client.get(f"/objectives/{objective['id']}").json()["status"] == "en_cours"

    add_session(client, me, course, 1, Distance=5.2)
    data = client.get(f"/objectives/{objective['id']}").json()
    assert data["status"] == "atteint"
    assert data["progress"] == 100
    assert data["progress_by_metric"][0]["current_value"] == 5.2
    assert data["progress_by_metric"][0]["missing"] == 0


def test_once_objective_not_reached_shows_best_session_and_what_is_missing(client: TestClient, me, course) -> None:
    objective = create(client, course, [DISTANCE_5]).json()
    add_session(client, me, course, 3, Distance=3)
    add_session(client, me, course, 2, Distance=4)
    data = client.get(f"/objectives/{objective['id']}").json()
    assert data["status"] == "en_cours"
    assert data["progress"] == 80  # la meilleure séance : 4 km sur 5
    assert data["progress_by_metric"][0]["current_value"] == 4
    assert data["progress_by_metric"][0]["missing"] == 1
    assert [s["values"] for s in data["sessions"]] == [[3], [4]]
    assert [s["hits"] for s in data["sessions"]] == [[False], [False]]


def test_once_objective_fails_after_its_end(client: TestClient, me, course) -> None:
    objective = create(client, course, [DISTANCE_5], end=TODAY - timedelta(days=1)).json()
    add_session(client, me, course, 3, Distance=4)
    assert client.get(f"/objectives/{objective['id']}").json()["status"] == "echoue"


def test_maximum_target_is_reached_at_or_below_the_line(client: TestClient, me, course) -> None:
    objective = create(client, course, [DURATION_15]).json()
    assert objective["name"].endswith("≤ 15 min")
    add_session(client, me, course, 3, **{"Durée": 16.2})
    data = client.get(f"/objectives/{objective['id']}").json()
    assert data["status"] == "en_cours"
    assert data["progress_by_metric"][0]["missing"] == 1.2  # meilleur temps 16,2 min, il manque 1,2
    add_session(client, me, course, 2, **{"Durée": 15})  # à la ligne : réussi
    assert client.get(f"/objectives/{objective['id']}").json()["status"] == "atteint"


def test_all_targets_must_be_reached_in_the_same_session(client: TestClient, me, course) -> None:
    objective = create(client, course, [DISTANCE_5, DURATION_15]).json()
    add_session(client, me, course, 4, Distance=6, **{"Durée": 20})  # distance réussie seulement
    add_session(client, me, course, 3, Distance=4, **{"Durée": 14})  # durée réussie seulement
    data = client.get(f"/objectives/{objective['id']}").json()
    assert data["status"] == "en_cours"  # chaque cible est réussie, mais pas dans la même séance
    assert [s["hits"] for s in data["sessions"]] == [[True, False], [False, True]]
    assert [s["reached"] for s in data["sessions"]] == [False, False]

    add_session(client, me, course, 2, Distance=5, **{"Durée": 14.5})
    data = client.get(f"/objectives/{objective['id']}").json()
    assert data["status"] == "atteint"
    assert [s["reached"] for s in data["sessions"]] == [False, False, True]
    assert all(m["reached"] for m in data["progress_by_metric"])


def test_a_session_without_the_metric_does_not_count(client: TestClient, me, course) -> None:
    objective = create(client, course, [DISTANCE_5, DURATION_15]).json()
    add_session(client, me, course, 2, Distance=8)
    data = client.get(f"/objectives/{objective['id']}").json()
    assert data["status"] == "en_cours"
    assert data["sessions"][0]["values"] == [8, None]
    assert data["progress_by_metric"][1]["missing"] is None


def test_without_session_there_is_nothing_to_show(client: TestClient, me, course) -> None:
    data = create(client, course, [DISTANCE_5]).json()
    assert (data["status"], data["progress"], data["sessions"]) == ("en_cours", 0, [])


def test_cumulative_objective_gives_the_day_target_and_the_gap(client: TestClient, me, course) -> None:
    # 21 jours, du jour -10 au jour +10 : aujourd'hui est le 11e, la cible du jour vaut 5 x 11 / 21
    objective = create(client, course, [DISTANCE_5], kind="cumule").json()
    add_session(client, me, course, 2, Distance=3)
    target = client.get(f"/objectives/{objective['id']}").json()["day_targets"][0]
    assert target["day_target"] == 2.62
    assert target["gap"] == 0.38  # 3 km faits : en avance


def test_once_objective_has_no_day_target(client: TestClient, me, course) -> None:
    objective = create(client, course, [DISTANCE_5]).json()
    add_session(client, me, course, 2, Distance=3)
    assert client.get(f"/objectives/{objective['id']}").json()["day_targets"] == []


def test_sessions_cannot_be_the_target_of_a_once_objective(client: TestClient, me, course) -> None:
    response = create(client, course, [{"name": "Nombre de séances", "target_value": 3, "unit": "séances"}])
    assert response.status_code == 422
