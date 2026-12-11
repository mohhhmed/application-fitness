"""Données de démonstration : vide la base, sauf les comptes et le catalogue, puis remplit chaque sportif.

Usage : docker compose exec backend python -m scripts.seed_demo
Supprime les séances, objectifs, activités et métriques personnelles, métriques suivies, liens de mot
de passe et le journal d'audit. Garde les comptes, leurs sessions de connexion et le catalogue commun.
Avec DEMO_DATA=true dans .env, chaque nouveau compte reçoit aussi ces données à l'inscription.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone

from app.database import init_db
from app.models import AdminAuditLog, ExerciseLog, Metric, Objective, SportActivity, TrackedMetrics
from app.models.admin_audit_log import AuditAction
from app.models.password_reset_token import PasswordResetToken
from app.models.user import Role, User
from app.services.demo_data import fill_for_user
from app.services.objective import with_progress


async def reset() -> None:
    await ExerciseLog.find_all().delete()
    await Objective.find_all().delete()
    await TrackedMetrics.find_all().delete()
    await SportActivity.find(SportActivity.user_id != None).delete()  # noqa: E711
    await Metric.find(Metric.user_id != None).delete()  # noqa: E711
    await PasswordResetToken.find_all().delete()
    await AdminAuditLog.find_all().delete()


async def audit(admin: User, sportifs: list[User]) -> None:
    """Un journal d'audit qui correspond à l'état des comptes : consultations et archivages."""
    now = datetime.now(timezone.utc)
    entries = []
    for i, user in enumerate(sportifs[:6]):
        entries.append(AdminAuditLog(admin_id=admin.id, admin_email=admin.email, action=AuditAction.USER_VIEWED,
                                     target_type="user", target_id=user.id, target_label=user.email,
                                     created_at=now - timedelta(days=20 - i * 3, hours=i)))
    for user in sportifs:
        if user.archived_at:
            entries.append(AdminAuditLog(admin_id=admin.id, admin_email=admin.email, action=AuditAction.USER_ARCHIVED,
                                         target_type="user", target_id=user.id, target_label=user.email,
                                         created_at=user.archived_at))
        elif not user.is_active:
            entries.append(AdminAuditLog(admin_id=admin.id, admin_email=admin.email,
                                         action=AuditAction.USER_DEACTIVATED, target_type="user", target_id=user.id,
                                         target_label=user.email, created_at=now - timedelta(days=5)))
    if entries:
        await AdminAuditLog.insert_many(entries)


async def main() -> None:
    await init_db()
    await reset()
    sportifs = await User.find(User.role == Role.SPORTIF).to_list()
    for user in sportifs:
        await fill_for_user(user)
    admin = await User.find_one(User.role == Role.ADMIN)
    if admin:
        await audit(admin, sportifs)

    print(f"{len(sportifs)} sportifs remplis : {await ExerciseLog.count()} séances, {await Objective.count()} objectifs")
    if sportifs:
        print(f"\nObjectifs de {sportifs[0].email} :")
        for objective in await Objective.find(Objective.user_id == sportifs[0].id).sort(+Objective.start_date).to_list():
            out = await with_progress(objective)
            late = " (en retard)" if out.late else ""
            print(f"  {objective.start_date} → {objective.end_date}  {objective.type:8} {out.status:9} "
                  f"{out.progress:3} %{late}  {objective.name}")
    print(f"\nAujourd'hui : {date.today()}")


if __name__ == "__main__":
    asyncio.run(main())
