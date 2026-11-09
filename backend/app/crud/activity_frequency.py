from beanie import PydanticObjectId

from app.models.activity_frequency import ActivityFrequency


async def list_for_user(
    user_id: PydanticObjectId,
) -> list[ActivityFrequency]:
    """Liste les fréquences cibles hebdomadaires de l'utilisateur."""
    return await ActivityFrequency.find(
        ActivityFrequency.user_id == user_id
    ).to_list()


async def get_for_activity(
    user_id: PydanticObjectId,
    activity_id: PydanticObjectId,
) -> ActivityFrequency | None:
    """Récupère la fréquence cible d'une activité pour un utilisateur."""
    return await ActivityFrequency.find_one(
        ActivityFrequency.user_id == user_id,
        ActivityFrequency.activity_id == activity_id,
    )


async def save(
    frequency: ActivityFrequency,
) -> ActivityFrequency:
    """Enregistre une fréquence cible."""
    await frequency.save()
    return frequency


async def delete(
    frequency: ActivityFrequency,
) -> None:
    """Supprime une fréquence cible."""
    await frequency.delete()

async def delete_for_activities(
    user_id: PydanticObjectId,
    activity_ids: list[PydanticObjectId],
) -> None:
    """Supprime les fréquences des activités retirées des favoris."""
    for activity_id in activity_ids:
        frequency = await get_for_activity(user_id, activity_id)
        if frequency is not None:
            await delete(frequency)