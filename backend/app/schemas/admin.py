"""Schémas des routes d'administration (B30 vue globale, B31 utilisateurs, B33 détail)."""

from datetime import date, datetime
from enum import StrEnum

from beanie import PydanticObjectId
from pydantic import BaseModel, EmailStr

from app.models.admin_audit_log import AuditAction
from app.models.exercise_log import RecordedMetric
from app.models.user import Role


# --- Vue globale (B30) : uniquement des agrégats, aucune donnée personnelle ---------------


class WeeklyCount(BaseModel):
    week_start: date  # lundi de la semaine
    count: int


class ActivityShare(BaseModel):
    activity: str
    count: int
    percent: float  # part des séances de la période, en %


class AdminStats(BaseModel):
    period_days: int
    users_total: int  # comptes sportifs
    users_active: int  # sportifs ayant enregistré au moins une séance sur la période
    users_new: int  # sportifs inscrits sur la période
    users_disabled: int
    sessions_total: int
    sessions_period: int
    objectives_in_progress: int
    regular_athletes_percent: float  # % des sportifs actifs avec ≥ 3 séances / semaine en moyenne
    sessions_per_week: list[WeeklyCount]  # 12 dernières semaines, de la plus ancienne à la plus récente
    activity_breakdown: list[ActivityShare]  # séances de la période par activité


# --- Utilisateurs (B31) --------------------------------------------------------------------


class UserStatusFilter(StrEnum):
    ALL = "all"
    ACTIVE = "active"
    DISABLED = "disabled"
    ARCHIVED = "archived"


class AdminUserRow(BaseModel):
    id: PydanticObjectId
    first_name: str | None
    last_name: str | None
    email: EmailStr
    role: Role
    is_active: bool
    created_at: datetime
    activities: list[str]  # activités pratiquées (d'après les séances)
    sessions_count: int
    last_session_at: datetime | None


class AdminUserPage(BaseModel):
    items: list[AdminUserRow]
    total: int  # nombre de comptes correspondant à la recherche / au filtre
    disabled_total: int  # comptes désactivés (tous, indépendamment du filtre)
    skip: int
    limit: int


# --- Détail d'un utilisateur (B33) ---------------------------------------------------------


class AdminUserDetail(AdminUserRow):
    age: int | None
    sex: str | None
    height: float | None
    weight: float | None
    level: str | None
    objectives_total: int
    objectives_in_progress: int


class AdminSession(BaseModel):
    id: PydanticObjectId
    date: datetime
    activity: str
    difficulty: int | None
    metrics: list[RecordedMetric]


class AdminSessionPage(BaseModel):
    items: list[AdminSession]
    total: int
    skip: int
    limit: int


# --- Journal d'audit (B34) -----------------------------------------------------------------


class AuditLogOut(BaseModel):
    id: PydanticObjectId
    admin_id: PydanticObjectId
    admin_email: str
    action: AuditAction
    target_type: str
    target_id: PydanticObjectId | None
    target_label: str | None
    details: str | None
    created_at: datetime


class AuditLogPage(BaseModel):
    items: list[AuditLogOut]
    total: int
    skip: int
    limit: int
