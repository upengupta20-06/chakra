from typing import Optional

import pandas as pd
from fastapi import APIRouter, HTTPException, Query

from app.services.history_service import history_service, region_alerts

router = APIRouter(tags=["History"])


@router.get("/history")
def get_history():
    """Every storm since 2005: name, dates, place of formation, peak and areas affected."""
    return {"storms": history_service.summaries()}


@router.get("/history/{storm_id}")
def get_history_storm(storm_id: str):
    return history_service.track(storm_id)


@router.get("/regions")
def get_regions(at: Optional[str] = Query(None, description="ISO time (UTC) between 2005 and 2025")):
    """Alert level of every basin at a past moment, from the best tracks."""
    try:
        when = pd.Timestamp(at)
    except ValueError:
        raise HTTPException(422, f"'{at}' is not a valid time.") from None
    if when is pd.NaT:
        raise HTTPException(422, "Give a time with ?at=")
    if when.tzinfo is not None:
        when = when.tz_convert("UTC").tz_localize(None)
    active = history_service.active(when)
    return {"time": when.isoformat(), "active": active, "alerts": region_alerts(active, when.isoformat(), "best track")}
