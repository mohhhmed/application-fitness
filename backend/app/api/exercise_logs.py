"""Routes ExerciseLog – carte 7 (sprint 2).

CRUD complet : créer, modifier, supprimer une séance et consulter l'historique.
Les séances sont stockées dans MongoDB (collection « exercise_logs ») et l'utilisateur
courant est celui du jeton JWT : chacun ne voit et ne modifie que ses propres séances (RG1).
"""

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, status

from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.exercise_log import ExerciseLogIn, ExerciseLogOut
from app.services import exercise_log as service

router = APIRouter(prefix="/exercise-logs", tags=["exercise-logs"])


@router.get("", response_model=list[ExerciseLogOut])
async def list_logs(current_user: User = Depends(get_current_user)):
    """Toutes les séances de l'utilisateur, de la plus récente à la plus ancienne (journal)."""
    return await service.history(current_user.id)


@router.post("", response_model=ExerciseLogOut, status_code=status.HTTP_201_CREATED)
async def create_log(body: ExerciseLogIn, current_user: User = Depends(get_current_user)):
    return await service.create(current_user.id, body)


@router.put("/{log_id}", response_model=ExerciseLogOut)
async def update_log(
    log_id: PydanticObjectId,
    body: ExerciseLogIn,
    current_user: User = Depends(get_current_user),
):
    return await service.update(log_id, current_user.id, body)


@router.delete("/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_log(log_id: PydanticObjectId, current_user: User = Depends(get_current_user)):
    await service.delete(log_id, current_user.id)


# Endpoint GET sur /activities/{id}/exercise-logs : défini séparément (prefix différent)
activities_router = APIRouter(prefix="/activities", tags=["exercise-logs"])


@activities_router.get("/{activity_id}/exercise-logs", response_model=list[ExerciseLogOut])
async def activity_history(activity_id: PydanticObjectId, current_user: User = Depends(get_current_user)):
    """Historique d'une activité, du plus récent au plus ancien. Reste consultable après archivage (RG8)."""
    return await service.history(current_user.id, activity_id)
