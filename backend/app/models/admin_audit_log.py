"""Journal d'audit des actions d'administration (B34) : qui, quoi, quand, sur quoi."""

from datetime import datetime, timezone
from enum import StrEnum

from beanie import Document, PydanticObjectId
from pydantic import Field


class AuditAction(StrEnum):
    USER_VIEWED = "user.viewed"  # consultation des données personnelles d'un compte
    USER_DEACTIVATED = "user.deactivated"
    USER_REACTIVATED = "user.reactivated"
    USER_ROLE_CHANGED = "user.role_changed"
    USER_DELETED = "user.deleted"
    USER_ARCHIVED = "user.archived"
    USER_RESTORED = "user.restored"
    CATALOG_ACTIVITY_CREATED = "catalog.activity_created"
    CATALOG_ACTIVITY_UPDATED = "catalog.activity_updated"
    CATALOG_ACTIVITY_ARCHIVED = "catalog.activity_archived"
    CATALOG_METRIC_UPDATED = "catalog.metric_updated"

class AdminAuditLog(Document):
    admin_id: PydanticObjectId
    admin_email: str  # copié : reste lisible même si le compte admin est supprimé
    action: AuditAction
    target_type: str  # "user", "activity", "metric"
    target_id: PydanticObjectId | None = None
    target_label: str | None = None  # ex. e-mail du compte ou nom de l'activité, au moment de l'action
    details: str | None = None  # ex. "Allure : min/km → km/h"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "admin_audit_logs"
        indexes = [[("created_at", -1)], [("target_id", 1), ("created_at", -1)]]
