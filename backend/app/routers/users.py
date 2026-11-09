"""Routes utilisateur : accès strictement limité à ses propres données (RG1)."""

import csv
import io
import json
from datetime import date, datetime, timezone

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pymongo.errors import DuplicateKeyError

from app.core.deps import get_current_user
from app.core.security import hash_password, verify_password
from app.crud import activity_frequency as frequency_crud
from app.models.exercise_log import ExerciseLog
from app.models.metric import Metric, TrackedMetrics
from app.models.objective import Objective
from app.models.refresh_token import RefreshToken
from app.models.sport_activity import SportActivity
from app.models.user import User
from app.schemas.auth import MessageOut
from app.schemas.user import (
    AccountDeleteRequest,
    PasswordChangeRequest,
    UserOut,
    UserUpdate,
)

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

    removed_activity_ids = []

    if body.chosen_activity_ids is not None:
        removed_activity_ids = list(
            set(user.chosen_activity_ids) - set(body.chosen_activity_ids)
        )

        for activity_id in set(body.chosen_activity_ids):
            activity = await SportActivity.get(activity_id)
            if (
                activity is None
                or activity.user_id not in (None, user.id)
                or activity.is_archived
            ):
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

    if removed_activity_ids:
        await frequency_crud.delete_for_activities(
            user.id,
            removed_activity_ids,
        )

    return user


async def _revoke_all_refresh_tokens(user_id: PydanticObjectId) -> None:
    """Ferme toutes les sessions ouvertes du compte (changement de mot de passe, archivage)."""
    await RefreshToken.find(
        RefreshToken.user_id == user_id,
        RefreshToken.revoked == False,  # noqa: E712
    ).update({"$set": {"revoked": True}})


@router.post(
    "/me/password",
    response_model=MessageOut,
    summary="Changer mon mot de passe",
    responses={
        400: {"description": "Mot de passe actuel incorrect ou identique au nouveau"},
    },
)
async def change_password(
    body: PasswordChangeRequest, user: User = Depends(get_current_user)
) -> MessageOut:
    """Change le mot de passe après vérification de l'actuel, puis ferme toutes les sessions."""
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Le mot de passe actuel est incorrect",
        )
    if body.new_password == body.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Le nouveau mot de passe doit être différent de l'actuel",
        )
    user.hashed_password = hash_password(body.new_password)
    await user.save()
    await _revoke_all_refresh_tokens(user.id)
    return MessageOut(detail="Mot de passe modifié. Veuillez vous reconnecter.")


def _jsonable(value: object) -> object:
    """Convertit ObjectId/dates en chaînes pour l'export."""
    if isinstance(value, PydanticObjectId):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, list):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    return value


async def _export_data(user: User) -> dict:
    """Rassemble toutes les données personnelles du compte (RGPD)."""
    activities, sessions, objectives, tracked, metrics = (
        await SportActivity.find(SportActivity.user_id == user.id).to_list(),
        await ExerciseLog.find(ExerciseLog.user_id == user.id).sort(-ExerciseLog.date).to_list(),
        await Objective.find(Objective.user_id == user.id).to_list(),
        await TrackedMetrics.find(TrackedMetrics.user_id == user.id).to_list(),
        await Metric.find(Metric.user_id == user.id).to_list(),
    )
    profile = user.model_dump(exclude={"hashed_password"})
    return _jsonable(
        {
            "export_date": datetime.now(timezone.utc),
            "profile": profile,
            "activities": [a.model_dump() for a in activities],
            "sessions": [s.model_dump() for s in sessions],
            "objectives": [o.model_dump() for o in objectives],
            "tracked_metrics": [t.model_dump() for t in tracked],
            "personal_metrics": [m.model_dump() for m in metrics],
        }
    )


@router.get(
    "/me/export",
    summary="Exporter mes données (JSON ou CSV)",
    responses={400: {"description": "Format non pris en charge"}},
)
async def export_me(
    format: str = Query(default="json", pattern="^(json|csv)$"),
    user: User = Depends(get_current_user),
) -> Response:
    """Renvoie toutes les données du compte. `format=json` : export complet ;
    `format=csv` : tableau des séances (une ligne par séance)."""
    data = await _export_data(user)

    if format == "json":
        return Response(
            content=json.dumps(data, ensure_ascii=False, indent=2),
            media_type="application/json",
            headers={
                "Content-Disposition": 'attachment; filename="mes-donnees.json"'
            },
        )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["date", "activite", "difficulte", "note", "metriques"])
    activity_names = {a["id"]: a["name"] for a in data["activities"]}
    for session in data["sessions"]:
        metrics = "; ".join(
            f"{m['name']}={m['value']} {m['unit']}" for m in session["metrics"]
        )
        writer.writerow(
            [
                session["date"],
                activity_names.get(session["activity_id"], session["activity_id"]),
                session["difficulty"] or "",
                session["note"] or "",
                metrics,
            ]
        )
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="mes-seances.csv"'},
    )


@router.delete(
    "/me",
    response_model=MessageOut,
    summary="Archiver mon compte",
    responses={400: {"description": "Mot de passe incorrect ou compte déjà archivé"}},
)
async def delete_me(
    body: AccountDeleteRequest, user: User = Depends(get_current_user)
) -> MessageOut:
    """Archive le compte sans supprimer les données (décision produit) :
    connexion impossible, sessions révoquées, restauration possible par un admin."""
    if not verify_password(body.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Le mot de passe est incorrect",
        )
    if user.archived_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ce compte est déjà archivé",
        )
    user.archived_at = datetime.now(timezone.utc)
    user.is_active = False
    await user.save()
    await _revoke_all_refresh_tokens(user.id)
    return MessageOut(
        detail="Compte archivé. Vos données sont conservées ; contactez un administrateur pour le restaurer."
    )
