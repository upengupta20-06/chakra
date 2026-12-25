import json

from fastapi import APIRouter, HTTPException

from app.config import settings

router = APIRouter(prefix="/performance", tags=["Model Performance"])


@router.get("")
def get_model_performance():
    """Held-out test results, exactly as written by chakra_ml.evaluate."""
    path = settings.MODEL_DIR / "metrics.json"
    if not path.is_file():
        raise HTTPException(404, "This model has not been evaluated: run python -m chakra_ml.evaluate.")
    out = json.loads(path.read_text())
    # The other models' test results sit beside theirs, each written by its own evaluation
    for key, name in (("detector", "detector.json"), ("path", "path.json"), ("live", "live.json")):
        extra = settings.MODEL_DIR / name
        out[key] = json.loads(extra.read_text()) if extra.is_file() else None
    return out
