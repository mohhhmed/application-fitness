from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_protected_route_requires_token() -> None:
    """RG1 : une route protégée refuse un utilisateur non connecté."""
    assert client.get("/users/me").status_code == 401


def test_protected_route_rejects_bad_token() -> None:
    response = client.get("/users/me", headers={"Authorization": "Bearer fake"})
    assert response.status_code == 401


def test_admin_route_requires_token() -> None:
    assert client.get("/admin/users").status_code == 401