"""Carte B34 : journal d'audit des actions d'administration."""

import uuid
from collections.abc import Iterator

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.deps import get_current_user
from app.main import app
from app.models import AdminAuditLog, AuditAction
from app.models.user import Role, User
from app.services.audit import record_admin_action


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:
        yield client


def run(client: TestClient, coroutine_function, *args):
    """Exécute une fonction async (accès direct à la base) dans la boucle de l'app."""
    return client.portal.call(coroutine_function, *args)


def act_as(role: Role) -> User:
    user = User.model_construct(email=f"{role}-{uuid.uuid4().hex[:6]}@example.com",
                                hashed_password="x", role=role, is_active=True)
    user.id = PydanticObjectId()
    app.dependency_overrides[get_current_user] = lambda: user
    return user


@pytest.fixture(autouse=True)
def admin() -> Iterator[User]:
    """Par défaut, chaque test est connecté en administrateur."""
    yield act_as(Role.ADMIN)
    app.dependency_overrides.clear()


@pytest.fixture
def athlete(client: TestClient) -> Iterator[User]:
    """Un sportif neuf ; supprimé à la fin avec ses entrées du journal."""
    user = run(client, User(email=f"audit-{uuid.uuid4().hex[:8]}@example.com", hashed_password="x").insert)
    yield user

    async def cleanup() -> None:
        await AdminAuditLog.find(AdminAuditLog.target_id == user.id).delete()
        await User.find(User.id == user.id).delete()

    run(client, cleanup)


def journal(client: TestClient, user: User, **params) -> dict:
    response = client.get("/admin/audit", params={"target_id": str(user.id), **params})
    assert response.status_code == 200
    return response.json()


def actions(client: TestClient, user: User) -> list[str]:
    """Actions enregistrées sur ce compte, de la plus ancienne à la plus récente."""
    return [entry["action"] for entry in reversed(journal(client, user)["items"])]


# ---------------------------------------------------------------------------
# Droits
# ---------------------------------------------------------------------------


def test_athlete_cannot_read_the_journal(client: TestClient) -> None:
    act_as(Role.SPORTIF)
    assert client.get("/admin/audit").status_code == 403


# ---------------------------------------------------------------------------
# Actions enregistrées
# ---------------------------------------------------------------------------


def test_viewing_a_user_is_recorded(client: TestClient, admin: User, athlete: User) -> None:
    client.get(f"/admin/users/{athlete.id}")
    [entry] = journal(client, athlete)["items"]
    assert entry["action"] == "user.viewed"
    assert entry["admin_id"] == str(admin.id)
    assert entry["admin_email"] == admin.email
    assert entry["target_type"] == "user"
    assert entry["target_label"] == athlete.email


def test_listing_users_and_sessions_is_not_recorded(client: TestClient, athlete: User) -> None:
    client.get("/admin/users", params={"q": athlete.email})
    client.get(f"/admin/users/{athlete.id}/sessions")
    assert journal(client, athlete)["total"] == 0


def test_deactivation_and_reactivation_are_recorded(client: TestClient, athlete: User) -> None:
    client.patch(f"/admin/users/{athlete.id}", json={"is_active": False})
    client.patch(f"/admin/users/{athlete.id}", json={"is_active": True})
    assert actions(client, athlete) == ["user.deactivated", "user.reactivated"]


def test_no_entry_when_nothing_changes(client: TestClient, athlete: User) -> None:
    client.patch(f"/admin/users/{athlete.id}", json={"is_active": True})  # déjà actif
    client.patch(f"/admin/users/{athlete.id}", json={"role": "sportif"})  # déjà sportif
    assert journal(client, athlete)["total"] == 0


def test_role_change_is_recorded_with_details(client: TestClient, athlete: User) -> None:
    client.patch(f"/admin/users/{athlete.id}", json={"role": "admin"})
    [entry] = journal(client, athlete)["items"]
    assert entry["action"] == "user.role_changed"
    assert entry["details"] == "sportif → admin"


def test_archiving_is_recorded_and_stays_readable(client: TestClient, athlete: User) -> None:
    assert client.delete(f"/admin/users/{athlete.id}").status_code == 204
    [entry] = journal(client, athlete)["items"]
    assert entry["action"] == "user.archived"
    assert entry["target_label"] == athlete.email  # le compte n'existe plus, le libellé reste


def test_refused_action_is_not_recorded(client: TestClient, admin: User) -> None:
    assert client.patch(f"/admin/users/{admin.id}", json={"is_active": False}).status_code == 400
    response = client.get("/admin/audit", params={"target_id": str(admin.id)})
    assert response.json()["total"] == 0


# ---------------------------------------------------------------------------
# Lecture du journal : ordre, filtres, pagination
# ---------------------------------------------------------------------------


def test_journal_is_most_recent_first_and_paginated(client: TestClient, athlete: User) -> None:
    client.get(f"/admin/users/{athlete.id}")
    client.patch(f"/admin/users/{athlete.id}", json={"is_active": False})
    client.patch(f"/admin/users/{athlete.id}", json={"is_active": True})

    page = journal(client, athlete, limit=2)
    assert page["total"] == 3
    assert [e["action"] for e in page["items"]] == ["user.reactivated", "user.deactivated"]
    assert [e["action"] for e in journal(client, athlete, skip=2)["items"]] == ["user.viewed"]


def test_filter_by_action(client: TestClient, athlete: User) -> None:
    client.get(f"/admin/users/{athlete.id}")
    client.patch(f"/admin/users/{athlete.id}", json={"is_active": False})
    page = journal(client, athlete, action="user.deactivated")
    assert page["total"] == 1
    assert client.get("/admin/audit", params={"action": "inconnue"}).status_code == 422


def test_record_admin_action_for_the_catalog(client: TestClient, admin: User) -> None:
    """La fonction est réutilisable par les autres routes d'administration (ex. catalogue, #44)."""
    activity_id = PydanticObjectId()

    async def record() -> None:
        await record_admin_action(admin, AuditAction.CATALOG_ACTIVITY_ARCHIVED, "activity",
                                  target_id=activity_id, target_label="Course à pied")

    run(client, record)
    response = client.get("/admin/audit", params={"target_id": str(activity_id)})
    [entry] = response.json()["items"]
    assert (entry["action"], entry["target_type"], entry["target_label"]) == (
        "catalog.activity_archived", "activity", "Course à pied")
    run(client, AdminAuditLog.find(AdminAuditLog.target_id == activity_id).delete)
