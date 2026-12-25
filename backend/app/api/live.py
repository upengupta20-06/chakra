from typing import Optional

import pandas as pd
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from app.services.detection_service import MAX_BYTES, detection_service
from app.services.live_service import live_service

router = APIRouter(tags=["Live & Detection"])


@router.get("/live")
def get_live():
    """The last global scan, how old it is, and whether a new one is running."""
    return live_service.current()


@router.post("/live/scan", status_code=202)
def start_scan(at: Optional[str] = Query(None, description="A past hour (UTC) since July 2021. Leave out for the newest.")):
    """Fetch a global mosaic, the newest by default, and look for cyclones. Poll GET /live for progress."""
    when = None
    if at:
        try:
            when = pd.Timestamp(at).floor("h").tz_localize(None).to_pydatetime()
        except (ValueError, TypeError):
            raise HTTPException(422, f"'{at}' is not a valid time.") from None
    live_service.start(when)
    return live_service.current()


@router.get("/live/mosaic.jpg")
def get_mosaic():
    d = live_service.folder()
    if d is None:
        raise HTTPException(404, "No scan yet.")
    return FileResponse(d / "mosaic.jpg", media_type="image/jpeg", headers={"Cache-Control": "no-cache"})


@router.post("/detect")
async def detect(request: Request):
    """Send the image itself as the request body. Answers cyclone or not, where, and how sure."""
    if int(request.headers.get("content-length") or 0) > MAX_BYTES:
        raise HTTPException(413, "Images up to 15 MB are accepted.")
    data = await request.body()
    if not data:
        raise HTTPException(422, "Send an image as the request body.")
    return await run_in_threadpool(detection_service.analyse_upload, data)
