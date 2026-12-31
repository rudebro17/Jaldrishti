import time
from functools import lru_cache
from fastapi import APIRouter, Depends
from .auth import ApiError, verify_id_token_claims, verify_tick_secret
from .chat import handle_chat
from .config import get_settings
from .firebase_repo import FirebaseRepo
from .inference import run_ml_inference
from .model_loader import LoadedModelBundle, load_rf_bundle
from .schemas import (
    ChatRequest,
    ChatResponse,
    HealthResponse,
    MlLatest,
    ModelInfoResponse,
    PredictRequest,
    TickResponse,
)
from .worker import RepoProtocol, run_tick

router = APIRouter(prefix="/api/v1")


@lru_cache
def get_model_bundle() -> LoadedModelBundle:
    return load_rf_bundle()


def get_repo() -> RepoProtocol:
    try:
        return FirebaseRepo()
    except Exception as exc:
        raise ApiError(
            503,
            "FIREBASE_UNAVAILABLE",
            "Firebase backend is currently unavailable.",
            {"reason": str(exc)},
        )


@router.get("/health", response_model=HealthResponse)
def health(bundle: LoadedModelBundle = Depends(get_model_bundle)) -> HealthResponse:
    settings = get_settings()
    return HealthResponse(
        status="ok",
        version=settings.service_version,
        model_loaded=bundle.model_loaded,
    )


@router.get("/model-info", response_model=ModelInfoResponse)
def model_info(bundle: LoadedModelBundle = Depends(get_model_bundle)) -> ModelInfoResponse:
    if not bundle.model_loaded:
        return ModelInfoResponse(
            model_loaded=False,
            model_version="physics-v1",
            status="no model",
            description="Physics-only fallback (RF model unavailable or checksum mismatch).",
            metrics={},
        )
    return ModelInfoResponse(
        model_loaded=True,
        model_version=bundle.model_version,
        status="not validated on a real tank",
        description="Hybrid RandomForestRegressor + Emerson (1975) chemistry trained on SYNTHETIC episodes.",
        metrics=bundle.metrics,
    )


@router.post("/predict", response_model=MlLatest)
def predict(
    payload: PredictRequest,
    _claims: dict = Depends(verify_id_token_claims),
    bundle: LoadedModelBundle = Depends(get_model_bundle),
) -> MlLatest:
    now_ms = int(time.time() * 1000)
    return run_ml_inference(payload, now_ms, bundle)


@router.post("/chat", response_model=ChatResponse)
def chat(
    payload: ChatRequest,
    _claims: dict = Depends(verify_id_token_claims),
    repo: RepoProtocol = Depends(get_repo),
) -> ChatResponse:
    now_ms = int(time.time() * 1000)
    return handle_chat(payload, repo, now_ms)


@router.post("/internal/tick", response_model=TickResponse)
def internal_tick(
    _secret: None = Depends(verify_tick_secret),
    repo: RepoProtocol = Depends(get_repo),
    bundle: LoadedModelBundle = Depends(get_model_bundle),
) -> TickResponse:
    now_ms = int(time.time() * 1000)
    try:
        nodes = run_tick(repo, now_ms, model_version=bundle.model_version, bundle=bundle)
    except ApiError:
        raise
    except Exception as exc:
        raise ApiError(
            503,
            "FIREBASE_OPERATION_FAILED",
            "Failed to execute tick against Firebase.",
            {"reason": str(exc)},
        )
    return TickResponse(status="ok", tick_ms=now_ms, nodes=nodes)
