from app.models.admin_audit_log import AdminAuditLog, AuditAction
from app.models.exercise_log import ExerciseLog, RecordedMetric
from app.models.metric import Metric, TrackedMetrics
from app.models.objective import Objective, ObjectiveMetric
from app.models.password_reset_token import PasswordResetToken
from app.models.refresh_token import RefreshToken
from app.models.sport_activity import SportActivity
from app.models.user import User
from app.models.activity_frequency import ActivityFrequency

# Liste lue par app/database.py : ajouter ici tout nouveau modèle (nouvelle collection).
ALL_MODELS = [
    User,
    SportActivity,
    ExerciseLog,
    Objective,
    ActivityFrequency,
    RefreshToken,
    PasswordResetToken,
    Metric,
    TrackedMetrics,
    AdminAuditLog,
]

__all__ = [
    "ALL_MODELS",
    "AdminAuditLog",
    "AuditAction",
    "ExerciseLog",
    "Metric",
    "Objective",
    "ObjectiveMetric",
    "PasswordResetToken",
    "RecordedMetric",
    "RefreshToken",
    "SportActivity",
    "TrackedMetrics",
    "ActivityFrequency",
    "User",
]