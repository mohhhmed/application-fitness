from datetime import date
from typing import Literal

from beanie import PydanticObjectId
from pydantic import BaseModel, Field, model_validator

from app.models.objective import Direction, ObjectiveMetric, ObjectiveType


class ObjectiveMetricIn(BaseModel):
    """Une cible choisie librement (B18). Ex. 100 « km » de « Distance »."""

    name: str = Field(min_length=1, max_length=50)
    target_value: float = Field(gt=0, allow_inf_nan=False)
    unit: str = Field(min_length=1, max_length=20)
    direction: Direction = "min"  # ignoré pour un objectif cumulé


class ObjectiveIn(BaseModel):
    """Un objectif envoyé par le formulaire (création ou modification)."""

    activity_id: PydanticObjectId
    name: str | None = Field(default=None, max_length=100)  # généré si vide : « Course · 100 km »
    description: str | None = Field(default=None, max_length=500)
    start_date: date
    end_date: date
    type: ObjectiveType = "cumule"
    metrics: list[ObjectiveMetricIn] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def end_after_start(self) -> "ObjectiveIn":
        """RG3 : la date de fin doit être strictement après la date de début."""
        if self.end_date <= self.start_date:
            raise ValueError("La date de fin doit être postérieure à la date de début.")
        return self


class ObjectiveRead(BaseModel):
    """Un objectif actif, pour le bandeau du formulaire de séance."""

    id: PydanticObjectId
    name: str
    start_date: date
    end_date: date
    metrics: list[ObjectiveMetric]


ObjectiveStatus = Literal["en_cours", "atteint", "echoue", "abandonne"]


class MetricProgress(BaseModel):
    """Avancement d'une métrique de l'objectif sur sa période (RG6)."""

    name: str
    unit: str
    target_value: float
    current_value: float  # cumulé : le total ; en une fois : la valeur de la meilleure séance
    direction: Direction = "min"
    reached: bool = False
    missing: float | None = None  # ce qu'il manque pour la cible (0 si atteinte) ; vide sans séance


class DayTarget(BaseModel):
    """Cible linéaire attendue à ce jour et écart avec la valeur réelle (courbe cible, B27)."""

    name: str
    unit: str
    day_target: float    # valeur linéaire attendue à J (target * jours_écoulés / durée totale)
    gap: float           # current_value - day_target  (> 0 = en avance, < 0 = en retard)


class ProgressPoint(BaseModel):
    """Après une séance : valeur cumulée (une métrique) ou avancement en % (plusieurs), pour la courbe."""

    date: date
    value: float


class SessionResult(BaseModel):
    """Une séance d'un objectif en une fois : valeur de chaque cible (dans l'ordre des métriques)."""

    date: date
    values: list[float | None]
    hits: list[bool]  # la cible de cette métrique est réussie dans cette séance
    reached: bool  # toutes les cibles sont réussies dans cette séance


class ObjectiveOut(BaseModel):
    """Un objectif renvoyé par l'API, avec son état et son avancement (B22)."""

    id: PydanticObjectId
    activity_id: PydanticObjectId
    name: str
    description: str | None = None
    start_date: date
    end_date: date
    type: ObjectiveType = "cumule"
    metrics: list[ObjectiveMetric]
    status: ObjectiveStatus
    progress: int  # en %, moyenne des métriques (chacune pèse autant)
    progress_by_metric: list[MetricProgress]
    sessions_count: int
    projected_date: date | None = None  # date prévue d'atteinte au rythme actuel (B27)
    late: bool = False  # au rythme actuel, la cible ne sera pas atteinte à temps (B28)
    points: list[ProgressPoint] = []
    sessions: list[SessionResult] = []  # en une fois : une entrée par séance de la période, pour le graphique
    day_targets: list[DayTarget] = []  # cumulé : cible linéaire du jour et écart (B27, B28)
