"""Requêtes de l'administration : vue globale (agrégats anonymes), liste et détail des utilisateurs."""

import re
from datetime import date, datetime, time, timedelta, timezone

from beanie import PydanticObjectId

from app.models.admin_audit_log import AdminAuditLog, AuditAction
from app.models.exercise_log import ExerciseLog
from app.models.objective import Objective
from app.models.sport_activity import SportActivity
from app.models.user import Role, User
from app.schemas.admin import (
    ActivityShare,
    AdminSession,
    AdminSessionPage,
    AdminStats,
    AdminUserDetail,
    AdminUserPage,
    AdminUserRow,
    AuditLogOut,
    AuditLogPage,
    UserStatusFilter,
    WeeklyCount,
)

WEEKS_IN_CHART = 12
REGULAR_SESSIONS_PER_WEEK = 3


def _today_start() -> datetime:
    return datetime.combine(date.today(), time(), tzinfo=timezone.utc)


async def _activity_names(activity_ids: set[PydanticObjectId]) -> dict[PydanticObjectId, str]:
    if not activity_ids:
        return {}
    activities = await SportActivity.find({"_id": {"$in": list(activity_ids)}}).to_list()
    return {activity.id: activity.name for activity in activities}


def _objectives_in_progress_filter() -> dict:
    """Objectif en cours : la date du jour est comprise entre le début et la fin."""
    today = _today_start()
    return {"start_date": {"$lte": today}, "end_date": {"$gte": today}}


# ---------------------------------------------------------------------------
# Vue globale (B30)
# ---------------------------------------------------------------------------


async def _sessions_per_week(now: datetime) -> list[WeeklyCount]:
    this_monday = (now - timedelta(days=now.weekday())).date()
    first_monday = this_monday - timedelta(weeks=WEEKS_IN_CHART - 1)
    since = datetime.combine(first_monday, time(), tzinfo=timezone.utc)
    rows = await ExerciseLog.get_pymongo_collection().aggregate([
        {"$match": {"date": {"$gte": since}}},
        {"$group": {
            "_id": {"$dateTrunc": {"date": "$date", "unit": "week", "startOfWeek": "monday"}},
            "count": {"$sum": 1},
        }},
    ])
    counts = {row["_id"].date(): row["count"] async for row in rows}
    weeks = [first_monday + timedelta(weeks=i) for i in range(WEEKS_IN_CHART)]
    return [WeeklyCount(week_start=week, count=counts.get(week, 0)) for week in weeks]


