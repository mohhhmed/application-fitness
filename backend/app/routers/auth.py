"""Routes d'authentification : inscription, connexion, rafraîchissement, déconnexion,
mot de passe oublié."""

from datetime import datetime, timezone

from beanie import PydanticObjectId
from fastapi import APIRouter, HTTPException, status

from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    password_reset_expiry,
    refresh_token_expiry,
    verify_password,
)
from app.models.password_reset_token import PasswordResetToken
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    MessageOut,
    RefreshRequest,
    ResetPasswordRequest,
    TokenPair,
)
from app.schemas.user import RegisterRequest, UserOut
from app.services.password_reset import build_reset_link, send_reset_link

router = APIRouter(prefix="/auth", tags=["auth"])

_CREDENTIALS_ERROR = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Email ou mot de passe incorrect",
)


async def _issue_tokens(user: User) -> TokenPair:
    """Crée un access token JWT et un refresh token opaque persisté (hashé)."""
    refresh_plain = generate_refresh_token()
    await RefreshToken(
        user_id=PydanticObjectId(user.id),
        token_hash=hash_refresh_token(refresh_plain),
        expires_at=refresh_token_expiry(),
    ).insert()
    return TokenPair(
        access_token=create_access_token(str(user.id), user.role),
        refresh_token=refresh_plain,
    )


@router.post(
    "/register",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
    summary="Inscription",
    responses={409: {"description": "Email déjà utilisé"}},
)
async def register(body: RegisterRequest) -> User:
    """Inscription : email unique (409 si déjà pris), mot de passe validé puis hashé."""
    if await User.find_one(User.email == body.email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un compte existe déjà avec cet email",
        )
    user = User(
        email=body.email,
        first_name=body.first_name,
        hashed_password=hash_password(body.password),
        health_data_consent=body.health_data_consent,
    )
    await user.insert()
    return user


@router.post(
    "/login",
    response_model=TokenPair,
    summary="Connexion",
    responses={
        401: {"description": "Email ou mot de passe incorrect"},
        403: {"description": "Compte désactivé"},
    },
)
async def login(body: LoginRequest) -> TokenPair:
    """Connexion : vérifie les identifiants et émet un couple de jetons."""
    user = await User.find_one(User.email == body.email)
    if user is None or not verify_password(body.password, user.hashed_password):
        raise _CREDENTIALS_ERROR
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Compte désactivé")
    return await _issue_tokens(user)


@router.post(
    "/refresh",
    response_model=TokenPair,
    summary="Rafraîchir les jetons",
    responses={401: {"description": "Refresh token invalide, révoqué ou expiré"}},
)
async def refresh(body: RefreshRequest) -> TokenPair:
    """Échange un refresh token valide contre un nouveau couple (rotation)."""
    stored = await RefreshToken.find_one(
        RefreshToken.token_hash == hash_refresh_token(body.refresh_token)
    )
    now = datetime.now(timezone.utc)
    if stored is None or stored.revoked or stored.expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token invalide ou expiré",
        )
    user = await User.get(stored.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Compte invalide")
    stored.revoked = True
    await stored.save()
    return await _issue_tokens(user)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Déconnexion",
)
async def logout(body: RefreshRequest) -> None:
    """Déconnexion : révoque le refresh token en base (idempotent)."""
    stored = await RefreshToken.find_one(
        RefreshToken.token_hash == hash_refresh_token(body.refresh_token)
    )
    if stored is not None:
        stored.revoked = True
        await stored.save()


_FORGOT_PASSWORD_MESSAGE = (
    "Si un compte existe avec cet e-mail, un lien de réinitialisation vient d'être envoyé."
)


@router.post(
    "/forgot-password",
    response_model=MessageOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Mot de passe oublié : demander un lien",
)
async def forgot_password(body: ForgotPasswordRequest) -> MessageOut:
    """Envoie un lien de réinitialisation valable 30 min.

    La réponse est toujours la même (202), que le compte existe ou non :
    on ne révèle pas quels e-mails sont inscrits.
    """
    user = await User.find_one(User.email == body.email)
    if user is not None and user.is_active:
        # Un seul lien valide à la fois : les demandes précédentes sont annulées
        await PasswordResetToken.find(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used == False,  # noqa: E712
        ).update({"$set": {"used": True}})
        token = generate_refresh_token()
        await PasswordResetToken(
            user_id=PydanticObjectId(user.id),
            token_hash=hash_refresh_token(token),
            expires_at=password_reset_expiry(),
        ).insert()
        send_reset_link(user.email, build_reset_link(token))
    return MessageOut(detail=_FORGOT_PASSWORD_MESSAGE)


@router.post(
    "/reset-password",
    response_model=MessageOut,
    summary="Mot de passe oublié : choisir un nouveau mot de passe",
    responses={400: {"description": "Lien invalide, déjà utilisé ou expiré"}},
)
async def reset_password(body: ResetPasswordRequest) -> MessageOut:
    """Change le mot de passe avec un jeton valide (usage unique) et ferme toutes les sessions."""
    stored = await PasswordResetToken.find_one(
        PasswordResetToken.token_hash == hash_refresh_token(body.token)
    )
    now = datetime.now(timezone.utc)
    user = await User.get(stored.user_id) if stored is not None else None
    if stored is None or stored.used or stored.expires_at < now or user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lien de réinitialisation invalide ou expiré",
        )

    stored.used = True
    await stored.save()
    user.hashed_password = hash_password(body.password)
    await user.save()
    # Les sessions ouvertes avec l'ancien mot de passe ne doivent plus fonctionner
    await RefreshToken.find(
        RefreshToken.user_id == user.id,
        RefreshToken.revoked == False,  # noqa: E712
    ).update({"$set": {"revoked": True}})
    return MessageOut(detail="Mot de passe modifié. Vous pouvez vous connecter.")
