from beanie import PydanticObjectId
from fastapi import HTTPException, status

from app.crud import activity_frequency as crud
from app.models import ActivityFrequency, SportActivity, User
from app.schemas.activity_frequency import ActivityFrequencyIn


async def _validate_activity(
    user: User,
    activity_id: PydanticObjectId,
) -> None:
    """Vérifie que l'activité existe, est active et appartient à l'utilisateur ou au catalogue choisi."""

    activity = await SportActivity.get(activity_id)

    if (
        activity is None
        or activity.is_archived
        or activity.user_id not in (None, user.id)
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Activité introuvable.",
        )

    # Les activités du catalogue doivent être choisies par l'utilisateur.
    # Les activités personnelles lui appartiennent déjà.
    if (
        activity.user_id is None
        and activity_id not in user.chosen_activity_ids
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cette activité ne figure pas parmi vos activités favorites.",
        )


async def list_for_user(user_id: PydanticObjectId) -> list[ActivityFrequency]:
    """Liste les fréquences hebdomadaires de l'utilisateur."""
    return await crud.list_for_user(user_id)


async def set_frequency(
    user: User,
    data: ActivityFrequencyIn,
) -> ActivityFrequency:
    """Crée ou met à jour la fréquence hebdomadaire d'une activité autorisée."""
    await _validate_activity(user, data.activity_id)

    frequency = await crud.get_for_activity(user.id, data.activity_id)

    if frequency is None:
        frequency = ActivityFrequency(
            user_id=user.id,
            activity_id=data.activity_id,
            target_per_week=data.target_per_week,
        )
    else:
        frequency.target_per_week = data.target_per_week

    return await crud.save(frequency)


async def delete_frequency(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
) -> None:
    """Supprime la fréquence hebdomadaire d'une activité."""
    frequency = await crud.get_for_activity(user_id, activity_id)

    if frequency is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Fréquence cible introuvable.",
        )

    await crud.delete(frequency)