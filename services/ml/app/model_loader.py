import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Optional
import joblib

logger = logging.getLogger("jaldrishti.model_loader")

MODELS_DIR = Path(__file__).resolve().parents[1] / "models"
DEFAULT_MODEL_PATH = MODELS_DIR / "nh3_rf_v1.joblib"
DEFAULT_SHA_PATH = MODELS_DIR / "nh3_rf_v1.sha256"
DEFAULT_METRICS_PATH = MODELS_DIR / "metrics.json"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


class LoadedModelBundle:
    def __init__(self, model: Optional[Any], model_version: str, metrics: dict[str, Any]):
        self.model = model
        self.model_loaded = model is not None
        self.model_version = model_version
        self.metrics = metrics


def load_rf_bundle(
    model_path: Path = DEFAULT_MODEL_PATH,
    sha_path: Path = DEFAULT_SHA_PATH,
    metrics_path: Path = DEFAULT_METRICS_PATH,
) -> LoadedModelBundle:
    metrics: dict[str, Any] = {}
    if metrics_path.exists():
        try:
            metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.warning("Failed to read metrics.json: %s", exc)

    if not model_path.exists() or not sha_path.exists():
        logger.info("RF model or checksum missing; using physics-v1 fallback.")
        return LoadedModelBundle(None, "physics-v1", metrics)

    try:
        expected_sha = sha_path.read_text(encoding="utf-8").strip().split()[0]
        actual_sha = sha256_file(model_path)
        if actual_sha != expected_sha:
            logger.error("Model checksum mismatch (expected %s, got %s); falling back to physics-v1.", expected_sha, actual_sha)
            return LoadedModelBundle(None, "physics-v1", metrics)

        model = joblib.load(model_path)
        return LoadedModelBundle(model, "rf-v1", metrics)
    except Exception as exc:
        logger.error("Failed to load RF model (%s); falling back to physics-v1.", exc)
        return LoadedModelBundle(None, "physics-v1", metrics)
