from datetime import date

from pydantic import BaseModel


class StatPoint(BaseModel):
    """Total d'une métrique sur une journée, un point du graphique."""

    date: date
    value: float


class MetricStats(BaseModel):
    """Statistiques d'une métrique, pour une activité et une période."""

    metric: str
    unit: str
    start: date
    end: date
    points: list[StatPoint]  # du plus ancien au plus récent
    sessions: int  # séances de la période qui contiennent la métrique
    total: float
    average: float  # moyenne par séance
    record: float | None  # meilleure valeur : la plus basse pour une allure, la plus haute sinon
    active_weeks: int  # semaines de la période avec au moins une séance (régularité)
    period_weeks: int
