"""Cartes B30, B31, B33 : vue globale, liste des utilisateurs, détail et séances (administration)."""

import uuid

from app.core.security import create_access_token
from collections.abc import Iterator
from datetime import date, datetime, timedelta, timezone

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.deps import get_current_user
from app.main import app
from app.models import ExerciseLog, Objective, RecordedMetric, RefreshToken, SportActivity
from app.models.user import Role, User


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:
        yield client


def run(client: TestClient, coroutine_function, *args):
    """Exécute une fonction async (accès direct à la base) dans la boucle de l'app."""
    return client.portal.call(coroutine_function, *args)


def act_as(role: Role) -> User:
    user = User.model_construct(email=f"{role}@example.com", hashed_password="x", role=role, is_active=True)
    user.id = PydanticObjectId()
    app.dependency_overrides[get_current_user] = lambda: user
    return user


@pytest.fixture(autouse=True)
def admin() -> Iterator[User]:
    """Par défaut, chaque test est connecté en administrateur."""
    yield act_as(Role.ADMIN)
    app.dependency_overrides.clear()


@pytest.fixture
def tag() -> str:
    """Marqueur unique : isole les données de chaque test (la base peut contenir d'autres comptes)."""
    return uuid.uuid4().hex[:8]


@pytest.fixture
def athletes(client: TestClient, tag: str) -> Iterator[list[User]]:
    """Deux sportifs (dont un désactivé), une activité personnelle, des séances et un objectif en cours."""

    async def create() -> list[User]:
        lea = await User(first_name="Léa", last_name=f"Martin{tag}", email=f"lea-{tag}@example.com",
                         hashed_password="x", birth_date=date(1990, 1, 1), level="Débutant").insert()
        marc = await User(first_name="Marc", last_name=f"Dubois{tag}", email=f"marc-{tag}@example.com",
                          hashed_password="x", is_active=False).insert()
        activity = await SportActivity(name=f"Trail {tag}", user_id=lea.id).insert()
        now = datetime.now(timezone.utc)
        for days_ago in (1, 3, 10):
            await ExerciseLog(user_id=lea.id, activity_id=activity.id, date=now - timedelta(days=days_ago),
                              difficulty=2, metrics=[RecordedMetric(name="Distance", value=8.2, unit="km")]).insert()
        today = date.today()
        await Objective(user_id=lea.id, activity_id=activity.id, name="100 km",
                        start_date=today - timedelta(days=5), end_date=today + timedelta(days=20)).insert()
        await RefreshToken(user_id=lea.id, token_hash=f"hash-{tag}", expires_at=now + timedelta(days=1)).insert()
        return [lea, marc]

    users = run(client, create)
    yield users

    async def cleanup() -> None:
        for user in users:
            for model in (ExerciseLog, Objective, RefreshToken):
                await model.find(model.user_id == user.id).delete()
            await SportActivity.find(SportActivity.user_id == user.id).delete()
            await User.find(User.id == user.id).delete()

    run(client, cleanup)


# ---------------------------------------------------------------------------
# Droits
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/admin/stats", "/admin/users"])
def test_athlete_is_refused(client: TestClient, path: str) -> None:
    act_as(Role.SPORTIF)
    assert client.get(path).status_code == 403


# ---------------------------------------------------------------------------
# Vue globale (B30)
# ---------------------------------------------------------------------------


def test_stats_are_aggregated_and_anonymous(client: TestClient, athletes: list[User], tag: str) -> None:
    response = client.get("/admin/stats", params={"period_days": 30})
    assert response.status_code == 200
    stats = response.json()

    assert stats["users_total"] >= 2
    assert stats["users_disabled"] >= 1
    assert stats["users_active"] >= 1
    assert stats["sessions_period"] >= 3
    assert stats["objectives_in_progress"] >= 1
    assert len(stats["sessions_per_week"]) == 12
    assert sum(week["count"] for week in stats["sessions_per_week"]) >= 3
    share = next(s for s in stats["activity_breakdown"] if s["activity"] == f"Trail {tag}")
    assert share["count"] == 3
    # Aucune donnée personnelle dans la réponse
    assert "@" not in response.text
    assert tag not in response.text.replace(f"Trail {tag}", "")


