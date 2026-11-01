"""Données de départ : catalogue d'activités, un compte admin et un compte sportif de démo.

Lancé automatiquement au démarrage de l'API si la base est vide.
À la main :  docker compose exec backend python -m app.seed
"""

import asyncio
from datetime import date, datetime, timedelta, timezone

from app.config import settings
from app.models import (
    ExerciseLog,
    Metric,
    Objective,
    ObjectiveMetric,
    RecordedMetric,
    SportActivity,
    TrackedMetrics,
    User,
)
from app.security import hash_password

CATALOG = ["Course à pied", "Musculation", "Natation", "Vélo", "Randonnée", "Yoga"]

# Catalogue des métriques (B9) : nom, unité, format de saisie (voir app/models/metric.py)
METRIC_CATALOG = [
    ("Distance", "km", "number"),
    ("Durée", "min", "duration"),
    ("Allure", "min/km", "pace"),
    ("Répétitions", "reps", "integer"),
    ("Charge", "kg", "number"),
    ("Dénivelé positif", "m", "number"),
    ("Distance natation", "m", "number"),  # RG9 : une autre unité que « Distance » (km) = une autre métrique
    ("FC moyenne", "bpm", "integer"),
    ("Séries", "séries", "integer"),
    ("Calories", "kcal", "number"),
]

DEMO_EMAIL = "lea.martin@demo.fr"
DEMO_PASSWORD = "demo12345"


async def seed_metrics() -> dict[str, Metric]:
    """Catalogue des métriques, sans doublon si on relance."""
    metrics: dict[str, Metric] = {}
    for name, unit, kind in METRIC_CATALOG:
        existing = await Metric.find_one(Metric.name == name)
        metrics[name] = existing or await Metric(name=name, unit=unit, kind=kind).insert()
    return metrics


async def seed() -> None:
    metrics = await seed_metrics()

    # Catalogue (sans doublon si on relance)
    activities: dict[str, SportActivity] = {}
    for name in CATALOG:
        existing = await SportActivity.find_one(
            SportActivity.name == name,
            SportActivity.user_id == None,  # noqa: E711
        )
        activities[name] = existing or await SportActivity(name=name).insert()

    # Compte administrateur (e-mail et mot de passe dans .env)
    if not await User.find_one(User.email == settings.admin_email):
        await User(
            first_name="Admin",
            last_name="Chiron Track",
            email=settings.admin_email,
            password_hash=hash_password(settings.admin_password),
            role="admin",
        ).insert()

    # Compte sportif de démo, avec quelques séances et un objectif
    if await User.find_one(User.email == DEMO_EMAIL):
        return
    lea = await User(
        first_name="Léa",
        last_name="Martin",
        email=DEMO_EMAIL,
        password_hash=hash_password(DEMO_PASSWORD),
        birth_date=date(1997, 5, 14),
        sex="female",
        height=168,
        weight=61,
        level="intermediate",
    ).insert()

    run = activities["Course à pied"]
    gym = activities["Musculation"]
    now = datetime.now(timezone.utc)
    await ExerciseLog.insert_many(
        [
            ExerciseLog(
                user_id=lea.id,
                activity_id=run.id,
                date=now - timedelta(days=1),
                difficulty=1,
                metrics=[
                    RecordedMetric(name="Distance", value=8.2, unit="km"),
                    RecordedMetric(name="Durée", value=42, unit="min"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=run.id,
                date=now - timedelta(days=3),
                difficulty=3,
                note="Sortie longue sur les quais, vent de face au retour.",
                metrics=[
                    RecordedMetric(name="Distance", value=10.5, unit="km"),
                    RecordedMetric(name="Durée", value=55, unit="min"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=gym.id,
                date=now - timedelta(days=3),
                difficulty=2,
                metrics=[
                    RecordedMetric(name="Charge", value=60, unit="kg"),
                    RecordedMetric(name="Répétitions", value=40, unit="reps"),
                ],
            ),
        ]
    )

    first_day = now.date().replace(day=1)
    await Objective(
        user_id=lea.id,
        activity_id=run.id,
        name="100 km ce mois-ci",
        start_date=first_day,
        end_date=first_day + timedelta(days=30),
        metrics=[ObjectiveMetric(name="Distance", target_value=100, unit="km")],
    ).insert()

    # Métriques suivies par Léa (B9)
    await TrackedMetrics.insert_many(
        [
            TrackedMetrics(
                user_id=lea.id,
                activity_id=run.id,
                metric_ids=[metrics["Distance"].id, metrics["Durée"].id, metrics["Allure"].id],
            ),
            TrackedMetrics(
                user_id=lea.id,
                activity_id=gym.id,
                metric_ids=[metrics["Charge"].id, metrics["Répétitions"].id],
            ),
        ]
    )


async def seed_if_empty() -> None:
    await seed_metrics()  # aussi dans une base déjà remplie, créée avant le catalogue des métriques
    if await User.count() == 0:
        await seed()


async def main() -> None:
    from app.database import init_db

    await init_db()
    await seed()
    print("Seed terminé.")


if __name__ == "__main__":
    asyncio.run(main())
