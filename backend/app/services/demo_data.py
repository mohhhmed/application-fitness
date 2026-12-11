"""Données de démonstration : un historique de 4 mois, cohérent, pour un sportif.

Tout est daté par rapport à aujourd'hui, et les cibles des objectifs sont calculées à partir des
séances générées : chaque compte voit les mêmes cas (atteint, pas atteint, en cours en avance ou en
retard, abandonné, à venir, cumulé, en une fois, plusieurs métriques, activité personnelle, activité
archivée, pause de 10 jours). Les valeurs varient un peu d'un compte à l'autre.
"""

import math
import random
from calendar import monthrange
from datetime import date, datetime, time, timedelta, timezone

from app.models import ExerciseLog, Metric, Objective, RecordedMetric, SportActivity, TrackedMetrics
from app.models.objective import ObjectiveMetric
from app.models.user import User

MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
          "septembre", "octobre", "novembre", "décembre"]

# Métriques suivies par activité, dans l'ordre du formulaire de séance
TRACKED = {
    "Course à pied": ["Distance", "Durée", "Allure", "FC moyenne", "Calories"],
    "Marche à pied": ["Distance", "Durée", "Calories"],
    "Vélo": ["Distance", "Durée", "Dénivelé positif", "Calories"],
    "Natation": ["Distance natation", "Durée"],
    "Musculation": ["Charge", "Répétitions", "Séries", "Durée"],
    "Yoga": ["Durée"],
    "Randonnée": ["Distance", "Durée", "Dénivelé positif"],
    "Escalade": ["Durée", "FC moyenne"],
    "Boxe": ["Durée", "Calories"],
}
OPTIONAL = {"FC moyenne", "Calories"}  # parfois non saisies, comme dans la vraie vie

NOTES = {
    "Course à pied": ["Bonnes sensations", "Jambes lourdes au début", "Fractionné 6 x 400 m", "Sortie longue au bord du canal",
                      "Vent de face au retour", "Footing de récupération"],
    "Marche à pied": ["Marche du midi", "Balade au parc", "Aller-retour au travail à pied"],
    "Vélo": ["Sortie en groupe", "Col du coin, belle montée", "Pluie sur la fin", "Sortie tranquille"],
    "Natation": ["Travail technique crawl", "Séries de 100 m", "Bassin bondé"],
    "Musculation": ["Haut du corps", "Bas du corps", "Développé couché, nouveau record", "Séance courte"],
    "Yoga": ["Vinyasa", "Étirements du dos", "Yoga doux du matin"],
    "Randonnée": ["Boucle en forêt", "Sommet avec vue dégagée", "Randonnée en famille"],
    "Escalade": ["Bloc en salle", "Voies en tête", "Séance avec les collègues"],
    "Boxe": ["Sac de frappe", "Sparring léger", "Cardio boxe"],
}


