import asyncio
from unittest.mock import AsyncMock, patch

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient

from app.crud.sport_activity import (
    archive_personal_activity,
    create_personal_activity,
    normalize_activity_name,
    update_personal_activity,
)
from app.main import app
from app.models.sport_activity import SportActivity


def test_list_activities_returns_catalogue() -> None:
    activities = [
        SportActivity(
            name="Course à pied",
            user_id=None,
            is_archived=False,
        )
    ]

    with (
        patch("app.main.init_db", new_callable=AsyncMock),
        patch("app.main.seed_if_empty", new_callable=AsyncMock),
        patch(
            "app.api.sport_activity.list_available_activities",
            new_callable=AsyncMock,
            return_value=activities,
        ),
    ):
        response = TestClient(app).get("/activities")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["name"] == "Course à pied"
    assert response.json()[0]["is_archived"] is False


def test_normalize_activity_name() -> None:
    assert normalize_activity_name("  Course   à pied  ") == "Course à pied"


def test_create_personal_activity_normalizes_name() -> None:
    user_id = PydanticObjectId()

    async def run_test() -> SportActivity:
        with (
            patch(
                "app.crud.sport_activity.SportActivity.find",
                return_value=AsyncMock(
                    to_list=AsyncMock(return_value=[])
                ),
            ),
            patch(
                "app.crud.sport_activity.SportActivity.insert",
                new_callable=AsyncMock,
            ),
        ):
            return await create_personal_activity("  Natation  ", user_id)

    activity = asyncio.run(run_test())

    assert activity.name == "Natation"
    assert activity.user_id == user_id
    assert activity.is_archived is False


def test_create_personal_activity_rejects_duplicate() -> None:
    user_id = PydanticObjectId()
    existing = SportActivity(
        name="Natation",
        user_id=user_id,
        is_archived=False,
    )

    async def run_test() -> None:
        with patch(
            "app.crud.sport_activity.SportActivity.find",
            return_value=AsyncMock(
                to_list=AsyncMock(return_value=[existing])
            ),
        ):
            with pytest.raises(ValueError, match="existe déjà"):
                await create_personal_activity("  NATATION ", user_id)

    asyncio.run(run_test())


def test_update_personal_activity_changes_name() -> None:
    user_id = PydanticObjectId()
    activity = SportActivity(
        name="Course",
        user_id=user_id,
        is_archived=False,
    )
    activity.id = PydanticObjectId()

    async def run_test() -> SportActivity | None:
        with (
            patch(
                "app.crud.sport_activity.SportActivity.find_one",
                new_callable=AsyncMock,
                return_value=activity,
            ),
            patch(
                "app.crud.sport_activity.SportActivity.find",
                return_value=AsyncMock(
                    to_list=AsyncMock(return_value=[activity])
                ),
            ),
            patch(
                "app.crud.sport_activity.SportActivity.save",
                new_callable=AsyncMock,
            ),
        ):
            return await update_personal_activity(
                activity.id, user_id, "Course rapide"
            )

    updated = asyncio.run(run_test())

    assert updated is not None
    assert updated.name == "Course rapide"


def test_archive_personal_activity_keeps_activity_record() -> None:
    user_id = PydanticObjectId()
    activity = SportActivity(
        name="Vélo",
        user_id=user_id,
        is_archived=False,
    )
    activity.id = PydanticObjectId()

    async def run_test() -> SportActivity | None:
        with (
            patch(
                "app.crud.sport_activity.SportActivity.find_one",
                new_callable=AsyncMock,
                return_value=activity,
            ),
            patch(
                "app.crud.sport_activity.SportActivity.save",
                new_callable=AsyncMock,
            ),
        ):
            return await archive_personal_activity(activity.id, user_id)

    archived = asyncio.run(run_test())

    assert archived is not None
    assert archived.is_archived is True



def test_create_activity_requires_authentication_integration() -> None:
    with (
        patch("app.main.init_db", new_callable=AsyncMock),
        patch("app.main.seed_if_empty", new_callable=AsyncMock),
    ):
        response = TestClient(app).post(
            "/activities",
            json={"name": "Natación"},
        )

    assert response.status_code == 501
    assert "authentification" in response.json()["detail"]


def test_update_activity_requires_authentication_integration() -> None:
    activity_id = str(PydanticObjectId())

    with (
        patch("app.main.init_db", new_callable=AsyncMock),
        patch("app.main.seed_if_empty", new_callable=AsyncMock),
    ):
        response = TestClient(app).put(
            f"/activities/{activity_id}",
            json={"name": "Course rapide"},
        )

    assert response.status_code == 501
    assert "authentification" in response.json()["detail"]



def test_update_personal_activity_returns_none_when_not_owned() -> None:
    user_id = PydanticObjectId()
    activity_id = PydanticObjectId()

    async def run_test():
        with patch(
            "app.crud.sport_activity.SportActivity.find_one",
            new_callable=AsyncMock,
            return_value=None,
        ):
            return await update_personal_activity(
                activity_id,
                user_id,
                "Course rapide",
            )

    result = asyncio.run(run_test())
    assert result is None


def test_archive_personal_activity_returns_none_when_not_owned() -> None:
    user_id = PydanticObjectId()
    activity_id = PydanticObjectId()

    async def run_test():
        with patch(
            "app.crud.sport_activity.SportActivity.find_one",
            new_callable=AsyncMock,
            return_value=None,
        ):
            return await archive_personal_activity(activity_id, user_id)

    result = asyncio.run(run_test())
    assert result is None



def test_create_personal_activity_rejects_blank_name() -> None:
    user_id = PydanticObjectId()

    async def run_test() -> None:
        with pytest.raises(ValueError, match="obligatoire"):
            await create_personal_activity("   ", user_id)

    asyncio.run(run_test())


def test_update_personal_activity_rejects_duplicate_name() -> None:
    user_id = PydanticObjectId()

    activity = SportActivity(
        name="Course",
        user_id=user_id,
        is_archived=False,
    )
    activity.id = PydanticObjectId()

    duplicate = SportActivity(
        name="Natation",
        user_id=user_id,
        is_archived=False,
    )
    duplicate.id = PydanticObjectId()

    async def run_test() -> None:
        with (
            patch(
                "app.crud.sport_activity.SportActivity.find_one",
                new_callable=AsyncMock,
                return_value=activity,
            ),
            patch(
                "app.crud.sport_activity.SportActivity.find",
                return_value=AsyncMock(
                    to_list=AsyncMock(
                        return_value=[activity, duplicate]
                    )
                ),
            ),
        ):
            with pytest.raises(ValueError, match="existe déjà"):
                await update_personal_activity(
                    activity.id,
                    user_id,
                    " NATATION ",
                )

    asyncio.run(run_test())
