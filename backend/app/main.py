from datetime import datetime, timezone
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import AwareDatetime, BaseModel, Field, field_validator

from app.config import settings

app = FastAPI(
    title="Application Fitness API",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    """Permet de vérifier que l'API répond (utilisé par Docker et par les clients)."""
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# ExerciseLog – carte 7 (sprint 2)
# ---------------------------------------------------------------------------

# Pas de base de données : la collection ExerciseLog vit en mémoire.
LOGS: dict[str, "ExerciseLog"] = {}
# Activités de la carte 6 (SportActivity) : seulement leurs _id, pour valider activity_id.
ACTIVITY_IDS = {f"64f{'0' * 20}{i}" for i in (1, 2, 3)}


class RecordedMetric(BaseModel):  # embedded document
    name: str
    value: float
    unit: str


class ExerciseLogIn(BaseModel):  # ExerciseLog, sans _id ni user_id (fournis par le serveur)
    date: AwareDatetime
    difficulty: int = Field(ge=1, le=3)  # ressenti : 1 Facile, 2 Correct, 3 Difficile
    note: str | None = None  # commentaire
    metrics: list[RecordedMetric] = []  # la durée est une métrique : {"name": "Durée", "unit": "min"}
    activity_id: str

    @field_validator("date")
    @classmethod
    def no_future(cls, v: datetime):  # RG2
        if v > datetime.now(timezone.utc):
            raise ValueError("Une séance ne peut pas être datée dans le futur.")
        return v


class ExerciseLog(ExerciseLogIn):  # collection ExerciseLog
    id: str = Field(alias="_id")
    user_id: str


def current_user(x_user_id: str = Header()) -> str:
    return x_user_id  # en attendant l'authentification : l'utilisateur courant vient de l'en-tête X-User-Id


def _save(log_id: str, user_id: str, body: ExerciseLogIn) -> ExerciseLog:
    if body.activity_id not in ACTIVITY_IDS:
        raise HTTPException(404, "Activité introuvable")
    LOGS[log_id] = ExerciseLog(_id=log_id, user_id=user_id, **body.model_dump())
    return LOGS[log_id]


def _own(log_id: str, user_id: str) -> ExerciseLog:  # seulement ses propres séances
    log = LOGS.get(log_id)
    if not log or log.user_id != user_id:
        raise HTTPException(404, "Séance introuvable")
    return log


@app.post("/exercise-logs", response_model=ExerciseLog, status_code=201, tags=["exercise-logs"])
def create_log(body: ExerciseLogIn, user_id: str = Depends(current_user)):
    return _save(uuid4().hex[:24], user_id, body)


@app.put("/exercise-logs/{log_id}", response_model=ExerciseLog, tags=["exercise-logs"])
def update_log(log_id: str, body: ExerciseLogIn, user_id: str = Depends(current_user)):
    _own(log_id, user_id)
    return _save(log_id, user_id, body)


@app.delete("/exercise-logs/{log_id}", status_code=204, tags=["exercise-logs"])
def delete_log(log_id: str, user_id: str = Depends(current_user)):
    _own(log_id, user_id)
    del LOGS[log_id]


@app.get("/activities/{activity_id}/exercise-logs", response_model=list[ExerciseLog], tags=["exercise-logs"])
def activity_history(activity_id: str, user_id: str = Depends(current_user)):
    logs = [l for l in LOGS.values() if l.user_id == user_id and l.activity_id == activity_id]
    return sorted(logs, key=lambda l: l.date, reverse=True)  # du plus récent au plus ancien
