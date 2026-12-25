from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

from app.services.detection_service import MAX_BYTES, detection_service
from app.services.live_service import live_service

router = APIRouter(tags=["Live & Detection"])


@router.get("/live")
def get_live():
    """The last global scan, how old it is, and whether a new one is running."""
    return live_service.current()


@router.post("/live/scan", status_code=202)
def start_scan():
    """Fetch the newest global mosaic and look for cyclones. Poll GET /live for progress."""
    live_service.start()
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
    from starlette.concurrency import run_in_threadpool

    return await run_in_threadpool(detection_service.analyse_upload, data)
