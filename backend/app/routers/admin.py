"""Routes d'administration — réservées au rôle admin.

B30 vue globale (agrégats anonymes), B31 liste des utilisateurs, B33 détail et séances.
"""

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.deps import require_admin
from app.crud import admin as crud
from app.models.admin_audit_log import AuditAction
from app.models.exercise_log import ExerciseLog
from app.models.objective import Objective
from app.models.refresh_token import RefreshToken
from app.models.sport_activity import SportActivity
from app.models.user import User
from app.schemas.admin import (
    AdminSessionPage,
    AdminStats,
    AdminUserDetail,
    AdminUserPage,
    AuditLogPage,
    UserStatusFilter,
)
from app.schemas.user import AdminUserUpdate
from app.services.audit import record_admin_action

stats_router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])
router = APIRouter(prefix="/admin/users", tags=["admin"], dependencies=[Depends(require_admin)])

_NOT_FOUND = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Utilisateur introuvable")
_SELF_FORBIDDEN = HTTPException(
    status_code=status.HTTP_400_BAD_REQUEST,
    detail="Un administrateur ne peut pas modifier ou supprimer son propre compte ici",
)


async def _get_user_or_404(user_id: PydanticObjectId) -> User:
    user = await User.get(user_id)
    if user is None:
        raise _NOT_FOUND
    return user


@stats_router.get("/stats", response_model=AdminStats, summary="Vue globale (statistiques anonymes)")
async def get_stats(period_days: int = Query(default=30, ge=7, le=365)) -> AdminStats:
    """Indicateurs agrégés sur la période : aucune donnée personnelle n'est renvoyée."""
    return await crud.get_stats(period_days)


@stats_router.get("/audit", response_model=AuditLogPage, summary="Journal d'audit des actions d'administration")
async def list_audit_logs(
    target_id: PydanticObjectId | None = Query(default=None, description="Actions sur un compte (ou une activité) précis"),
    action: AuditAction | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
) -> AuditLogPage:
    """Qui a fait quoi, sur quoi et quand ; de la plus récente à la plus ancienne."""
    return await crud.list_audit_logs(target_id, action, skip, limit)


@router.get("", response_model=AdminUserPage, summary="Lister les utilisateurs")
async def list_users(
    q: str | None = Query(default=None, max_length=100, description="Recherche par nom, prénom ou e-mail"),
    status_filter: UserStatusFilter = Query(default=UserStatusFilter.ALL, alias="status"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
) -> AdminUserPage:
    """Sportifs, du plus récent au plus ancien, avec leurs séances et le total pour la pagination."""
    return await crud.list_users(q, status_filter, skip, limit)


@router.get(
    "/{user_id}",
    response_model=AdminUserDetail,
    summary="Détail d'un utilisateur",
    responses={404: {"description": "Utilisateur introuvable"}},
)
async def get_user(user_id: PydanticObjectId, admin: User = Depends(require_admin)) -> AdminUserDetail:
    """Chaque consultation des données personnelles d'un compte est enregistrée dans le journal d'audit."""
    user = await _get_user_or_404(user_id)
    await record_admin_action(admin, AuditAction.USER_VIEWED, "user", user.id, user.email)
    return await crud.get_user_detail(user)


@router.get(
    "/{user_id}/sessions",
    response_model=AdminSessionPage,
    summary="Séances d'un utilisateur",
    responses={404: {"description": "Utilisateur introuvable"}},
)
async def list_user_sessions(
    user_id: PydanticObjectId,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=10, ge=1, le=100),
) -> AdminSessionPage:
    await _get_user_or_404(user_id)
    return await crud.list_user_sessions(user_id, skip, limit)


@router.patch(
    "/{user_id}",
    response_model=AdminUserDetail,
    summary="Activer / désactiver un compte, changer son rôle",
    responses={400: {"description": "Action sur son propre compte"}, 404: {"description": "Utilisateur introuvable"}},
)
async def update_user(
    user_id: PydanticObjectId,
    body: AdminUserUpdate,
    admin: User = Depends(require_admin),
) -> AdminUserDetail:
    """Un compte désactivé ne peut plus se connecter et ses sessions en cours sont fermées."""
    if user_id == admin.id:
        raise _SELF_FORBIDDEN
    user = await _get_user_or_404(user_id)
    # Seuls les vrais changements sont appliqués et tracés (désactiver un compte déjà désactivé : rien)
    events: list[tuple[AuditAction, str | None]] = []
    if body.role is not None and body.role != user.role:
        events.append((AuditAction.USER_ROLE_CHANGED, f"{user.role} → {body.role}"))
        user.role = body.role
    if body.is_active is not None and body.is_active != user.is_active:
        events.append((AuditAction.USER_REACTIVATED if body.is_active else AuditAction.USER_DEACTIVATED, None))
        user.is_active = body.is_active
    if events:
        await user.save()
    if body.is_active is False:
        await RefreshToken.find(RefreshToken.user_id == user.id).update({"$set": {"revoked": True}})
    for action, details in events:
        await record_admin_action(admin, action, "user", user.id, user.email, details)
    return await crud.get_user_detail(user)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer définitivement un compte et ses données",
    responses={400: {"description": "Action sur son propre compte"}, 404: {"description": "Utilisateur introuvable"}},
)
async def delete_user(user_id: PydanticObjectId, admin: User = Depends(require_admin)) -> None:
    """Supprime le compte, ses séances, objectifs, activités personnelles et jetons."""
    if user_id == admin.id:
        raise _SELF_FORBIDDEN
    user = await _get_user_or_404(user_id)
    # Tracé avant la suppression : l'e-mail reste lisible dans le journal (aucune donnée de santé)
    await record_admin_action(admin, AuditAction.USER_DELETED, "user", user.id, user.email)
    for model in (ExerciseLog, Objective, RefreshToken):
        await model.find(model.user_id == user.id).delete()
    await SportActivity.find(SportActivity.user_id == user.id).delete()
    await user.delete()
