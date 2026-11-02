"""Carte B9 : catalogue des métriques, métriques suivies par activité, valeurs saisies, RG9."""

from collections.abc import Iterator
from datetime import datetime, timezone

import pytest
from beanie import PydanticObjectId
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.deps import get_current_user
from app.main import app
from app.models import ExerciseLog, Metric, RecordedMetric, SportActivity
from app.models.user import Role, User
from app.schemas.metric import MetricValueIn
from app.services.metric import parse_value, to_recorded_metrics


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    # Chaque TestClient tourne dans sa propre boucle asyncio, et le client MongoDB reste lié
    # à la première qui l'a utilisé (ex. test_health.py) : on en crée un neuf pour ce fichier.
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    # Le "with" déclenche le démarrage de l'app : connexion à MongoDB et seed du catalogue
    with TestClient(app) as client:
        yield client


def login_as(role: Role = Role.SPORTIF) -> PydanticObjectId:
    """Se fait passer pour un utilisateur connecté (comme les tests des activités) et renvoie son id."""
    user = User.model_construct(email="test@example.com", hashed_password="x", role=role, is_active=True)
    user.id = PydanticObjectId()
    app.dependency_overrides[get_current_user] = lambda: user
    return user.id


@pytest.fixture(autouse=True)
def logged_in_athlete() -> Iterator[None]:
    """Par défaut, chaque test est connecté en sportif."""
    login_as(Role.SPORTIF)
    yield
    app.dependency_overrides.clear()


def run(client: TestClient, coroutine_function, *args):
    """Exécute une fonction async (accès direct à la base) dans la boucle de l'app."""
    return client.portal.call(coroutine_function, *args)


def metric_id(client: TestClient, name: str) -> str:
    return next(metric["id"] for metric in client.get("/metrics").json() if metric["name"] == name)


def activity_id(client: TestClient, name: str) -> str:
    async def find() -> SportActivity | None:
        return await SportActivity.find_one(SportActivity.name == name, SportActivity.user_id == None)  # noqa: E711

    return str(run(client, find).id)


# ---------------------------------------------------------------------------
# Catalogue et choix des métriques par activité
# ---------------------------------------------------------------------------


def test_catalog_lists_metrics_with_unit(client: TestClient) -> None:
    response = client.get("/metrics")
    assert response.status_code == 200
    metrics = {metric["name"]: metric for metric in response.json()}
    assert metrics["Distance"]["unit"] == "km"
    assert metrics["Allure"]["kind"] == "pace"


def test_choose_tracked_metrics_for_activity(client: TestClient) -> None:
    login_as()  # utilisateur neuf : aucune donnée existante
    url = f"/activities/{activity_id(client, 'Vélo')}/metrics"
    assert client.get(url).json() == []

    chosen = [metric_id(client, "Durée"), metric_id(client, "Distance"), metric_id(client, "Durée")]
    response = client.put(url, json={"metric_ids": chosen})
    assert response.status_code == 200
    assert [metric["name"] for metric in response.json()] == ["Durée", "Distance"]  # ordre gardé, sans doublon

    # Le formulaire de séance relit ces champs avec leur unité
    assert [(m["name"], m["unit"]) for m in client.get(url).json()] == [("Durée", "min"), ("Distance", "km")]

    # Un nouveau choix remplace le précédent
    client.put(url, json={"metric_ids": [metric_id(client, "Dénivelé positif")]})
    assert [metric["name"] for metric in client.get(url).json()] == ["Dénivelé positif"]


def test_choose_unknown_metric_or_activity(client: TestClient) -> None:
    unknown = str(PydanticObjectId())
    url = f"/activities/{activity_id(client, 'Vélo')}/metrics"
    assert client.put(url, json={"metric_ids": [unknown]}).status_code == 404
    assert client.get(f"/activities/{unknown}/metrics").status_code == 404


# ---------------------------------------------------------------------------
# Valeurs saisies dans une séance
# ---------------------------------------------------------------------------

# (nom, unité, format) : les Metric sont créées dans les tests, une fois la base connectée
DISTANCE = ("Distance", "km", "number")
REPS = ("Répétitions", "reps", "integer")
DURATION = ("Durée", "min", "duration")
PACE = ("Allure", "min/km", "pace")


