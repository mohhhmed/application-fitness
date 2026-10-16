import os


class Settings:
    """Configuration lue depuis les variables d'environnement (voir .env.example)."""

    def __init__(self) -> None:
        self.cors_origins: list[str] = [
            origin.strip()
            for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
            if origin.strip()
        ]


settings = Settings()
