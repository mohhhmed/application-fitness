from app.models.exercise_log import ExerciseLog, RecordedMetric
from app.models.objective import Objective, ObjectiveMetric
from app.models.sport_activity import SportActivity
from app.models.user import User

# Liste lue par app/database.py : ajouter ici tout nouveau modèle (nouvelle collection).
ALL_MODELS = [User, SportActivity, ExerciseLog, Objective]

__all__ = [
    "ALL_MODELS",
    "ExerciseLog",
    "Objective",
    "ObjectiveMetric",
    "RecordedMetric",
    "SportActivity",
    "User",
]