@pytest.mark.parametrize(
    ("metric", "raw", "expected"),
    [
        (DISTANCE, 8.2, 8.2),
        (DISTANCE, "8,2", 8.2),
        (REPS, "12", 12),
        (DURATION, "1:05:30", 65.5),
        (DURATION, "42:00", 42),
        (PACE, "5:30", 5.5),
    ],
)
def test_valid_values(client: TestClient, metric: tuple[str, str, str], raw, expected: float) -> None:
    name, unit, kind = metric
    assert parse_value(Metric(name=name, unit=unit, kind=kind), raw) == pytest.approx(expected)


@pytest.mark.parametrize(
    ("metric", "raw"),
    [
        (DISTANCE, -3),
        (DISTANCE, 0),
        (DISTANCE, "abc"),
        (DISTANCE, "nan"),
        (REPS, 2.5),
        (DURATION, "42"),
        (DURATION, "0:75"),
        (DURATION, "0:00"),
        (PACE, "5h30"),
        (PACE, "5:60"),
    ],
)
def test_invalid_values_are_refused(client: TestClient, metric: tuple[str, str, str], raw) -> None:
    name, unit, kind = metric
    with pytest.raises(HTTPException) as error:
        parse_value(Metric(name=name, unit=unit, kind=kind), raw)
    assert error.value.status_code == 422
    assert name in error.value.detail


def test_values_take_name_and_unit_from_catalog(client: TestClient) -> None:
    values = [
        MetricValueIn(metric_id=metric_id(client, "Distance"), value="10,5"),
        MetricValueIn(metric_id=metric_id(client, "Allure"), value="5:15"),
    ]
    recorded = run(client, to_recorded_metrics, values)
    assert [(m.name, m.value, m.unit) for m in recorded] == [("Distance", 10.5, "km"), ("Allure", 5.25, "min/km")]

    # Sans objectif actif, aucune métrique n'est obligatoire (RG5, B21)
    assert run(client, to_recorded_metrics, []) == []


def test_same_metric_twice_is_refused(client: TestClient) -> None:
    distance = metric_id(client, "Distance")
    values = [MetricValueIn(metric_id=distance, value=5), MetricValueIn(metric_id=distance, value=6)]
    with pytest.raises(HTTPException) as error:
        run(client, to_recorded_metrics, values)
    assert error.value.status_code == 422


# ---------------------------------------------------------------------------
# RG9 : l'unité ne change plus une fois des valeurs saisies
# ---------------------------------------------------------------------------


def test_unit_locked_once_used(client: TestClient) -> None:
    login_as(Role.ADMIN)
    metric = run(client, Metric(name=f"Test RG9 {PydanticObjectId()}", unit="m", kind="number").insert)
    url = f"/metrics/{metric.id}"
    log = None
    try:
        # Pas encore utilisée : l'unité peut changer
        response = client.patch(url, json={"unit": "km"})
        assert response.status_code == 200
        assert response.json()["unit"] == "km"

        log = run(
            client,
            ExerciseLog(
                user_id=PydanticObjectId(),
                activity_id=PydanticObjectId(),
                date=datetime.now(timezone.utc),
                metrics=[RecordedMetric(name=metric.name, value=3, unit="km")],
            ).insert,
        )

        # Utilisée par une séance : changement refusé, même unité acceptée
        response = client.patch(url, json={"unit": "m"})
        assert response.status_code == 409
        assert "km" in response.json()["detail"]
        assert client.patch(url, json={"unit": "km"}).status_code == 200
    finally:
        if log:
            run(client, log.delete)
        run(client, metric.delete)


def test_duration_unit_must_be_a_time_unit(client: TestClient) -> None:
    login_as(Role.ADMIN)
    response = client.patch(f"/metrics/{metric_id(client, 'Durée')}", json={"unit": "km"})
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Enregistrement d'une séance : métriques contrôlées par le catalogue
# ---------------------------------------------------------------------------


def post_log(client: TestClient, metrics: list[dict]):
    body = {
        "date": "2026-10-01T08:00:00Z",
        "difficulty": 2,
        "activity_id": activity_id(client, "Course à pied"),
        "metrics": metrics,
    }
    return client.post("/exercise-logs", json=body)


def test_session_with_valid_metrics_is_saved(client: TestClient) -> None:
    metrics = [{"name": "Distance", "value": 8.2, "unit": "km"}, {"name": "Durée", "value": 42, "unit": "min"}]
    assert post_log(client, metrics).status_code == 201
    assert post_log(client, []).status_code == 201  # sans objectif actif, saisie libre (RG5, B21)


def test_session_with_wrong_unit_is_refused(client: TestClient) -> None:
    response = post_log(client, [{"name": "Distance", "value": 5000, "unit": "m"}])
    assert response.status_code == 409  # RG9
    assert "km" in response.json()["detail"]


