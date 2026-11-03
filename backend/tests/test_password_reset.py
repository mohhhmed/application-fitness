"""Carte B4 : mot de passe oublié (demande de lien) et réinitialisation."""

import uuid
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from pymongo import AsyncMongoClient

from app import database
from app.config import settings
from app.core.security import hash_refresh_token
from app.main import app
from app.models import PasswordResetToken, RefreshToken, User
from app.routers import auth
from app.services import password_reset
from app.services.password_reset import build_app_link

PASSWORD = "ancien12345"
NEW_PASSWORD = "nouveau12345"


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    database.client = AsyncMongoClient(settings.mongodb_uri, tz_aware=True)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def sent_links(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Remplace l'envoi de l'e-mail : on récupère les liens de l'app au lieu de les envoyer."""
    links: list[str] = []
    monkeypatch.setattr(auth, "send_reset_link", lambda email, token: links.append(build_app_link(token)))
    return links


@pytest.fixture
def email(client: TestClient) -> Iterator[str]:
    """Crée un compte neuf, puis le supprime avec ses jetons à la fin du test."""
    address = f"reset-{uuid.uuid4().hex[:8]}@example.com"
    response = client.post("/auth/register", json={
        "email": address, "first_name": "Test", "password": PASSWORD, "health_data_consent": True,
    })
    assert response.status_code == 201
    yield address

    async def cleanup() -> None:
        user = await User.find_one(User.email == address)
        if user is not None:
            await PasswordResetToken.find(PasswordResetToken.user_id == user.id).delete()
            await RefreshToken.find(RefreshToken.user_id == user.id).delete()
            await user.delete()

    client.portal.call(cleanup)


def token_from(link: str) -> str:
    return parse_qs(urlparse(link).query)["token"][0]


def request_link(client: TestClient, email: str, sent_links: list[str]) -> str:
    assert client.post("/auth/forgot-password", json={"email": email}).status_code == 202
    return token_from(sent_links[-1])


def login(client: TestClient, email: str, password: str) -> int:
    return client.post("/auth/login", json={"email": email, "password": password}).status_code


# ---------------------------------------------------------------------------
# Demande de lien
# ---------------------------------------------------------------------------


def test_same_response_for_existing_and_unknown_account(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    known = client.post("/auth/forgot-password", json={"email": email})
    unknown = client.post("/auth/forgot-password", json={"email": "inconnu-b4@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    # Un seul lien envoyé : celui du compte existant
    assert len(sent_links) == 1


def test_link_contains_token_and_is_stored_hashed(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    token = request_link(client, email, sent_links)
    assert sent_links[-1].startswith(settings.password_reset_url)

    async def stored(value: str) -> PasswordResetToken | None:
        return await PasswordResetToken.find_one(PasswordResetToken.token_hash == value)

    assert client.portal.call(stored, token) is None
    assert client.portal.call(stored, hash_refresh_token(token)) is not None


# ---------------------------------------------------------------------------
# Réinitialisation
# ---------------------------------------------------------------------------


def test_reset_success_changes_password_and_closes_sessions(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    session = client.post("/auth/login", json={"email": email, "password": PASSWORD}).json()
    token = request_link(client, email, sent_links)

    response = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 200

    assert login(client, email, PASSWORD) == 401
    assert login(client, email, NEW_PASSWORD) == 200
    # L'ancienne session ne peut plus être prolongée
    refreshed = client.post("/auth/refresh", json={"refresh_token": session["refresh_token"]})
    assert refreshed.status_code == 401


def test_token_can_only_be_used_once(client: TestClient, email: str, sent_links: list[str]) -> None:
    token = request_link(client, email, sent_links)
    first = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    second = client.post("/auth/reset-password", json={"token": token, "password": "autre123456"})
    assert first.status_code == 200
    assert second.status_code == 400


def test_archived_user_cannot_reset_password(
    client: TestClient,
    email: str,
    sent_links: list[str],
) -> None:
    token = request_link(client, email, sent_links)

    async def archive_user() -> None:
        user = await User.find_one(User.email == email)
        assert user is not None

        user.is_active = False
        user.archived_at = datetime.now(timezone.utc)
        await user.save()

    client.portal.call(archive_user)

    response = client.post(
        "/auth/reset-password",
        json={"token": token, "password": NEW_PASSWORD},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == (
        "Lien de réinitialisation invalide ou expiré"
    )



def test_new_request_invalidates_previous_link(
    client: TestClient, email: str, sent_links: list[str]
) -> None:
    old_token = request_link(client, email, sent_links)
    request_link(client, email, sent_links)
    response = client.post("/auth/reset-password", json={"token": old_token, "password": NEW_PASSWORD})
    assert response.status_code == 400


def test_expired_token_is_refused(client: TestClient, email: str, sent_links: list[str]) -> None:
    token = request_link(client, email, sent_links)

    async def expire() -> None:
        await PasswordResetToken.find(
            PasswordResetToken.token_hash == hash_refresh_token(token)
        ).update({"$set": {"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}})

    client.portal.call(expire)
    response = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 400
    assert login(client, email, PASSWORD) == 200


def test_unknown_token_is_refused(client: TestClient) -> None:
    response = client.post("/auth/reset-password", json={"token": "faux-jeton", "password": NEW_PASSWORD})
    assert response.status_code == 400
    assert response.json()["detail"] == "Lien de réinitialisation invalide ou expiré"


def test_open_page_redirects_to_the_app(client: TestClient) -> None:
    response = client.get("/auth/reset-password/open", params={"token": "abc-123"})
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert f"{settings.password_reset_url}?token=abc-123" in response.text


# ---------------------------------------------------------------------------
# Envoi de l'e-mail
# ---------------------------------------------------------------------------


class FakeSMTP:
    """Remplace smtplib.SMTP : garde les messages au lieu de contacter Gmail."""

    sent: list = []

    def __init__(self, host: str, port: int, timeout: int) -> None:
        self.host, self.port = host, port

    def __enter__(self) -> "FakeSMTP":
        return self

    def __exit__(self, *args: object) -> None:
        pass

    def starttls(self) -> None:
        pass

    def login(self, user: str, password: str) -> None:
        self.user = user

    def send_message(self, message) -> None:
        FakeSMTP.sent.append(message)


def test_email_is_sent_with_http_link_when_smtp_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    FakeSMTP.sent = []
    monkeypatch.setattr(password_reset.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(settings, "smtp_user", "chirontrack@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "app-password")
    monkeypatch.setattr(settings, "mail_from", "")  # indépendant du .env : l'expéditeur par défaut est SMTP_USER

    password_reset.send_reset_link("lea@example.com", "jeton-42")

    [message] = FakeSMTP.sent
    assert message["To"] == "lea@example.com"
    assert message["From"] == "chirontrack@gmail.com"
    body = message.get_body(("plain",)).get_content()
    assert f"{settings.api_public_url}/auth/reset-password/open?token=jeton-42" in body


def test_without_smtp_the_link_is_only_logged(monkeypatch: pytest.MonkeyPatch, caplog) -> None:
    FakeSMTP.sent = []
    monkeypatch.setattr(password_reset.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(settings, "smtp_user", "")

    with caplog.at_level("INFO", logger="uvicorn.error"):
        password_reset.send_reset_link("lea@example.com", "jeton-42")

    assert FakeSMTP.sent == []
    assert build_app_link("jeton-42") in caplog.text


@pytest.mark.parametrize("password", ["court1", "sanschiffreaucun"])
def test_invalid_new_password_is_refused(
    client: TestClient, email: str, sent_links: list[str], password: str
) -> None:
    token = request_link(client, email, sent_links)
    response = client.post("/auth/reset-password", json={"token": token, "password": password})
    assert response.status_code == 422
    # Le jeton n'a pas été consommé : il reste utilisable avec un mot de passe valide
    valid = client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    assert valid.status_code == 200
