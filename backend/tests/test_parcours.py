"""Parcours complet d'un sportif par l'API, temps de réponse (< 2 s, < 1 s) et cloisonnement entre comptes (RG1).

Contrairement aux autres tests, aucun utilisateur n'est simulé : on passe par l'inscription et les jetons réels.
"""

import time
import uuid
from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import ExerciseLog, Objective, RefreshToken, SportActivity, User

PASSWORD = "Motdepasse123"
PAGE_MAX_SECONDS = 2  # affichage d'une page
SAVE_MAX_SECONDS = 1  # enregistrement d'une séance


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


@pytest.fixture
def accounts(client: TestClient) -> Iterator[list[tuple[str, dict]]]:
    """Deux sportifs inscrits et connectés : leur e-mail et leurs en-têtes d'authentification."""
    emails = [f"parcours-{uuid.uuid4().hex}@example.com" for _ in range(2)]
    headers = []
    for email in emails:
        body = {"email": email, "first_name": "Test", "password": PASSWORD, "health_data_consent": True}
        assert client.post("/auth/register", json=body).status_code == 201
        token = client.post("/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
        headers.append({"Authorization": f"Bearer {token}"})
    yield list(zip(emails, headers))

    async def cleanup() -> None:
        for email in emails:
            user = await User.find_one(User.email == email)
            if user is None:
                continue
            for model in (ExerciseLog, Objective, RefreshToken, SportActivity):
                await model.find(model.user_id == user.id).delete()
            await user.delete()

    client.portal.call(cleanup)


def timed(call, *args, **kwargs):
    start = time.perf_counter()
    response = call(*args, **kwargs)
    return response, time.perf_counter() - start


def course_id(client: TestClient, headers: dict) -> str:
    return next(a["id"] for a in client.get("/activities", headers=headers).json() if a["name"] == "Course à pied")


def test_parcours_complet_du_sportif(client: TestClient, accounts) -> None:
    email, me = accounts[0]
    today = date.today()

    # Profil sportif (B2) et activités choisies (B3)
    assert client.patch("/users/me", json={"height": 168, "weight": 61}, headers=me).status_code == 200
    assert client.get("/users/me", headers=me).json()["health_data_consent"] is True
    course = course_id(client, me)
    assert client.patch("/users/me", json={"chosen_activity_ids": [course]}, headers=me).status_code == 200

    # Objectif (B17) puis séance obligée de saisir la distance (B20, RG5)
    objective = {
        "activity_id": course,
        "start_date": str(today - timedelta(days=6)),
        "end_date": str(today + timedelta(days=24)),
        "metrics": [{"name": "Distance", "target_value": 100, "unit": "km"}],
    }
    created = client.post("/objectives", json=objective, headers=me)
    assert created.status_code == 201
    log = {"activity_id": course, "date": f"{today}T07:00:00Z", "difficulty": 2, "note": "sortie au parc"}
    assert client.post("/exercise-logs", json={**log, "metrics": []}, headers=me).status_code == 422

    full = {**log, "metrics": [{"name": "Distance", "value": 10, "unit": "km"}, {"name": "Durée", "value": 55, "unit": "min"}]}
    saved, seconds = timed(client.post, "/exercise-logs", json=full, headers=me)
    assert saved.status_code == 201
    assert seconds < SAVE_MAX_SECONDS

    # Avancement (B22), journal, recherche (B15) et export (B6)
    progress = client.get(f"/objectives/{created.json()['id']}", headers=me).json()
    assert (progress["progress"], progress["sessions_count"]) == (10, 1)
    assert [entry["_id"] for entry in client.get("/exercise-logs", headers=me).json()] == [saved.json()["_id"]]
    assert len(client.get("/exercise-logs/search", params={"q": "parc"}, headers=me).json()) == 1
    assert "sortie au parc" in client.get("/users/me/export", params={"format": "json"}, headers=me).text

    # Archivage du compte (B5) : plus de connexion possible
    response = client.request("DELETE", "/users/me", json={"password": PASSWORD}, headers=me)
    assert response.status_code == 200
    assert client.post("/auth/login", json={"email": email, "password": PASSWORD}).status_code == 403


@pytest.mark.parametrize(
    "path",
    ["/users/me", "/activities", "/exercise-logs", "/objectives", "/metrics"],
)
def test_pages_load_quickly(client: TestClient, accounts, path: str) -> None:
    response, seconds = timed(client.get, path, headers=accounts[0][1])
    assert response.status_code == 200
    assert seconds < PAGE_MAX_SECONDS


def test_un_sportif_ne_voit_jamais_les_donnees_d_un_autre(client: TestClient, accounts) -> None:  # RG1
    (_, alice), (_, bob) = accounts
    course = course_id(client, alice)
    log = client.post(
        "/exercise-logs",
        json={"activity_id": course, "date": "2026-01-10T07:00:00Z", "difficulty": 1, "metrics": []},
        headers=alice,
    ).json()
    objective = client.post(
        "/objectives",
        json={"activity_id": course, "start_date": "2026-01-01", "end_date": "2026-01-31",
              "metrics": [{"name": "Distance", "target_value": 50, "unit": "km"}]},
        headers=alice,
    ).json()
    personal = client.post("/activities", json={"name": f"Perso {uuid.uuid4().hex[:6]}"}, headers=alice).json()

    # Bob ne voit rien d'Alice…
    assert client.get("/exercise-logs", headers=bob).json() == []
    assert client.get("/objectives", headers=bob).json() == []
    assert client.get(f"/objectives/{objective['id']}", headers=bob).status_code == 404
    assert client.get("/exercise-logs/search", params={"q": "Course"}, headers=bob).json() == []
    assert personal["id"] not in [a["id"] for a in client.get("/activities", headers=bob).json()]

    # …et ne peut rien modifier
    body = {"activity_id": course, "date": "2026-01-10T07:00:00Z", "difficulty": 3, "metrics": []}
    assert client.put(f"/exercise-logs/{log['_id']}", json=body, headers=bob).status_code == 404
    assert client.delete(f"/exercise-logs/{log['_id']}", headers=bob).status_code == 404
    assert client.post(f"/objectives/{objective['id']}/abandon", headers=bob).status_code == 404
    assert client.get("/admin/users", headers=bob).status_code == 403

    # Les données d'Alice sont intactes
    assert client.get(f"/objectives/{objective['id']}", headers=alice).json()["status"] != "abandonne"
    assert len(client.get("/exercise-logs", headers=alice).json()) == 1
