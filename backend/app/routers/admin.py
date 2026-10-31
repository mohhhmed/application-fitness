"""Routes d'administration des comptes — réservées au rôle admin."""

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.deps import require_admin
from app.models.user import User
from app.schemas.user import AdminUserUpdate, UserOut

router = APIRouter(
    prefix="/admin/users",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)

_NOT_FOUND = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Utilisateur introuvable")


@router.get("", response_model=list[UserOut], summary="Lister les utilisateurs")
async def list_users(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[User]:
    """Liste paginée des utilisateurs."""
    return await User.find_all().skip(skip).limit(limit).to_list()


@router.get(
    "/{user_id}",
    response_model=UserOut,
    summary="Détail d'un utilisateur",
    responses={404: {"description": "Utilisateur introuvable"}},
)
async def get_user(user_id: PydanticObjectId) -> User:
    user = await User.get(user_id)
    if user is None:
        raise _NOT_FOUND
    return user


@router.patch(
    "/{user_id}",
    response_model=UserOut,
    summary="Modifier rôle / état d'un compte",
    responses={404: {"description": "Utilisateur introuvable"}},
)
async def update_user(user_id: PydanticObjectId, body: AdminUserUpdate) -> User:
    """Modifie le rôle et/ou l'état actif d'un compte."""
    user = await User.get(user_id)
    if user is None:
        raise _NOT_FOUND
    if body.role is not None:
        user.role = body.role
    if body.is_active is not None:
        user.is_active = body.is_active
    await user.save()
    return user


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer un compte",
    responses={404: {"description": "Utilisateur introuvable"}},
)
async def delete_user(user_id: PydanticObjectId) -> None:
    user = await User.get(user_id)
    if user is None:
        raise _NOT_FOUND
    await user.delete()
