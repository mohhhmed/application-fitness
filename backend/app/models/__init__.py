from app.models.exercise_log import ExerciseLog, RecordedMetric
from app.models.metric import Metric, TrackedMetrics
from app.models.objective import Objective, ObjectiveMetric
from app.models.refresh_token import RefreshToken
from app.models.sport_activity import SportActivity
from app.models.user import User

# Liste lue par app/database.py : ajouter ici tout nouveau modèle (nouvelle collection).
ALL_MODELS = [User, SportActivity, ExerciseLog, Objective, RefreshToken, Metric, TrackedMetrics]

__all__ = [
    "ALL_MODELS",
    "ExerciseLog",
    "Metric",
    "Objective",
    "ObjectiveMetric",
    "RecordedMetric",
    "RefreshToken",
    "SportActivity",
    "TrackedMetrics",
    "User",
]