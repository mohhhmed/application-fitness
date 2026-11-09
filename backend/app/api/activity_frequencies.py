from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Response, status

from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.activity_frequency import (
    ActivityFrequencyIn,
    ActivityFrequencyOut,
)
from app.services import activity_frequency as service

router = APIRouter(
    prefix="/activity-frequencies",
    tags=["activity-frequencies"],
)


@router.get("", response_model=list[ActivityFrequencyOut])
async def list_frequencies(
    current_user: User = Depends(get_current_user),
):
    """Liste les fréquences cibles hebdomadaires de l'utilisateur."""
    return await service.list_for_user(current_user.id)


@router.put("", response_model=ActivityFrequencyOut)
async def set_frequency(
    data: ActivityFrequencyIn,
    current_user: User = Depends(get_current_user),
):
    """Crée ou modifie la fréquence cible d'une activité favorite."""
    return await service.set_frequency(current_user, data)


@router.delete(
    "/{activity_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_frequency(
    activity_id: PydanticObjectId,
    current_user: User = Depends(get_current_user),
):
    """Supprime la fréquence cible d'une activité."""
    await service.delete_frequency(current_user.id, activity_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)