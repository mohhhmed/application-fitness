from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Configuration lue depuis les variables d'environnement (voir docker-compose.yml et .env.example).

    Chaque attribut correspond à une variable du même nom en majuscules :
    `mongodb_url` <- MONGODB_URL, `admin_email` <- ADMIN_EMAIL, etc.
    """

    cors_origins: str = "http://localhost:5173"
    mongodb_url: str = "mongodb://localhost:27017"
    mongodb_db: str = "fitness"

    # Compte administrateur créé par le seed
    admin_email: str = "admin@chirontrack.fr"
    admin_password: str = "admin12345"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
