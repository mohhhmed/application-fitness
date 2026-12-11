import pytest
from pymongo import AsyncMongoClient

from app import database
from app.config import settings


@pytest.fixture(autouse=True)
def fresh_mongo_client() -> None:
    """Un client MongoDB neuf pour chaque test.

    Chaque TestClient fait tourner l'app dans sa propre boucle asyncio, et un client MongoDB
    reste lié à la première boucle qui l'utilise : en le partageant, le 2e test planterait.
    """
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    settings.demo_data = False  # les tests partent de comptes vides
