"""Routes ExerciseLog – carte 7 (sprint 2).

CRUD complet : créer, modifier, supprimer une séance et consulter l'historique.
Les séances sont stockées dans MongoDB (collection « exercise_logs ») et l'utilisateur
courant est celui du jeton JWT : chacun ne voit et ne modifie que ses propres séances (RG1).
"""

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Query, status

from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.exercise_log import ExerciseLogIn, ExerciseLogOut
from app.services import exercise_log as service

router = APIRouter(prefix="/exercise-logs", tags=["exercise-logs"])


@router.get("", response_model=list[ExerciseLogOut])
async def list_logs(
    year: int | None = Query(default=None, description="Filtre par année (ex. 2026)"),
    month: int | None = Query(default=None, ge=1, le=12, description="Filtre par mois (1-12), nécessite year"),
    day: int | None = Query(default=None, ge=1, le=31, description="Filtre par jour (1-31), nécessite year et month"),
    current_user: User = Depends(get_current_user),
):
    """Séances de l'utilisateur, du plus récent au plus ancien.

    Filtres optionnels :
    - `?year=2026&month=11` → tout le mois de novembre 2026
    - `?year=2026&month=11&day=3` → séances du 3 novembre 2026
    """
    return await service.history(current_user.id, year=year, month=month, day=day)


@router.get("/search", response_model=list[ExerciseLogOut])
async def search_logs(
    q: str = Query(min_length=1, description="Recherche par nom d'activité ou commentaire"),
    current_user: User = Depends(get_current_user),
):
    """Recherche les séances par nom d'activité ou commentaire (insensible à la casse)."""
    return await service.search(current_user.id, q)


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
