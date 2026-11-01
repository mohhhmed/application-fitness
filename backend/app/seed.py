
"""Données initiales : catalogue d'activités et comptes de démonstration.

Exécuté automatiquement au démarrage de l'API.
Les éléments existants sont conservés.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone

from beanie import PydanticObjectId

from app.config import settings
from app.core.security import hash_password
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

CATALOG = [
    "Course à pied",
    "Musculation",
    "Natation",
    "Vélo",
    "Randonnée",
    "Yoga",
]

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

    # Collection MongoDB utilisée pour les opérations directes sur les utilisateurs.
    users_collection = User.get_pymongo_collection()

    # Catalogue : ne pas créer de doublons.
    activities: dict[str, SportActivity] = {}

    for name in CATALOG:
        existing = await SportActivity.find_one(
            SportActivity.name == name,
            SportActivity.user_id == None,  # noqa: E711
        )

        activities[name] = existing or await SportActivity(
            name=name
        ).insert()

    # Compte administrateur : création ou réparation.
    admin_user = await users_collection.find_one(
        {"email": settings.admin_email}
    )

    if admin_user is None:
        await User(
            first_name="Admin",
            last_name="Chiron Track",
            email=settings.admin_email,
            hashed_password=hash_password(settings.admin_password),
            role="admin",
            is_active=True,
        ).insert()
    else:
        # Ne pas écraser un mot de passe déjà existant.
        admin_updates = {
            "role": "admin",
            "is_active": True,
        }

        if not admin_user.get("hashed_password"):
            admin_updates["hashed_password"] = hash_password(
                settings.admin_password
            )

        await users_collection.update_one(
            {"_id": admin_user["_id"]},
            {"$set": admin_updates},
        )

    # Compte sportif de démonstration.
    demo_user = await users_collection.find_one(
        {"email": DEMO_EMAIL}
    )

    if demo_user:
        # Réparer uniquement les champs manquants ou invalides.
        updates = {}

        if not demo_user.get("hashed_password"):
            updates["hashed_password"] = hash_password(DEMO_PASSWORD)

        if demo_user.get("role") == "athlete":
            updates["role"] = "sportif"

        if "role" not in demo_user:
            updates["role"] = "sportif"

        if updates:
            await users_collection.update_one(
                {"_id": demo_user["_id"]},
                {"$set": updates},
            )

        # Récupérer le document après réparation.
        lea = await User.get(
            PydanticObjectId(demo_user["_id"])
        )

        if lea is None:
            raise RuntimeError(
                "Impossible de récupérer le compte de démonstration."
            )

        # L'utilisateur existe déjà : ne pas recréer ses séances.
        return

    # Créer le compte de démonstration s'il n'existe pas.
    lea = await User(
        first_name="Léa",
        last_name="Martin",
        email=DEMO_EMAIL,
        hashed_password=hash_password(DEMO_PASSWORD),
        role="sportif",
        birth_date=date(1997, 5, 14),
        sex="female",
        height=168,
        weight=61,
        level="intermediate",
    ).insert()

    # Séances de démonstration.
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
                    RecordedMetric(
                        name="Distance",
                        value=8.2,
                        unit="km",
                    ),
                    RecordedMetric(
                        name="Durée",
                        value=42,
                        unit="min",
                    ),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=run.id,
                date=now - timedelta(days=3),
                difficulty=3,
                note="Sortie longue sur les quais, vent de face au retour.",
                metrics=[
                    RecordedMetric(
                        name="Distance",
                        value=10.5,
                        unit="km",
                    ),
                    RecordedMetric(
                        name="Durée",
                        value=55,
                        unit="min",
                    ),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=gym.id,
                date=now - timedelta(days=3),
                difficulty=2,
                metrics=[
                    RecordedMetric(
                        name="Charge",
                        value=60,
                        unit="kg",
                    ),
                    RecordedMetric(
                        name="Répétitions",
                        value=40,
                        unit="reps",
                    ),
                ],
            ),
        ]
    )

    # Objectif de démonstration.
    first_day = now.date().replace(day=1)

    await Objective(
        user_id=lea.id,
        activity_id=run.id,
        name="100 km ce mois-ci",
        start_date=first_day,
        end_date=first_day + timedelta(days=30),
        metrics=[
            ObjectiveMetric(
                name="Distance",
                target_value=100,
                unit="km",
            )
        ],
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
    await seed()


async def main() -> None:
    from app.database import init_db

    await init_db()
    await seed()

    print("Seed terminé.")


if __name__ == "__main__":
    asyncio.run(main())
