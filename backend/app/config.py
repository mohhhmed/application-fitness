"""Configuration de l'application."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    cors_origins: str = "http://localhost:5173"

    # MongoDB
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "fitness"

    # Administrateur créé par le seed
    admin_email: str = "admin@chirontrack.fr"
    admin_password: str = "admin12345"

    # JWT
    jwt_secret: str = "change-me-in-.env"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 30

    # Mot de passe oublié (B4) : durée de validité du lien et adresse ouverte par le téléphone.
    # Le jeton est ajouté en paramètre : <password_reset_url>?token=...
    password_reset_expire_minutes: int = 30
    password_reset_url: str = "appfitness://reset-password"

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]


settings = Settings()
