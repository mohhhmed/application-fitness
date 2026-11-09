"""Fréquence hebdomadaire cible des activités favorites."""

from collections.abc import Iterator

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.models.activity_frequency import ActivityFrequency
from app.models.sport_activity import SportActivity
from app.models.user import User


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


@pytest.fixture
def me(client: TestClient) -> Iterator[User]:
    user = User(
        email=f"{PydanticObjectId()}@example.com",
        hashed_password="x",
    )
    client.portal.call(user.insert)
    app.dependency_overrides[get_current_user] = lambda: user

    yield user

    async def cleanup() -> None:
        frequencies = await ActivityFrequency.find(
            ActivityFrequency.user_id == user.id
        ).to_list()

        for frequency in frequencies:
            await frequency.delete()

        personal_activities = await SportActivity.find(
            SportActivity.user_id == user.id
        ).to_list()

        for activity in personal_activities:
            await activity.delete()

        await user.delete()

    client.portal.call(cleanup)
    app.dependency_overrides.clear()


def catalogue_id(client: TestClient, name: str = "Yoga") -> str:
    async def find() -> SportActivity | None:
        return await SportActivity.find_one(
            SportActivity.name == name,
            SportActivity.user_id == None,  # noqa: E711
        )

    activity = client.portal.call(find)
    assert activity is not None
    return str(activity.id)


def choose_activity(client: TestClient, me: User) -> str:
    activity_id = catalogue_id(client)
    me.chosen_activity_ids = [PydanticObjectId(activity_id)]
    client.portal.call(me.save)
    return activity_id


def test_list_frequencies_is_empty(client: TestClient, me: User) -> None:
    response = client.get("/activity-frequencies")

    assert response.status_code == 200
    assert response.json() == []


def test_create_frequency(client: TestClient, me: User) -> None:
    activity_id = choose_activity(client, me)

    response = client.put(
        "/activity-frequencies",
        json={"activity_id": activity_id, "target_per_week": 3},
    )

    assert response.status_code == 200
    assert response.json()["activity_id"] == activity_id
    assert response.json()["target_per_week"] == 3

def test_personal_activity_can_have_frequency(
    client: TestClient, me: User
) -> None:
    async def create_activity() -> SportActivity:
        activity = SportActivity(
            name="Escalade personnelle",
            user_id=me.id,
        )
        await activity.insert()
        return activity

    activity = client.portal.call(create_activity)

    response = client.put(
        "/activity-frequencies",
        json={
            "activity_id": str(activity.id),
            "target_per_week": 4,
        },
    )

    assert response.status_code == 200
    assert response.json()["activity_id"] == str(activity.id)
    assert response.json()["target_per_week"] == 4


def test_update_existing_frequency(client: TestClient, me: User) -> None:
    activity_id = choose_activity(client, me)

    client.put(
        "/activity-frequencies",
        json={"activity_id": activity_id, "target_per_week": 2},
    )

    response = client.put(
        "/activity-frequencies",
        json={"activity_id": activity_id, "target_per_week": 4},
    )

    assert response.status_code == 200
    assert response.json()["target_per_week"] == 4

    frequencies = client.get("/activity-frequencies").json()
    assert len(frequencies) == 1


def test_frequency_requires_favorite_activity(
    client: TestClient, me: User
) -> None:
    activity_id = catalogue_id(client)

    response = client.put(
        "/activity-frequencies",
        json={"activity_id": activity_id, "target_per_week": 3},
    )

    assert response.status_code == 400


def test_frequency_must_be_positive(
    client: TestClient, me: User
) -> None:
    activity_id = choose_activity(client, me)

    response = client.put(
        "/activity-frequencies",
        json={"activity_id": activity_id, "target_per_week": 0},
    )

    assert response.status_code == 422


def test_delete_frequency(client: TestClient, me: User) -> None:
    activity_id = choose_activity(client, me)

    client.put(
        "/activity-frequencies",
        json={"activity_id": activity_id, "target_per_week": 3},
    )

    response = client.delete(f"/activity-frequencies/{activity_id}")

    assert response.status_code == 204
    assert client.get("/activity-frequencies").json() == []


def test_delete_unknown_frequency_returns_404(
    client: TestClient, me: User
) -> None:
    response = client.delete(
        f"/activity-frequencies/{PydanticObjectId()}"
    )

    assert response.status_code == 404


def test_frequency_routes_require_login(client: TestClient) -> None:
    activity_id = str(PydanticObjectId())

    assert client.get("/activity-frequencies").status_code == 401

    assert client.put(
        "/activity-frequencies",
        json={"activity_id": activity_id, "target_per_week": 3},
    ).status_code == 401

    assert client.delete(
        f"/activity-frequencies/{activity_id}"
    ).status_code == 401

def test_removing_favorite_activity_deletes_its_frequency(
    client: TestClient, me: User
) -> None:
    yoga_id = catalogue_id(client, "Yoga")
    running_id = catalogue_id(client, "Course à pied")

    me.chosen_activity_ids = [
        PydanticObjectId(yoga_id),
        PydanticObjectId(running_id),
    ]
    client.portal.call(me.save)

    # Configure les fréquences des deux activités.
    for activity_id, target in [(yoga_id, 3), (running_id, 2)]:
        response = client.put(
            "/activity-frequencies",
            json={
                "activity_id": activity_id,
                "target_per_week": target,
            },
        )
        assert response.status_code == 200

    # Retire la course à pied des favoris.
    response = client.patch(
        "/users/me",
        json={"chosen_activity_ids": [yoga_id]},
    )

    assert response.status_code == 200

    # Seule la fréquence du yoga doit rester.
    frequencies = client.get("/activity-frequencies").json()

    assert len(frequencies) == 1
    assert frequencies[0]["activity_id"] == yoga_id
    assert frequencies[0]["target_per_week"] == 3