from datetime import date

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, status

from app.core.deps import get_current_user
from app.crud import objective as crud
from app.models.user import User
from app.schemas.objective import ObjectiveIn, ObjectiveOut, ObjectiveRead
from app.services import objective as service

router = APIRouter(prefix="/objectives", tags=["objectives"])


@router.get("/active", response_model=list[ObjectiveRead])
async def active_objectives(
    activity_id: PydanticObjectId,
    day: date | None = None,
    current_user: User = Depends(get_current_user),
) -> list[ObjectiveRead]:
    """Objectifs actifs de l'utilisateur sur cette activité à cette date (aujourd'hui par défaut).

    Leurs métriques sont obligatoires dans la séance (RG5) : le formulaire affiche un bandeau qui l'explique.
    """
    objectives = await crud.active_for(current_user.id, activity_id, day or date.today())
    return [ObjectiveRead(**objective.model_dump()) for objective in objectives]


@router.get("", response_model=list[ObjectiveOut])
async def list_objectives(current_user: User = Depends(get_current_user)):
    """Objectifs de l'utilisateur avec leur état et leur avancement, du plus récent au plus ancien."""
    return [await service.with_progress(o) for o in await service.list_for_user(current_user.id)]


@router.post("", response_model=ObjectiveOut, status_code=status.HTTP_201_CREATED)
async def create_objective(body: ObjectiveIn, current_user: User = Depends(get_current_user)):
    """Crée un objectif (B17, B18). RG3 : fin après début. RG4 : pas de chevauchement sur la même activité."""
    return await service.with_progress(await service.create(current_user.id, body))


@router.get("/{objective_id}", response_model=ObjectiveOut)
async def get_objective(objective_id: PydanticObjectId, current_user: User = Depends(get_current_user)):
    return await service.with_progress(await service.get_own(objective_id, current_user.id))


@router.put("/{objective_id}", response_model=ObjectiveOut)
async def update_objective(
    objective_id: PydanticObjectId,
    body: ObjectiveIn,
    current_user: User = Depends(get_current_user),
):
    """Modifie un objectif (B23)."""
    return await service.with_progress(await service.update(objective_id, current_user.id, body))


@router.post("/{objective_id}/abandon", response_model=ObjectiveOut)
async def abandon_objective(objective_id: PydanticObjectId, current_user: User = Depends(get_current_user)):
    """Abandonne un objectif (B23) : il passe dans les objectifs passés."""
    return await service.with_progress(await service.abandon(objective_id, current_user.id))
