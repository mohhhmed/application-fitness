"""Routes utilisateur : accès strictement limité à ses propres données (RG1)."""

from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.errors import DuplicateKeyError

from app.core.deps import get_current_user
from app.models.sport_activity import SportActivity
from app.models.user import User
from app.schemas.user import UserOut, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut, summary="Mon profil")
async def read_me(user: User = Depends(get_current_user)) -> User:
    """Renvoie le profil de l'utilisateur connecté."""
    return user


@router.patch(
    "/me",
    response_model=UserOut,
    summary="Modifier mon profil",
    responses={409: {"description": "Email déjà utilisé"}},
)
async def update_me(
    body: UserUpdate, user: User = Depends(get_current_user)
) -> User:
    """Met à jour le profil de l'utilisateur connecté (email unique)."""
    if body.email is not None:
        existing = await User.find_one(User.email == body.email)
        if existing is not None and existing.id != user.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Un compte existe déjà avec cet email",
            )
    if body.favorite_activity_ids is not None:
        for activity_id in set(body.favorite_activity_ids):
            activity = await SportActivity.get(activity_id)
            if activity is None or activity.user_id not in (None, user.id) or activity.is_archived:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Une activité choisie n'existe pas ou n'est pas disponible",
                )
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    try:
        await user.save()
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un compte existe déjà avec cet email",
        ) from None
    return user
