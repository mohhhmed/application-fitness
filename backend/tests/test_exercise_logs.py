import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.api.exercise_logs import ACTIVITY_IDS, LOGS
from app.main import app

client = TestClient(app)
ME, OTHER = {"X-User-Id": "u1"}, {"X-User-Id": "u2"}
RUN, GYM, _ = sorted(ACTIVITY_IDS)


@pytest.fixture(autouse=True)
def clean():
    LOGS.clear()
    with client:  # démarre l'app (connexion à MongoDB) : le catalogue des métriques est lu en base
        yield


def body(days=0, **kw):
    date = datetime.now(timezone.utc) + timedelta(days=days)
    return {
        "date": date.isoformat(),
        "difficulty": 2,
        "note": "Sortie facile",
        "activity_id": RUN,
        "metrics": [{"name": "Durée", "value": 42, "unit": "min"}],
        **kw,
    }


def add(days=0, headers=ME, **kw):
    r = client.post("/exercise-logs", json=body(days, **kw), headers=headers)
    assert r.status_code == 201
    return r.json()


def day(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def test_create():
    start = time.perf_counter()
    r = client.post("/exercise-logs", json=body(), headers=ME)
    assert time.perf_counter() - start < 1  # performance : < 1 s
    assert r.status_code == 201
    log = r.json()
    assert len(log["_id"]) == 24 and log["user_id"] == "u1"
    assert log["activity_id"] == RUN and log["difficulty"] == 2 and log["note"] == "Sortie facile"
    assert log["metrics"] == [{"name": "Durée", "value": 42.0, "unit": "min"}]


def test_future_date_refused_past_date_accepted():  # RG2
    assert client.post("/exercise-logs", json=body(days=1), headers=ME).status_code == 422
    assert LOGS == {}
    assert client.post("/exercise-logs", json=body(days=-30), headers=ME).status_code == 201


def test_unknown_activity_refused():
    r = client.post("/exercise-logs", json=body(activity_id="x" * 24), headers=ME)
    assert r.status_code == 404


def test_update():
    log = add()
    r = client.put(f"/exercise-logs/{log['_id']}", json=body(-2, difficulty=3, note="Dur"), headers=ME)
    assert r.status_code == 200
    assert r.json()["_id"] == log["_id"] and r.json()["difficulty"] == 3 and r.json()["note"] == "Dur"
    # modifier vers une date future est aussi refusé
    assert client.put(f"/exercise-logs/{log['_id']}", json=body(days=2), headers=ME).status_code == 422


def test_update_someone_elses_log_refused():
    log = add()
    r = client.put(f"/exercise-logs/{log['_id']}", json=body(difficulty=1), headers=OTHER)
    assert r.status_code == 404
    assert LOGS[log["_id"]].difficulty == 2


def test_delete():
    log = add()
    assert client.delete(f"/exercise-logs/{log['_id']}", headers=ME).status_code == 204
    assert client.get(f"/activities/{RUN}/exercise-logs", headers=ME).json() == []
    assert client.delete(f"/exercise-logs/{log['_id']}", headers=ME).status_code == 404


def test_delete_someone_elses_log_refused():
    log = add()
    assert client.delete(f"/exercise-logs/{log['_id']}", headers=OTHER).status_code == 404
    assert log["_id"] in LOGS


def test_history_most_recent_first():
    for days in (-3, -10, 0, -1):  # saisie dans le désordre (a posteriori)
        add(days)
    add(activity_id=GYM)  # autre activité
    add(headers=OTHER)  # autre utilisateur
    r = client.get(f"/activities/{RUN}/exercise-logs", headers=ME)
    assert r.status_code == 200
    dates = [day(l["date"]) for l in r.json()]
    assert len(dates) == 4 and dates == sorted(dates, reverse=True)


def test_new_log_appears_immediately_in_history():
    log = add(-5)
    assert [l["_id"] for l in client.get(f"/activities/{RUN}/exercise-logs", headers=ME).json()] == [log["_id"]]
