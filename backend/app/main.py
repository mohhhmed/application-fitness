import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.api import (
    activity_frequencies,
    health,
    metrics,
    objectives,
    sport_activity,
    stats,
)
from app.api.exercise_logs import activities_router, router as exercise_logs_router
from app.config import settings
from app.database import init_db
from app.seed import seed_if_empty
from app.routers import admin, auth, users

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialise MongoDB et les données de départ."""
    await init_db()
    await seed_if_empty()
    yield


app = FastAPI(
    title="Application Fitness API",
    version="0.1.0",
    description=(
        "API de l'application Fitness.\n\n"
        "**Auth** : inscription / connexion / refresh / logout (JWT).\n"
        "**Users** : gestion des profils utilisateurs.\n"
        "**Admin** : gestion des comptes administrateurs.\n\n"
        "Les routes protégées attendent "
        "`Authorization: Bearer <access_token>`."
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


@app.exception_handler(ValidationError)
async def model_validation_error(
    request: Request,
    exc: ValidationError,
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "detail": exc.errors(
                include_url=False,
                include_context=False,
                include_input=False,
            )
        },
    )


@app.exception_handler(Exception)
async def unexpected_error(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    logger.exception(
        "Erreur non gérée sur %s %s",
        request.method,
        request.url.path,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Erreur interne"},
    )


# Routes système et activités
app.include_router(health.router)
app.include_router(sport_activity.router)
app.include_router(activity_frequencies.router)
app.include_router(metrics.router)
app.include_router(objectives.router)  # GET /objectives/active (bandeau RG5)
app.include_router(stats.router)  # GET /stats/metric (graphique et statistiques)
app.include_router(exercise_logs_router)   # POST/PUT/DELETE /exercise-logs
app.include_router(activities_router)      # GET /activities/{id}/exercise-logs

# Routes d'authentification et de gestion des utilisateurs
app.include_router(auth.router)
app.include_router(users.router)
app.include_router(admin.stats_router)
app.include_router(admin.router)
