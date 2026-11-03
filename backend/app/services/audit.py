"""Journal d'audit des actions d'administration (B34).

À appeler depuis toute route d'administration qui consulte des données personnelles ou modifie
quelque chose : comptes (routers/admin.py), catalogue d'activités et de métriques (#44).

Exemple :
    await record_admin_action(admin, AuditAction.CATALOG_ACTIVITY_ARCHIVED, "activity",
                              target_id=activity.id, target_label=activity.name)
"""

from beanie import PydanticObjectId

from app.models.admin_audit_log import AdminAuditLog, AuditAction
from app.models.user import User


async def record_admin_action(
    admin: User,
    action: AuditAction,
    target_type: str,
    target_id: PydanticObjectId | None = None,
    target_label: str | None = None,
    details: str | None = None,
) -> AdminAuditLog:
    """Enregistre qui (admin), quoi (action), sur quoi (cible) et quand (maintenant)."""
    return await AdminAuditLog(
        admin_id=admin.id,
        admin_email=admin.email,
        action=action,
        target_type=target_type,
        target_id=target_id,
        target_label=target_label,
        details=details,
    ).insert()