async def _activity_breakdown(since: datetime) -> list[ActivityShare]:
    rows = await ExerciseLog.get_pymongo_collection().aggregate([
        {"$match": {"date": {"$gte": since}}},
        {"$group": {"_id": "$activity_id", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
    ])
    counts = [(row["_id"], row["count"]) async for row in rows]
    names = await _activity_names({activity_id for activity_id, _ in counts})
    total = sum(count for _, count in counts)
    return [
        ActivityShare(
            activity=names.get(activity_id, "Activité supprimée"),
            count=count,
            percent=round(100 * count / total, 1),
        )
        for activity_id, count in counts
    ]


async def get_stats(period_days: int) -> AdminStats:
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=period_days)
    athletes = User.find(User.role == Role.SPORTIF)

    sessions_by_user = await ExerciseLog.get_pymongo_collection().aggregate([
        {"$match": {"date": {"$gte": since}}},
        {"$group": {"_id": "$user_id", "count": {"$sum": 1}}},
    ])
    counts_per_user = [row["count"] async for row in sessions_by_user]
    weeks = period_days / 7
    regular = sum(1 for count in counts_per_user if count / weeks >= REGULAR_SESSIONS_PER_WEEK)

    return AdminStats(
        period_days=period_days,
        users_total=await athletes.count(),
        users_active=len(counts_per_user),
        users_new=await User.find(User.role == Role.SPORTIF, User.created_at >= since).count(),
        users_disabled=await User.find(User.role == Role.SPORTIF, User.is_active == False).count(),  # noqa: E712
        sessions_total=await ExerciseLog.find_all().count(),
        sessions_period=sum(counts_per_user),
        objectives_in_progress=await Objective.find(_objectives_in_progress_filter()).count(),
        regular_athletes_percent=round(100 * regular / len(counts_per_user), 1) if counts_per_user else 0.0,
        sessions_per_week=await _sessions_per_week(now),
        activity_breakdown=await _activity_breakdown(since),
    )


# ---------------------------------------------------------------------------
# Utilisateurs (B31) et détail (B33)
# ---------------------------------------------------------------------------


async def _session_summaries(user_ids: list[PydanticObjectId]) -> dict[PydanticObjectId, dict]:
    """Par utilisateur : nombre de séances, date de la dernière, activités pratiquées."""
    if not user_ids:
        return {}
    rows = await ExerciseLog.get_pymongo_collection().aggregate([
        {"$match": {"user_id": {"$in": user_ids}}},
        {"$group": {
            "_id": "$user_id",
            "count": {"$sum": 1},
            "last": {"$max": "$date"},
            "activity_ids": {"$addToSet": "$activity_id"},
        }},
    ])
    summaries = {row["_id"]: row async for row in rows}
    names = await _activity_names({a for s in summaries.values() for a in s["activity_ids"]})
    return {
        user_id: {
            "sessions_count": summary["count"],
            "last_session_at": summary["last"],
            "activities": sorted(names[a] for a in summary["activity_ids"] if a in names),
        }
        for user_id, summary in summaries.items()
    }


def _row(user: User, summary: dict | None) -> dict:
    summary = summary or {"sessions_count": 0, "last_session_at": None, "activities": []}
    return {
        "id": user.id,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "created_at": user.created_at,
        **summary,
    }


async def list_users(q: str | None, status: UserStatusFilter, skip: int, limit: int) -> AdminUserPage:
    filters: dict = {"role": Role.SPORTIF}

    # Exclure les comptes archivés par défaut
    if status == UserStatusFilter.ARCHIVED:
        filters["archived_at"] = {"$ne": None}
    else:
        filters["archived_at"] = None

    if q and q.strip():
        pattern = {"$regex": re.escape(q.strip()), "$options": "i"}
        filters["$or"] = [
            {"first_name": pattern},
            {"last_name": pattern},
            {"email": pattern},
        ]

    if status == UserStatusFilter.ACTIVE:
        filters["is_active"] = True
    elif status == UserStatusFilter.DISABLED:
        filters["is_active"] = False

    users = await User.find(filters).sort(-User.created_at).skip(skip).limit(limit).to_list()

    summaries = await _session_summaries([user.id for user in users])

    return AdminUserPage(
        items=[
            AdminUserRow(**_row(user, summaries.get(user.id)))
            for user in users
        ],
        total=await User.find(filters).count(),
        disabled_total=await User.find(
            User.role == Role.SPORTIF,
            User.is_active == False,  # noqa: E712
            User.archived_at == None,  # noqa: E711
        ).count(),
        skip=skip,
        limit=limit,
    )


def _age(birth_date: date | datetime | None) -> int | None:
    if birth_date is None:
        return None
    born = birth_date.date() if isinstance(birth_date, datetime) else birth_date
    today = date.today()
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


async def get_user_detail(user: User) -> AdminUserDetail:
    summaries = await _session_summaries([user.id])
    return AdminUserDetail(
        **_row(user, summaries.get(user.id)),
        age=_age(user.birth_date),
        sex=user.sex,
        height=user.height,
        weight=user.weight,
        level=user.level,
        objectives_total=await Objective.find(Objective.user_id == user.id).count(),
        objectives_in_progress=await Objective.find(
            {"user_id": user.id, **_objectives_in_progress_filter()}
        ).count(),
    )


async def list_user_sessions(user_id: PydanticObjectId, skip: int, limit: int) -> AdminSessionPage:
    logs = await ExerciseLog.find(ExerciseLog.user_id == user_id).sort(-ExerciseLog.date).skip(skip).limit(limit).to_list()
    names = await _activity_names({log.activity_id for log in logs})
    return AdminSessionPage(
        items=[
            AdminSession(
                id=log.id,
                date=log.date,
                activity=names.get(log.activity_id, "Activité supprimée"),
                difficulty=log.difficulty,
                metrics=log.metrics,
            )
            for log in logs
        ],
        total=await ExerciseLog.find(ExerciseLog.user_id == user_id).count(),
        skip=skip,
        limit=limit,
    )


# ---------------------------------------------------------------------------
# Journal d'audit (B34)
# ---------------------------------------------------------------------------


async def list_audit_logs(
    target_id: PydanticObjectId | None,
    action: AuditAction | None,
    skip: int,
    limit: int,
) -> AuditLogPage:
    filters: dict = {}
    if target_id is not None:
        filters["target_id"] = target_id
    if action is not None:
        filters["action"] = action
    # Départage par _id (croissant dans le temps) : deux actions peuvent tomber sur la même milliseconde
    logs = await (
        AdminAuditLog.find(filters).sort(-AdminAuditLog.created_at, -AdminAuditLog.id).skip(skip).limit(limit).to_list()
    )
    return AuditLogPage(
        items=[AuditLogOut(**log.model_dump()) for log in logs],
        total=await AdminAuditLog.find(filters).count(),
        skip=skip,
        limit=limit,
    )