def _month_start(day: date, back: int) -> date:
    """Premier jour du mois, `back` mois avant celui de `day` (négatif : mois suivants)."""
    index = day.year * 12 + day.month - 1 - back
    return date(index // 12, index % 12 + 1, 1)


def _month_end(start: date) -> date:
    return start.replace(day=monthrange(start.year, start.month)[1])


def _nice(value: float, up: bool) -> float:
    """Arrondit à une valeur ronde (2 chiffres significatifs), vers le haut ou vers le bas."""
    if value <= 0:
        return 1
    step = 10 ** max(math.floor(math.log10(value)) - 1, 0)
    rounded = (math.ceil if up else math.floor)(value / step) * step
    return max(rounded, step)


def _fmt(value: float) -> str:
    """11000 -> « 11 000 »"""
    return f"{value:,.0f}".replace(",", " ") if value >= 1000 else f"{value:g}"


class _Builder:
    def __init__(self, user: User, today: date):
        self.user = user
        self.today = today
        self.rng = random.Random(str(user.id))
        self.logs: list[ExerciseLog] = []
        self.activities: dict[str, SportActivity] = {}

    def vary(self, value: float, spread: float) -> float:
        return value + self.rng.uniform(-spread, spread)

    def add(self, activity: str, day: date, values: dict[str, float], difficulty: int, note: str | None = None,
            hour: time = time(6, 30)) -> None:
        if day > self.today:
            return
        when = datetime.combine(day, hour, tzinfo=timezone.utc)
        if when > datetime.now(timezone.utc):
            return
        units = self.units
        metrics = [
            RecordedMetric(name=name, value=round(value, 2), unit=units[name])
            for name, value in values.items()
            if not (name in OPTIONAL and self.rng.random() < 0.2)
        ]
        if note is None and self.rng.random() < 0.35:
            note = self.rng.choice(NOTES[activity])
        self.logs.append(ExerciseLog(user_id=self.user.id, activity_id=self.activities[activity].id, date=when,
                                     difficulty=difficulty, note=note, metrics=metrics))

    def logs_of(self, activity: str, start: date, end: date) -> list[ExerciseLog]:
        aid = self.activities[activity].id
        return [log for log in self.logs if log.activity_id == aid and start <= log.date.date() <= end]

    def total(self, activity: str, metric: str, start: date, end: date) -> float:
        return sum(m.value for log in self.logs_of(activity, start, end) for m in log.metrics if m.name == metric)

    def best(self, activity: str, metric: str, start: date, end: date) -> float:
        return max((m.value for log in self.logs_of(activity, start, end) for m in log.metrics if m.name == metric),
                   default=0)


def _sessions(b: _Builder) -> None:
    """Le planning de la semaine type, avec une progression sur 4 mois et une pause de 10 jours."""
    t = b.today
    m0, m1, m2, m3, m4 = (_month_start(t, k) for k in range(5))
    first = m4 + timedelta(days=10)
    pause = (m1 + timedelta(days=2), m1 + timedelta(days=11))  # malade : aucune séance
    test_fail, test_ok = m1 + timedelta(days=15), m1 + timedelta(days=21)  # tests sur 10 km
    span = (t - first).days or 1
    # Randonnées : le premier samedi de septembre et d'octobre, puis une grande sortie mi-octobre
    big_hike = m2 + timedelta(days=(5 - m2.weekday()) % 7 + 7)
    hikes = {m + timedelta(days=(5 - m.weekday()) % 7) for m in (m3, m2)} | {big_hike}

    day = first
    while day <= t:
        p = (day - first).days / span  # progression de 0 à 1
        wd = day.weekday()
        if pause[0] <= day <= pause[1]:
            day += timedelta(days=1)
            continue
        if day == pause[1] + timedelta(days=1):
            b.add("Course à pied", day, {"Distance": 4.0, "Durée": 27, "Allure": 6.75, "FC moyenne": 142,
                                         "Calories": 270}, 1, "Reprise en douceur après une semaine malade")
            day += timedelta(days=1)
            continue

        # Course : mardi et jeudi, sortie longue le dimanche
        if day in (test_fail, test_ok):
            minutes = 57.0 if day == test_fail else 52.5
            note = "Test sur 10 km, encore un peu juste" if day == test_fail else "Test sur 10 km, sous les 55 minutes"
            b.add("Course à pied", day, {"Distance": 10.0, "Durée": minutes, "Allure": minutes / 10,
                                         "FC moyenne": 171, "Calories": 690}, 3, note, time(9, 0))
        elif wd in (1, 3, 6):
            long_run = wd == 6
            km = b.vary(9 + 8 * p, 1.2) if long_run else b.vary(6 + 2.5 * p, 0.8)
            pace = b.vary(6.3 - 0.6 * p + (0.25 if long_run else 0), 0.15)
            b.add("Course à pied", day, {"Distance": km, "Durée": km * pace, "Allure": pace,
                                         "FC moyenne": round(b.vary(148 if long_run else 155, 6)),
                                         "Calories": round(km * 68)},
                  3 if km > 14 else b.rng.choice([1, 2, 2]), hour=time(7, 30) if long_run else time(17, 30))

        # Marche à pied : le midi, mardi et vendredi
        if wd in (1, 4):
            km = b.vary(4.5, 1.2)
            b.add("Marche à pied", day, {"Distance": km, "Durée": km * b.vary(12, 0.8), "Calories": round(km * 55)},
                  1, hour=time(11, 45))

        # Vélo : le samedi, parfois aussi le mercredi soir en été
        if (wd == 5 and day not in hikes) or (wd == 2 and day < m2 and b.rng.random() < 0.5):
            km = min(b.vary(35 + 45 * p, 10), 85) if day < m2 else b.vary(40 + 30 * p, 12)
            speed = b.vary(24, 2)
            b.add("Vélo", day, {"Distance": km, "Durée": km / speed * 60, "Dénivelé positif": round(km * b.vary(11, 4)),
                                "Calories": round(km * 26)}, 3 if km > 70 else 2, hour=time(8, 0))

        # Natation : le mercredi midi
        if wd == 2:
            meters = round(min(b.vary(1100 + 800 * p, 120), 1850) / 50) * 50
            b.add("Natation", day, {"Distance natation": meters, "Durée": meters / 100 * b.vary(2.4 - 0.3 * p, 0.1)},
                  2, hour=time(11, 30))

        # Musculation : lundi et vendredi, charge en progression
        if wd in (0, 4) and day >= first + timedelta(days=7):
            b.add("Musculation", day, {"Charge": round(b.vary(42 + 26 * p, 2) * 2) / 2,
                                       "Répétitions": b.rng.choice([8, 10, 12]), "Séries": b.rng.choice([3, 4, 4, 5]),
                                       "Durée": round(b.vary(55, 12))}, b.rng.choice([2, 2, 3]), hour=time(18, 0))

        # Yoga : nouvelle habitude depuis le mois dernier, le dimanche soir et parfois le mercredi
        if day >= m1 and (wd == 6 or (wd == 2 and b.rng.random() < 0.4)):
            b.add("Yoga", day, {"Durée": b.rng.choice([30, 45, 45, 60])}, 1, hour=time(19, 0))

        # Randonnée : à la place du vélo ce samedi-là
        if day in hikes and day != big_hike:
            km = b.vary(16, 3)
            b.add("Randonnée", day, {"Distance": km, "Durée": km * 16, "Dénivelé positif": round(b.vary(800, 150))},
                  2, hour=time(8, 0))

        # Escalade (activité personnelle) : un jeudi sur deux depuis la mi-octobre
        if wd == 3 and day >= m2 + timedelta(days=14) and (day - first).days // 7 % 2 == 0:
            b.add("Escalade", day, {"Durée": b.rng.choice([90, 105, 120]), "FC moyenne": round(b.vary(128, 8))},
                  2, hour=time(19, 0))

        # Boxe (activité personnelle archivée depuis) : lundi et mercredi soir, août et septembre
        if wd in (0, 2) and day < m2 and b.rng.random() < 0.7:
            minutes = b.rng.choice([60, 75])
            b.add("Boxe", day, {"Durée": minutes, "Calories": minutes * 10}, b.rng.choice([2, 3]), hour=time(19, 30))
        day += timedelta(days=1)

    # La grande randonnée, plus de 1 000 m de dénivelé
    b.add("Randonnée", big_hike, {"Distance": 21.5, "Durée": 390, "Dénivelé positif": 1180}, 3,
          "Grande boucle en montagne, 1 180 m de dénivelé", time(7, 0))


def _objectives(b: _Builder) -> list[Objective]:
    t = b.today
    m0, m1, m2, m3 = (_month_start(t, k) for k in range(4))
    e0, e1, e2, e3 = (_month_end(m) for m in (m0, m1, m2, m3))
    first = _month_start(t, 4) + timedelta(days=10)
    month = lambda d: MONTHS[d.month - 1]  # noqa: E731
    obj = []

    def add(activity, name, start, end, metrics, type_="cumule", abandoned=False, description=None):
        obj.append(Objective(user_id=b.user.id, activity_id=b.activities[activity].id, name=name, description=description,
                             start_date=start, end_date=end, type=type_, abandoned=abandoned,
                             metrics=[ObjectiveMetric(**m) for m in metrics]))

    # Course : un objectif par mois, et un projet abandonné en cours de route
    km = _nice(b.total("Course à pied", "Distance", m3, e3) * 0.9, up=False)
    add("Course à pied", f"{km:g} km en {month(m3)}", m3, e3, [{"name": "Distance", "target_value": km, "unit": "km"}])
    km = _nice(b.total("Course à pied", "Distance", m2, e2) * 1.3, up=True)
    add("Course à pied", f"{km:g} km en {month(m2)}", m2, e2, [{"name": "Distance", "target_value": km, "unit": "km"}])
    add("Course à pied", "10 km en moins de 55 min", m1, e1, [
        {"name": "Distance", "target_value": 10, "unit": "km"},
        {"name": "Durée", "target_value": 55, "unit": "min", "direction": "max"},
    ], "une_fois", description="Les 10 km et le temps dans la même sortie")
    days_done = (t - m0).days + 1
    pace = b.total("Course à pied", "Distance", m0, t) / days_done
    km = _nice(max(pace * ((e0 - m0).days + 1) * 1.05, 20), up=True)
    add("Course à pied", f"{km:g} km et 12 séances en {month(m0)}", m0, e0, [
        {"name": "Distance", "target_value": km, "unit": "km"},
        {"name": "Nombre de séances", "target_value": 12, "unit": "séances"},
    ])
    add("Course à pied", "Préparer un marathon", first + timedelta(days=5), e1,
        [{"name": "Distance", "target_value": 700, "unit": "km"}], abandoned=True,
        description="Abandonné après la pause de novembre")

    # Marche à pied : octobre atteint, et un volume en cours sur deux mois
    km = _nice(b.total("Marche à pied", "Distance", m2, e2) * 0.9, up=False)
    add("Marche à pied", f"{km:g} km de marche en {month(m2)}", m2, e2,
        [{"name": "Distance", "target_value": km, "unit": "km"}])
    km = _nice(b.total("Marche à pied", "Distance", m1, t) / ((t - m1).days + 1) * ((e0 - m1).days + 1) * 1.1, up=True)
    add("Marche à pied", f"{km:g} km de marche d'ici fin {month(m0)}", m1, e0,
        [{"name": "Distance", "target_value": km, "unit": "km"}])

    # Vélo : une sortie de 100 km jamais réussie, et un gros volume sur 3 mois, en retard
    add("Vélo", "Une sortie de 100 km", first, e3, [{"name": "Distance", "target_value": 100, "unit": "km"}], "une_fois")
    elapsed, length = (t - m2).days + 1, (e0 - m2).days + 1
    km = _nice(b.total("Vélo", "Distance", m2, t) / elapsed * length * 1.4, up=True)
    add("Vélo", f"{_fmt(km)} km d'ici fin {month(m0)}", m2, e0, [{"name": "Distance", "target_value": km, "unit": "km"}])

    # Natation : volume atteint, puis 2 km d'une traite en cours
    meters = _nice(b.total("Natation", "Distance natation", m3, e2) * 0.85, up=False)
    add("Natation", f"{_fmt(meters)} m en deux mois", m3, e2, [{"name": "Distance natation", "target_value": meters, "unit": "m"}])
    add("Natation", "Nager 2 000 m d'une traite", m1, e0 + timedelta(days=15),
        [{"name": "Distance natation", "target_value": 2000, "unit": "m"}], "une_fois")

    # Musculation : record de charge atteint, puis régularité en avance
    mid1 = m3 + timedelta(days=14)
    end1 = m1 + timedelta(days=14)
    kg = _nice(b.best("Musculation", "Charge", mid1, end1) - 1, up=False)
    add("Musculation", f"Soulever {kg:g} kg", mid1, end1, [{"name": "Charge", "target_value": kg, "unit": "kg"}], "une_fois")
    start, end = end1 + timedelta(days=1), _month_start(t, -1) + timedelta(days=14)
    done = len(b.logs_of("Musculation", start, t))
    count = max(math.floor(done / ((t - start).days + 1) * ((end - start).days + 1) * 0.85), done + 1)
    add("Musculation", f"{count} séances de musculation", start, end,
        [{"name": "Nombre de séances", "target_value": count, "unit": "séances"}])

    # Yoga : en cours, puis un objectif qui commence le mois prochain
    minutes = _nice(b.total("Yoga", "Durée", m1, t) / ((t - m1).days + 1) * ((e0 - m1).days + 1) * 0.85, up=False)
    add("Yoga", f"{minutes:g} min de yoga", m1, e0, [{"name": "Durée", "target_value": minutes, "unit": "min"}])
    nxt = _month_start(t, -1)
    add("Yoga", f"Yoga tous les jours en {month(nxt)}", nxt, _month_end(nxt),
        [{"name": "Nombre de séances", "target_value": _month_end(nxt).day, "unit": "séances"}])

    # Randonnée : plus de 1 000 m de dénivelé en une sortie
    add("Randonnée", "1 000 m de dénivelé en une sortie", m3, e2,
        [{"name": "Dénivelé positif", "target_value": 1000, "unit": "m"}], "une_fois")

    # Escalade (personnelle) : volume qui ne sera sans doute pas tenu
    start = m2 + timedelta(days=14)
    minutes = math.ceil(b.total("Escalade", "Durée", start, t) * 1.8 / 60) * 60
    add("Escalade", f"{minutes / 60:g} h de grimpe", start, t + timedelta(days=5),
        [{"name": "Durée", "target_value": minutes, "unit": "min"}])

    # Boxe (archivée) : objectif fini sans être atteint
    count = len(b.logs_of("Boxe", first, e3)) + 6
    add("Boxe", f"{count} séances de boxe", first, e3, [{"name": "Nombre de séances", "target_value": count, "unit": "séances"}])
    return obj


async def fill_for_user(user: User, today: date | None = None) -> None:
    """Crée les activités personnelles, les métriques suivies, les séances et les objectifs d'un sportif."""
    b = _Builder(user, today or date.today())
    catalogue = {a.name: a for a in await SportActivity.find(SportActivity.user_id == None).to_list()}  # noqa: E711
    metrics = {m.name: m for m in await Metric.find(Metric.user_id == None).to_list()}  # noqa: E711
    b.units = {name: m.unit for name, m in metrics.items()}

    personal = [SportActivity(name="Escalade", user_id=user.id), SportActivity(name="Boxe", user_id=user.id)]
    for activity in personal:
        await activity.insert()
    b.activities = {name: catalogue[name] for name in TRACKED if name in catalogue}
    b.activities.update({a.name: a for a in personal})

    await TrackedMetrics.insert_many([
        TrackedMetrics(user_id=user.id, activity_id=b.activities[name].id, metric_ids=[metrics[m].id for m in names])
        for name, names in TRACKED.items() if name in b.activities
    ])
    user.chosen_activity_ids = [catalogue[name].id for name in TRACKED if name in catalogue]
    await user.save()

    _sessions(b)
    b.logs.sort(key=lambda log: log.date)
    await ExerciseLog.insert_many(b.logs)
    await Objective.insert_many(_objectives(b))

    # La boxe est arrêtée : activité archivée (RG8), son historique reste visible
    personal[1].is_archived = True
    await personal[1].save()
