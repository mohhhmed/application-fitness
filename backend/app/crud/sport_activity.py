from beanie import PydanticObjectId

from app.models.sport_activity import SportActivity
from app.models.user import User


def normalize_activity_name(name: str) -> str:
    """Nettoie le nom d'une activité."""
    return " ".join(name.split())


async def list_available_activities(
    user_id: PydanticObjectId | None = None,
) -> list[SportActivity]:
    """Liste le catalogue et les activités de l'utilisateur."""
    filters = {"is_archived": False}

    if user_id is None:
        filters["user_id"] = None
    else:
        filters["$or"] = [
            {"user_id": None},
            {"user_id": user_id},
        ]

    return await SportActivity.find(filters).to_list()

async def list_archived_activities(
    user_id: PydanticObjectId,
) -> list[SportActivity]:
    """Liste les activités archivées de l'utilisateur."""
    return await SportActivity.find(
        {
            "user_id": user_id,
            "is_archived": True,
        }
    ).to_list()

async def create_personal_activity(
    name: str,
    user_id: PydanticObjectId,
) -> SportActivity:
    """Crée une activité personnelle sans doublon pour cet utilisateur."""
    normalized_name = normalize_activity_name(name)

    if not normalized_name:
        raise ValueError("Le nom de l'activité est obligatoire.")

    existing_activities = await SportActivity.find(
        {
            "user_id": user_id,
            "is_archived": False,
        }
    ).to_list()

    for activity in existing_activities:
        if activity.name.casefold() == normalized_name.casefold():
            raise ValueError("Cette activité existe déjà.")

    activity = SportActivity(
        name=normalized_name,
        user_id=user_id,
        is_archived=False,
    )
    await activity.insert()
    return activity


async def update_personal_activity(
    activity_id: PydanticObjectId,
    user_id: PydanticObjectId,
    name: str,
) -> SportActivity | None:
    """Modifie uniquement une activité personnelle de l'utilisateur."""
    normalized_name = normalize_activity_name(name)

    if not normalized_name:
        raise ValueError("Le nom de l'activité est obligatoire.")

    activity = await SportActivity.find_one(
        {
            "_id": activity_id,
            "user_id": user_id,
            "is_archived": False,
        }
    )

    if activity is None:
        return None

    existing_activities = await SportActivity.find(
        {
            "user_id": user_id,
            "is_archived": False,
        }
    ).to_list()

    for existing in existing_activities:
        if (
            existing.id != activity.id
            and existing.name.casefold() == normalized_name.casefold()
        ):
            raise ValueError("Cette activité existe déjà.")

    activity.name = normalized_name
    await activity.save()
    return activity


async def archive_personal_activity(
    activity_id: PydanticObjectId,
    user_id: PydanticObjectId,
) -> SportActivity | None:
    """Archive une activité personnelle sans supprimer son historique."""
    activity = await SportActivity.find_one(
        {
            "_id": activity_id,
            "user_id": user_id,
            "is_archived": False,
        }
    )

    if activity is None:
        return None

    # Les séances restent dans la collection exercise_logs.
    # L'activité est archivée même si elle possède des séances.
    activity.is_archived = True
    await activity.save()
    return activity


async def choose_catalogue_activity(
    user: User,
    activity_id: PydanticObjectId,
) -> SportActivity | None:
    """Ajoute une activité du catalogue à « Mes activités » (sans effet si elle y est déjà)."""
    activity = await SportActivity.find_one(
        {
            "_id": activity_id,
            "user_id": None,
            "is_archived": False,
        }
    )

    if activity is None:
        return None

    if activity_id not in user.chosen_activity_ids:
        user.chosen_activity_ids.append(activity_id)
        await user.save()
    return activity
