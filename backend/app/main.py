import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.api import health, metrics
from app.api.exercise_logs import activities_router, router as exercise_logs_router
from app.config import settings
from app.database import init_db
from app.seed import seed_if_empty

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Au démarrage : connexion à MongoDB, puis données de départ si la base est vide
    await init_db()
    await seed_if_empty()
    yield


app = FastAPI(title="Application Fitness API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ValidationError)
async def model_validation_error(request: Request, exc: ValidationError) -> JSONResponse:
    """Un modèle refuse une valeur dans un service (ex. RG2, RG3) : 422, même format que FastAPI."""
    return JSONResponse(status_code=422, content={"detail": exc.errors(include_url=False, include_context=False, include_input=False)})


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    """Toute erreur imprévue renvoie le même format que les autres erreurs : {"detail": "..."}."""
    logger.exception("Erreur non gérée sur %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Erreur interne"})


# Ajouter ici chaque nouveau fichier de routes de app/api/
app.include_router(health.router)
app.include_router(metrics.router)
app.include_router(exercise_logs_router)   # POST/PUT/DELETE /exercise-logs
app.include_router(activities_router)      # GET /activities/{id}/exercise-logs
