import asyncio
from unittest.mock import AsyncMock, patch

import pytest
from beanie import PydanticObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.crud.sport_activity import (
    archive_personal_activity,
    create_personal_activity,
    normalize_activity_name,
    update_personal_activity,
)
from app.main import app
from app.models.sport_activity import SportActivity
from app.models.user import User


def make_user() -> User:
    user = User.model_construct(
        email="test@example.com",
        hashed_password="test-hash",
        role="sportif",
        is_active=True,
    )
    user.id = PydanticObjectId()
    return user


def make_activity(
    name: str,
    user_id: PydanticObjectId | None = None,
) -> SportActivity:
    activity = SportActivity.model_construct(
        name=name,
        user_id=user_id,
        is_archived=False,
    )
    activity.id = PydanticObjectId()
    return activity


def test_list_activities_returns_catalogue_and_personal_activities() -> None:
    user = make_user()
    activities = [
        make_activity("Course à pied"),
        make_activity("Natation", user.id),
    ]

    async def override_current_user() -> User:
        return user

    app.dependency_overrides[get_current_user] = override_current_user

    try:
        with (
            patch("app.main.init_db", new_callable=AsyncMock),
            patch("app.main.seed_if_empty", new_callable=AsyncMock),
            patch(
                "app.api.sport_activity.list_available_activities",
                new_callable=AsyncMock,
                return_value=activities,
            ) as mock_list,
        ):
            response = TestClient(app).get("/activities")

        assert response.status_code == 200
        assert len(response.json()) == 2
        assert response.json()[0]["name"] == "Course à pied"
        assert response.json()[1]["name"] == "Natation"
        mock_list.assert_awaited_once_with(user_id=user.id)
    finally:
        app.dependency_overrides.clear()


def test_normalize_activity_name() -> None:
    assert normalize_activity_name("  Course   à pied  ") == "Course à pied"


def test_create_personal_activity_normalizes_name() -> None:
    user_id = PydanticObjectId()

    async def run_test() -> None:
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
            patch(
                "app.crud.sport_activity.SportActivity.__init__",
                return_value=None,
            ) as mock_init,
        ):
            await create_personal_activity("  Natation  ", user_id)

        mock_init.assert_called_once_with(
            name="Natation",
            user_id=user_id,
            is_archived=False,
        )

    asyncio.run(run_test())


def test_create_personal_activity_rejects_duplicate() -> None:
    user_id = PydanticObjectId()
    existing = make_activity("Natation", user_id)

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
    activity = make_activity("Course", user_id)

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
    activity = make_activity("Vélo", user_id)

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
                activity_id, user_id, "Course rapide"
            )

    assert asyncio.run(run_test()) is None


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

    assert asyncio.run(run_test()) is None


def test_create_personal_activity_rejects_blank_name() -> None:
    user_id = PydanticObjectId()

    async def run_test() -> None:
        with pytest.raises(ValueError, match="obligatoire"):
            await create_personal_activity("   ", user_id)

    asyncio.run(run_test())


def test_update_personal_activity_rejects_duplicate_name() -> None:
    user_id = PydanticObjectId()
    activity = make_activity("Course", user_id)
    duplicate = make_activity("Natation", user_id)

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


@pytest.mark.parametrize(
    ("method", "url", "payload"),
    [
        ("get", "/activities", None),
        ("post", "/activities", {"name": "Natation"}),
        (
            "put",
            f"/activities/{PydanticObjectId()}",
            {"name": "Course rapide"},
        ),
        ("delete", f"/activities/{PydanticObjectId()}", None),
    ],
)
def test_activity_routes_require_authentication(
    method: str,
    url: str,
    payload: dict | None,
) -> None:
    with (
        patch("app.main.init_db", new_callable=AsyncMock),
        patch("app.main.seed_if_empty", new_callable=AsyncMock),
    ):
        with TestClient(app) as client:
            response = client.request(method, url, json=payload)

    assert response.status_code == 401


def test_create_activity_uses_authenticated_user() -> None:
    user = make_user()
    activity = make_activity("Natation", user.id)

    async def override_current_user() -> User:
        return user

    app.dependency_overrides[get_current_user] = override_current_user

    try:
        with (
            patch("app.main.init_db", new_callable=AsyncMock),
            patch("app.main.seed_if_empty", new_callable=AsyncMock),
            patch(
                "app.api.sport_activity.create_personal_activity",
                new_callable=AsyncMock,
                return_value=activity,
            ) as mock_create,
        ):
            with TestClient(app) as client:
                response = client.post(
                    "/activities",
                    json={"name": "Natation"},
                )

        assert response.status_code == 201
        mock_create.assert_awaited_once_with(
            name="Natation",
            user_id=user.id,
        )
    finally:
        app.dependency_overrides.clear()


def test_update_activity_returns_404_when_not_owned() -> None:
    user = make_user()

    async def override_current_user() -> User:
        return user

    app.dependency_overrides[get_current_user] = override_current_user

    try:
        with (
            patch("app.main.init_db", new_callable=AsyncMock),
            patch("app.main.seed_if_empty", new_callable=AsyncMock),
            patch(
                "app.api.sport_activity.update_personal_activity",
                new_callable=AsyncMock,
                return_value=None,
            ),
        ):
            with TestClient(app) as client:
                response = client.put(
                    f"/activities/{PydanticObjectId()}",
                    json={"name": "Course rapide"},
                )

        assert response.status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_delete_activity_returns_404_when_not_owned() -> None:
    user = make_user()

    async def override_current_user() -> User:
        return user

    app.dependency_overrides[get_current_user] = override_current_user

    try:
        with (
            patch("app.main.init_db", new_callable=AsyncMock),
            patch("app.main.seed_if_empty", new_callable=AsyncMock),
            patch(
                "app.api.sport_activity.archive_personal_activity",
                new_callable=AsyncMock,
                return_value=None,
            ),
        ):
            with TestClient(app) as client:
                response = client.delete(
                    f"/activities/{PydanticObjectId()}"
                )

        assert response.status_code == 404
    finally:
        app.dependency_overrides.clear()