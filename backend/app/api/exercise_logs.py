"""Routes ExerciseLog – carte 7 (sprint 2).

CRUD complet : créer, modifier, supprimer une séance et consulter l'historique
par activité. L'identifiant de l'utilisateur courant est transmis dans
l'en-tête X-User-Id (en attendant l'authentification JWT du sprint 3).
"""

from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import AwareDatetime, BaseModel, Field, field_validator

from app.models import ExerciseLog, RecordedMetric, SportActivity
from app.services.metric import check_recorded_metrics

router = APIRouter(prefix="/exercise-logs", tags=["exercise-logs"])

# ---------------------------------------------------------------------------
# Schémas de requête / réponse
# ---------------------------------------------------------------------------

ACTIVITY_IDS = {f"64f{'0' * 20}{i}" for i in (1, 2, 3)}


class RecordedMetricIn(BaseModel):
    name: str
    value: float
    unit: str


class ExerciseLogIn(BaseModel):
    date: AwareDatetime
    difficulty: int = Field(ge=1, le=3)  # ressenti : 1 Facile, 2 Correct, 3 Difficile
    note: str | None = None
    metrics: list[RecordedMetricIn] = []
    activity_id: str

    @field_validator("date")
    @classmethod
    def no_future(cls, v: datetime):  # RG2
        if v > datetime.now(timezone.utc):
            raise ValueError("Une séance ne peut pas être datée dans le futur.")
        return v


class ExerciseLogOut(BaseModel):
    id: str = Field(alias="_id")
    user_id: str
    activity_id: str
    date: AwareDatetime
    difficulty: int
    note: str | None = None
    metrics: list[RecordedMetricIn] = []

    model_config = {"populate_by_name": True}


# ---------------------------------------------------------------------------
# In-memory store (sprint 2 : pas encore de MongoDB pour cet endpoint)
# La persistance MongoDB sera ajoutée au sprint 3 en utilisant app.models.ExerciseLog.
# ---------------------------------------------------------------------------

LOGS: dict[str, ExerciseLogOut] = {}


def current_user(x_user_id: str = Header()) -> str:
    return x_user_id


async def _save(log_id: str, user_id: str, body: ExerciseLogIn) -> ExerciseLogOut:
    if body.activity_id not in ACTIVITY_IDS:
        raise HTTPException(404, "Activité introuvable")
    await check_recorded_metrics(body.metrics)  # catalogue des métriques (B9) et RG9
    data = ExerciseLogOut(
        _id=log_id,
        user_id=user_id,
        **body.model_dump(),
    )
    LOGS[log_id] = data
    return data


def _own(log_id: str, user_id: str) -> ExerciseLogOut:
    log = LOGS.get(log_id)
    if not log or log.user_id != user_id:
        raise HTTPException(404, "Séance introuvable")
    return log


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("", response_model=ExerciseLogOut, status_code=201)
async def create_log(body: ExerciseLogIn, user_id: str = Depends(current_user)):
    return await _save(uuid4().hex[:24], user_id, body)


@router.put("/{log_id}", response_model=ExerciseLogOut)
async def update_log(log_id: str, body: ExerciseLogIn, user_id: str = Depends(current_user)):
    _own(log_id, user_id)
    return await _save(log_id, user_id, body)


@router.delete("/{log_id}", status_code=204)
def delete_log(log_id: str, user_id: str = Depends(current_user)):
    _own(log_id, user_id)
    del LOGS[log_id]


# Endpoint GET sur /activities/{id}/exercise-logs : défini séparément (prefix différent)
activities_router = APIRouter(prefix="/activities", tags=["exercise-logs"])


@activities_router.get("/{activity_id}/exercise-logs", response_model=list[ExerciseLogOut])
def activity_history(activity_id: str, user_id: str = Depends(current_user)):
    logs = [l for l in LOGS.values() if l.user_id == user_id and l.activity_id == activity_id]
    return sorted(logs, key=lambda l: l.date, reverse=True)
