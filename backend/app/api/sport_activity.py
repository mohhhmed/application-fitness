
from beanie import PydanticObjectId
from fastapi import APIRouter, HTTPException, status

from app.crud.sport_activity import (
    list_available_activities,
)
from app.schemas.sport_activity import (
    SportActivityCreate,
    SportActivityRead,
    SportActivityUpdate,
)

router = APIRouter(prefix="/activities", tags=["activities"])


@router.get("", response_model=list[SportActivityRead])
async def get_activities():
    """Liste les activités du catalogue."""
    # TODO : intégrer l'utilisateur authentifié.
    return await list_available_activities(user_id=None)


@router.post(
    "",
    response_model=SportActivityRead,
    status_code=status.HTTP_201_CREATED,
)
async def post_activity(activity_data: SportActivityCreate):
    """Crée une activité personnelle."""
    # TODO : récupérer l'identifiant de l'utilisateur authentifié.
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="L'authentification doit être intégrée avant la création.",
    )


@router.put("/{activity_id}", response_model=SportActivityRead)
async def put_activity(
    activity_id: PydanticObjectId,
    activity_data: SportActivityUpdate,
):
    """Modifie une activité personnelle."""
    # TODO : récupérer l'identifiant de l'utilisateur authentifié.
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="L'authentification doit être intégrée avant la modification.",
    )


@router.delete("/{activity_id}", response_model=SportActivityRead)
async def delete_activity(activity_id: PydanticObjectId):
    """Archive une activité personnelle sans supprimer son historique."""
    # TODO : récupérer l'identifiant de l'utilisateur authentifié.
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="L'authentification doit être intégrée avant l'archivage.",
    )