def test_stats_period_is_bounded(client: TestClient) -> None:
    assert client.get("/admin/stats", params={"period_days": 1}).status_code == 422


# ---------------------------------------------------------------------------
# Liste des utilisateurs (B31)
# ---------------------------------------------------------------------------


def test_search_by_name_returns_rows_with_sessions(client: TestClient, athletes: list[User], tag: str) -> None:
    page = client.get("/admin/users", params={"q": f"martin{tag}"}).json()
    assert page["total"] == 1
    [row] = page["items"]
    assert row["email"] == f"lea-{tag}@example.com"
    assert row["sessions_count"] == 3
    assert row["activities"] == [f"Trail {tag}"]
    assert row["last_session_at"] is not None
    assert page["disabled_total"] >= 1


def test_search_by_email_and_status_filter(client: TestClient, athletes: list[User], tag: str) -> None:
    def emails(status: str) -> list[str]:
        page = client.get("/admin/users", params={"q": tag, "status": status}).json()
        return sorted(row["email"] for row in page["items"])

    assert emails("all") == [f"lea-{tag}@example.com", f"marc-{tag}@example.com"]
    assert emails("active") == [f"lea-{tag}@example.com"]
    assert emails("disabled") == [f"marc-{tag}@example.com"]


def test_pagination_keeps_total(client: TestClient, athletes: list[User], tag: str) -> None:
    page = client.get("/admin/users", params={"q": tag, "limit": 1, "skip": 1}).json()
    assert page["total"] == 2
    assert len(page["items"]) == 1
    assert (page["skip"], page["limit"]) == (1, 1)


def test_search_is_not_a_regex(client: TestClient, athletes: list[User]) -> None:
    page = client.get("/admin/users", params={"q": ".*"}).json()
    assert page["total"] == 0


# ---------------------------------------------------------------------------
# Détail et séances (B33)
# ---------------------------------------------------------------------------


def test_user_detail(client: TestClient, athletes: list[User]) -> None:
    lea = athletes[0]
    detail = client.get(f"/admin/users/{lea.id}").json()
    assert detail["sessions_count"] == 3
    assert detail["objectives_total"] == 1
    assert detail["objectives_in_progress"] == 1
    assert detail["level"] == "Débutant"
    assert detail["age"] >= 30


def test_user_sessions_are_paginated_most_recent_first(client: TestClient, athletes: list[User], tag: str) -> None:
    page = client.get(f"/admin/users/{athletes[0].id}/sessions", params={"limit": 2}).json()
    assert page["total"] == 3
    assert len(page["items"]) == 2
    first, second = page["items"]
    assert first["date"] > second["date"]
    assert first["activity"] == f"Trail {tag}"
    assert first["metrics"] == [{"name": "Distance", "value": 8.2, "unit": "km"}]


def test_unknown_user_is_404(client: TestClient) -> None:
    unknown = PydanticObjectId()
    assert client.get(f"/admin/users/{unknown}").status_code == 404
    assert client.get(f"/admin/users/{unknown}/sessions").status_code == 404


# ---------------------------------------------------------------------------
# Activation / désactivation et suppression
# ---------------------------------------------------------------------------


def test_deactivation_closes_sessions(client: TestClient, athletes: list[User]) -> None:
    lea = athletes[0]
    response = client.patch(f"/admin/users/{lea.id}", json={"is_active": False})
    assert response.status_code == 200
    assert response.json()["is_active"] is False

    async def active_tokens() -> int:
        return await RefreshToken.find(RefreshToken.user_id == lea.id, RefreshToken.revoked == False).count()  # noqa: E712

    assert run(client, active_tokens) == 0
    assert client.patch(f"/admin/users/{lea.id}", json={"is_active": True}).json()["is_active"] is True


