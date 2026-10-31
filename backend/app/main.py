from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import init_db
from app.routers import admin, auth, users


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(
    title="Application Fitness API",
    version="0.1.0",
    description=(
        "API de l'application Fitness.\n\n"
        "**Auth** : inscription / connexion / refresh / logout (JWT access + refresh).\n"
        "**Users** : accès à ses propres données (RG1).\n"
        "**Admin** : gestion des comptes (rôle admin requis).\n\n"
        "Les routes protégées attendent `Authorization: Bearer <access_token>`."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(admin.router)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    """Permet de vérifier que l'API répond (utilisé par Docker et par les clients)."""
    return {"status": "ok"}
