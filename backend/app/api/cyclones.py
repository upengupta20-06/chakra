from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Response

from app.services import forecast_service, structure_service
from app.services.archive import archive
from app.services.detection_service import detection_service
from app.services.model_service import model_service
from app.services.noaa_service import noaa_service
from app.utils.image_processing import cloud_png, thumbnail

router = APIRouter(prefix="/cyclones", tags=["Cyclones"])
AT = Query(None, description="ISO time (UTC). The latest fix at or before it is used. Default: peak intensity.")


@router.get("")
def list_cyclones(
    basin: Optional[str] = Query(None, description="ATLN, EPAC, WPAC, NIO, SIO, SPAC or ALL"),
    search: Optional[str] = Query(None, description="Name, ATCF id, basin or season"),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """Storms in the archive, strongest first, each summarised at its peak."""
    return archive.summaries(basin, search, limit, offset)


@router.get("/{cyclone_id}")
def get_cyclone(cyclone_id: str, at: Optional[str] = AT):
    """State of a storm at one time, using only what was known by then, plus its full track."""
    return archive.detail(cyclone_id, at)


@router.get("/{cyclone_id}/satellite")
def get_satellite(cyclone_id: str, at: Optional[str] = AT):
    """The frames the model sees at this time, colour-mapped per sensor."""
    n = archive.row_at(cyclone_id, at)
    frames = archive.satellite(cyclone_id, n, model_service.step_hours)
    return {"cyclone_id": cyclone_id, "frames_count": len(frames), "frames": frames}


@router.get("/{cyclone_id}/timeline")
def get_timeline(cyclone_id: str):
    """Model estimate, 90% interval and RI risk at every fix, next to the best track."""
    return forecast_service.timeline(cyclone_id)


@router.get("/{cyclone_id}/structure")
def get_structure(cyclone_id: str, at: Optional[str] = AT):
    """Eye, cold ring, symmetry and rain measured from the image, plus ADT-HURSAT if installed."""
    n = archive.row_at(cyclone_id, at)
    g = archive.storm(cyclone_id)
    return {"cyclone_id": cyclone_id, "time": g["time"][n].isoformat(),
            "measured": structure_service.measure(archive.frame(int(g["image_index"][n]))),
            "noaa_adt_hursat": noaa_service.lookup(cyclone_id, g["time"][n])}


@router.get("/{cyclone_id}/cloud.png")
def get_cloud(cyclone_id: str, at: Optional[str] = AT):
    """The infrared frame as a see-through map layer. Its box is 4.48 degrees either side of the centre."""
    n = archive.row_at(cyclone_id, at)
    g = archive.storm(cyclone_id)
    frame = archive.frame(int(g["image_index"][n]))
    if frame is None:
        raise HTTPException(404, "No imagery at this time.")
    return Response(cloud_png(frame[..., 0], float(g["latitude"][n])), media_type="image/png",
                    headers={"Cache-Control": "public, max-age=86400"})


@router.get("/{cyclone_id}/detection")
def get_detection(cyclone_id: str, at: Optional[str] = AT):
    """What the detector makes of the archived frame, with no hint that a storm is there."""
    n = archive.row_at(cyclone_id, at)
    g = archive.storm(cyclone_id)
    frame = archive.frame(int(g["image_index"][n]))
    if frame is None:
        raise HTTPException(404, "No imagery at this time.")
    return {"cyclone_id": cyclone_id, "time": g["time"][n].isoformat(), **detection_service.analyse(-frame[..., 0])}


@router.get("/{cyclone_id}/thumb.jpg")
def get_thumbnail(cyclone_id: str):
    """A small portrait of the storm at its peak."""
    n = archive.row_at(cyclone_id, None)
    frame = archive.frame(int(archive.storm(cyclone_id)["image_index"][n]))
    if frame is None:
        raise HTTPException(404, "No imagery for this storm.")
    return Response(thumbnail(frame[..., 0]), media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})
