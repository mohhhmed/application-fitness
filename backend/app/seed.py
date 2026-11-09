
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

        # Réinitialiser les séances, objectifs et métriques de Léa pour refléter les données de démo à jour.
        await ExerciseLog.find(ExerciseLog.user_id == lea.id).delete()
        await Objective.find(Objective.user_id == lea.id).delete()
        await TrackedMetrics.find(TrackedMetrics.user_id == lea.id).delete()
        # Continuer pour recréer les données de démo ci-dessous.
    else:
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
        ).insert()

    # Séances de démonstration.
    run = activities["Course à pied"]
    gym = activities["Musculation"]
    velo = activities["Vélo"]

    now = datetime.now(timezone.utc)

    # --- Séances de course à pied (objectif 100 km ce mois-ci) ---
    # Jour 9 du mois : cible linéaire = 100 * 9/30 = 30 km. Léa en a fait ~18 km → EN RETARD.
    await ExerciseLog.insert_many(
        [
            ExerciseLog(
                user_id=lea.id,
                activity_id=run.id,
                date=now - timedelta(days=1),
                difficulty=1,
                metrics=[
                    RecordedMetric(name="Distance", value=5.2, unit="km"),
                    RecordedMetric(name="Durée", value=28, unit="min"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=run.id,
                date=now - timedelta(days=3),
                difficulty=3,
                note="Sortie longue sur les quais, vent de face au retour.",
                metrics=[
                    RecordedMetric(name="Distance", value=7.5, unit="km"),
                    RecordedMetric(name="Durée", value=42, unit="min"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=run.id,
                date=now - timedelta(days=6),
                difficulty=2,
                note="Reprise après repos.",
                metrics=[
                    RecordedMetric(name="Distance", value=5.3, unit="km"),
                    RecordedMetric(name="Durée", value=30, unit="min"),
                ],
            ),
            # --- Séances de musculation (objectif 12 séances ce mois) ---
            # Jour 9 du mois : cible = 12 * 9/30 ≈ 3,6 séances. Léa en a fait 5 → EN AVANCE.
            ExerciseLog(
                user_id=lea.id,
                activity_id=gym.id,
                date=now - timedelta(days=1),
                difficulty=2,
                metrics=[
                    RecordedMetric(name="Charge", value=65, unit="kg"),
                    RecordedMetric(name="Répétitions", value=48, unit="reps"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=gym.id,
                date=now - timedelta(days=2),
                difficulty=3,
                note="Circuit complet jambes.",
                metrics=[
                    RecordedMetric(name="Charge", value=70, unit="kg"),
                    RecordedMetric(name="Répétitions", value=40, unit="reps"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=gym.id,
                date=now - timedelta(days=4),
                difficulty=2,
                metrics=[
                    RecordedMetric(name="Charge", value=60, unit="kg"),
                    RecordedMetric(name="Répétitions", value=50, unit="reps"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=gym.id,
                date=now - timedelta(days=6),
                difficulty=1,
                note="Séance légère, récupération active.",
                metrics=[
                    RecordedMetric(name="Charge", value=50, unit="kg"),
                    RecordedMetric(name="Répétitions", value=60, unit="reps"),
                ],
            ),
            ExerciseLog(
                user_id=lea.id,
                activity_id=gym.id,
                date=now - timedelta(days=8),
                difficulty=2,
                metrics=[
                    RecordedMetric(name="Charge", value=62, unit="kg"),
                    RecordedMetric(name="Répétitions", value=44, unit="reps"),
                ],
            ),
        ]
    )

    # Objectifs de démonstration.
    first_day = now.date().replace(day=1)

    # Objectif 1 : 100 km de course ce mois-ci (EN RETARD : 18 km faits, cible du jour = 30 km)
    await Objective(
        user_id=lea.id,
        activity_id=run.id,
        name="100 km ce mois-ci",
        start_date=first_day,
        end_date=first_day.replace(day=30),
        metrics=[
            ObjectiveMetric(name="Distance", target_value=100, unit="km"),
        ],
    ).insert()

    # Objectif 2 : 12 séances de muscu ce mois-ci (EN AVANCE : 5 séances faites, cible du jour ≈ 3,6)
    await Objective(
        user_id=lea.id,
        activity_id=gym.id,
        name="12 séances muscu ce mois",
        start_date=first_day,
        end_date=first_day.replace(day=30),
        metrics=[
            ObjectiveMetric(name="Séances", target_value=12, unit="séances"),
        ],
    ).insert()

    # Objectif 3 : 200 km de vélo sur 20 jours — pas encore de séance (message neutre)
    await Objective(
        user_id=lea.id,
        activity_id=velo.id,
        name="200 km vélo · défi 3 semaines",
        start_date=first_day,
        end_date=first_day + timedelta(days=19),
        metrics=[
            ObjectiveMetric(name="Distance", target_value=200, unit="km"),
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
            TrackedMetrics(
                user_id=lea.id,
                activity_id=velo.id,
                metric_ids=[metrics["Distance"].id, metrics["Durée"].id],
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
