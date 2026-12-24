import json

from fastapi import APIRouter, HTTPException

from app.config import settings

router = APIRouter(prefix="/performance", tags=["Model Performance"])


@router.get("")
def get_model_performance():
    """Held-out test results, exactly as written by chakra_ml.evaluate."""
    path = settings.MODEL_PATH / "metrics.json"
    if not path.is_file():
        raise HTTPException(404, "This model has not been evaluated: run python -m chakra_ml.evaluate.")
    return json.loads(path.read_text())
