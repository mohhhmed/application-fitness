from datetime import date

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends

from app.core.deps import get_current_user
from app.crud import objective as crud
from app.models.user import User
from app.schemas.objective import ObjectiveRead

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