@pytest.mark.parametrize(
    "metric",
    [
        {"name": "Distance", "value": -3, "unit": "km"},
        {"name": "Distance", "value": 0, "unit": "km"},
        {"name": "Répétitions", "value": 2.5, "unit": "reps"},
        {"name": "Vitesse du vent", "value": 3, "unit": "km/h"},
    ],
)
def test_session_with_invalid_metric_is_refused(client: TestClient, metric: dict) -> None:
    assert post_log(client, [metric]).status_code == 422


def test_session_with_same_metric_twice_is_refused(client: TestClient) -> None:
    metric = {"name": "Distance", "value": 5, "unit": "km"}
    assert post_log(client, [metric, metric]).status_code == 422


# ---------------------------------------------------------------------------
# Droits : connexion obligatoire, catalogue modifiable par l'administrateur seulement
# ---------------------------------------------------------------------------


def test_athlete_cannot_change_a_unit(client: TestClient) -> None:
    response = client.patch(f"/metrics/{metric_id(client, 'Distance')}", json={"unit": "m"})
    assert response.status_code == 403


def test_routes_require_login(client: TestClient) -> None:
    app.dependency_overrides.clear()
    assert client.get("/metrics").status_code == 401
    assert client.get(f"/activities/{PydanticObjectId()}/metrics").status_code == 401


# ---------------------------------------------------------------------------
# Métriques personnelles
# ---------------------------------------------------------------------------


def delete_metric(client: TestClient, created_id: str) -> None:
    async def delete() -> None:
        metric = await Metric.get(PydanticObjectId(created_id))
        if metric:
            await metric.delete()

    run(client, delete)


def test_user_creates_a_personal_metric_and_only_sees_his_own(client: TestClient) -> None:
    owner_id = login_as()
    name = f"Pompes test {PydanticObjectId()}"
    response = client.post("/metrics", json={"name": f"  {name}  ", "unit": "reps", "kind": "integer"})
    created_id = response.json()["id"]
    try:
        assert response.status_code == 201
        assert response.json()["name"] == name  # espaces retirés
        assert response.json()["user_id"] == str(owner_id)
        assert name in [metric["name"] for metric in client.get("/metrics").json()]

        login_as()  # un autre utilisateur ne la voit pas
        assert name not in [metric["name"] for metric in client.get("/metrics").json()]
    finally:
        delete_metric(client, created_id)


def test_personal_metric_can_be_tracked_only_by_its_owner(client: TestClient) -> None:
    login_as()
    created = client.post("/metrics", json={"name": f"Gainage test {PydanticObjectId()}", "unit": "s"}).json()
    try:
        url = f"/activities/{activity_id(client, 'Vélo')}/metrics"
        assert client.put(url, json={"metric_ids": [created["id"]]}).status_code == 200

        login_as()
        assert client.put(url, json={"metric_ids": [created["id"]]}).status_code == 404
    finally:
        delete_metric(client, created["id"])


def test_personal_metric_name_must_be_free(client: TestClient) -> None:
    response = client.post("/metrics", json={"name": "Distance", "unit": "km"})
    assert response.status_code == 409


def test_personal_metric_is_checked_like_the_others(client: TestClient) -> None:
    assert client.post("/metrics", json={"name": "", "unit": "km"}).status_code == 422
    assert client.post("/metrics", json={"name": "Sans unité", "unit": " "}).status_code == 422
    # Une durée doit rester en s, min ou h
    assert client.post("/metrics", json={"name": "Durée test", "unit": "km", "kind": "duration"}).status_code == 422


def test_owner_changes_his_unit_until_it_is_used(client: TestClient) -> None:
    login_as()
    created = client.post("/metrics", json={"name": f"Saut test {PydanticObjectId()}", "unit": "cm"}).json()
    log = None
    try:
        assert client.patch(f"/metrics/{created['id']}", json={"unit": "m"}).status_code == 200

        log = run(
            client,
            ExerciseLog(
                user_id=PydanticObjectId(),
                activity_id=PydanticObjectId(),
                date=datetime.now(timezone.utc),
                metrics=[RecordedMetric(name=created["name"], value=2, unit="m")],
            ).insert,
        )
        assert client.patch(f"/metrics/{created['id']}", json={"unit": "cm"}).status_code == 409  # RG9

        login_as()  # un autre utilisateur n'y a pas accès
        assert client.patch(f"/metrics/{created['id']}", json={"unit": "cm"}).status_code == 404
    finally:
        if log:
            run(client, log.delete)
        delete_metric(client, created["id"])
