from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.deps import get_current_user
from app.crud.sport_activity import (
    archive_personal_activity,
    choose_catalogue_activity,
    create_personal_activity,
    list_available_activities,
    update_personal_activity,
)
from app.models.user import User
from app.schemas.sport_activity import (
    SportActivityCreate,
    SportActivityRead,
    SportActivityUpdate,
)

from app.crud.sport_activity import (
    archive_personal_activity,
    create_personal_activity,
    list_archived_activities,
    list_available_activities,
    update_personal_activity,
)

router = APIRouter(prefix="/activities", tags=["activities"])


@router.get("", response_model=list[SportActivityRead])
async def get_activities(
    current_user: User = Depends(get_current_user),
):
    """Liste les activités générales et personnelles de l'utilisateur."""
    return await list_available_activities(user_id=current_user.id)

@router.get("/archived", response_model=list[SportActivityRead])
async def get_archived_activities(
    current_user: User = Depends(get_current_user),
):
    """Liste les activités archivées de l'utilisateur."""
    return await list_archived_activities(user_id=current_user.id)

@router.get("/chosen", response_model=list[PydanticObjectId])
async def get_chosen_activities(
    current_user: User = Depends(get_current_user),
):
    """Liste les ids des activités du catalogue cochées par l'utilisateur."""
    return current_user.chosen_activity_ids


@router.post("/{activity_id}/choose", response_model=SportActivityRead)
async def choose_activity(
    activity_id: PydanticObjectId,
    current_user: User = Depends(get_current_user),
):
    """Ajoute une activité du catalogue à « Mes activités »."""
    activity = await choose_catalogue_activity(current_user, activity_id)

    if activity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Activité du catalogue introuvable.",
        )

    return activity


@router.post(
    "",
    response_model=SportActivityRead,
    status_code=status.HTTP_201_CREATED,
)
async def post_activity(
    activity_data: SportActivityCreate,
    current_user: User = Depends(get_current_user),
):
    """Crée une activité personnelle."""
    try:
        return await create_personal_activity(
            name=activity_data.name,
            user_id=current_user.id,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.put("/{activity_id}", response_model=SportActivityRead)
async def put_activity(
    activity_id: PydanticObjectId,
    activity_data: SportActivityUpdate,
    current_user: User = Depends(get_current_user),
):
    """Modifie une activité personnelle."""
    try:
        activity = await update_personal_activity(
            activity_id=activity_id,
            user_id=current_user.id,
            name=activity_data.name,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    if activity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Activité introuvable.",
        )

    return activity


@router.delete("/{activity_id}", response_model=SportActivityRead)
async def delete_activity(
    activity_id: PydanticObjectId,
    current_user: User = Depends(get_current_user),
):
    """Archive une activité personnelle sans supprimer son historique."""
    activity = await archive_personal_activity(
        activity_id=activity_id,
        user_id=current_user.id,
    )

    if activity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Activité introuvable.",
        )

    return activity