def test_admin_cannot_change_own_account(client: TestClient, admin: User) -> None:
    assert client.patch(f"/admin/users/{admin.id}", json={"is_active": False}).status_code == 400
    assert client.delete(f"/admin/users/{admin.id}").status_code == 400



def test_delete_archives_user_and_preserves_data(
    client: TestClient, athletes: list[User], tag: str
) -> None:
    lea = athletes[0]

    response = client.delete(f"/admin/users/{lea.id}")
    assert response.status_code == 204

    async def check_data() -> dict:
        user = await User.get(lea.id)
        return {
            "user_exists": user is not None,
            "archived_at": user.archived_at if user else None,
            "is_active": user.is_active if user else None,
            "sessions": await ExerciseLog.find(
                ExerciseLog.user_id == lea.id
            ).count(),
            "objectives": await Objective.find(
                Objective.user_id == lea.id
            ).count(),
            "activities": await SportActivity.find(
                SportActivity.user_id == lea.id
            ).count(),
            "revoked_tokens": await RefreshToken.find(
                RefreshToken.user_id == lea.id,
                RefreshToken.revoked == True,  # noqa: E712
            ).count(),
        }

    result = run(client, check_data)

    assert result["user_exists"] is True
    assert result["archived_at"] is not None
    assert result["is_active"] is False
    assert result["sessions"] == 3
    assert result["objectives"] == 1
    assert result["activities"] == 1
    assert result["revoked_tokens"] == 1

    # L'utilisateur archivé est exclu de la liste par défaut
    default_page = client.get(
        "/admin/users", params={"q": tag}
    ).json()
    assert default_page["total"] == 1
    assert all(row["id"] != str(lea.id) for row in default_page["items"])

    # Il reste accessible avec status=archived
    archived_page = client.get(
        "/admin/users",
        params={"q": tag, "status": "archived"},
    ).json()

    assert archived_page["total"] == 1
    assert archived_page["items"][0]["id"] == str(lea.id)

def test_archived_user_cannot_use_existing_access_token(
    client: TestClient,
    athletes: list[User],
) -> None:
    """Un access token émis avant l'archivage ne doit plus être utilisable."""
    user = athletes[0]

    token = create_access_token(str(user.id), user.role.value)
    headers = {"Authorization": f"Bearer {token}"}

    # Désactiver temporairement le mock administrateur.
    admin_override = app.dependency_overrides.pop(get_current_user)

    # Le vrai mécanisme d'authentification doit accepter le token.
    response = client.get("/users/me", headers=headers)
    assert response.status_code == 200

    # Restaurer le mock pour pouvoir utiliser la route d'administration.
    app.dependency_overrides[get_current_user] = admin_override

    archive_response = client.delete(f"/admin/users/{user.id}")
    assert archive_response.status_code == 204

    # Retirer à nouveau le mock : on teste le vrai mécanisme d'authentification.
    app.dependency_overrides.pop(get_current_user)

    response = client.get("/users/me", headers=headers)
    assert response.status_code == 401

def test_restore_archived_user(
    client: TestClient, athletes: list[User]
) -> None:
    lea = athletes[0]

    # Primero archivamos
    assert client.delete(f"/admin/users/{lea.id}").status_code == 204

    # Después restauramos
    response = client.patch(
        f"/admin/users/{lea.id}",
        json={"archived": False},
    )

    assert response.status_code == 200
    assert response.json()["is_active"] is True

    async def check_restoration() -> User | None:
        return await User.get(lea.id)

    restored = run(client, check_restoration)

    assert restored is not None
    assert restored.archived_at is None
    assert restored.is_active is True

    # La cuenta vuelve al listado normal
    page = client.get(
        "/admin/users", params={"q": lea.email}
    ).json()

    assert page["total"] == 1

