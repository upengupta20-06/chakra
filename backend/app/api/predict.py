from typing import List, Literal, Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.services import forecast_service
from app.services.archive import archive
from app.services.model_service import model_service
from app.services.path_service import path_service

router = APIRouter(prefix="/predict", tags=["Prediction"])


class StormTime(BaseModel):
    cyclone_id: str
    at: Optional[str] = Field(None, description="ISO time (UTC). Default: peak intensity.")


class IntensityRequest(StormTime):
    active_channels: Optional[List[Literal["IR1", "WV", "VIS", "PMW"]]] = Field(
        None, description="Sensors to keep. Omit for all; drop some to simulate an outage.")


@router.post("/intensity")
def predict_intensity(req: IntensityRequest):
    """Current wind from imagery alone, with a 90% interval calibrated for the sensors in use."""
    n = archive.row_at(req.cyclone_id, req.at)
    res = model_service.intensity(req.cyclone_id, n, req.active_channels)
    ref = float(archive.storm(req.cyclone_id)["Vmax"][n])
    return {**res, "cyclone_id": req.cyclone_id, "reference_vmax": ref, "error_delta": round(res["ai_vmax"] - ref, 1)}


@router.post("/forecast")
def predict_forecast(req: StormTime):
    """Wind at +6 to +24 h with intervals, and the probability of rapid intensification."""
    return forecast_service.forecast(req.cyclone_id, archive.row_at(req.cyclone_id, req.at))


@router.post("/path")
def predict_path(req: StormTime):
    """Projected positions to +72 h, each with the circle that held two thirds of past storms."""
    return path_service.for_storm(req.cyclone_id, archive.row_at(req.cyclone_id, req.at))
