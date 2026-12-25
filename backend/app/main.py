from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import alerts, cyclones, explain, history, live, performance, predict
from app.config import ROOT, settings
from app.services.archive import archive
from app.services.detection_service import detection_service
from app.services.history_service import history_service
from app.services.live_service import live_service
from app.services.model_service import model_service
from app.services.path_service import path_service
from app.services.similarity_service import similarity_service

VERSION = "3.0.0"
app = FastAPI(
    title="Chakra API",
    description="Tropical cyclone intensity, short-range forecasts and explanations from satellite imagery.",
    version=VERSION,
)
app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])
app.add_middleware(GZipMiddleware, minimum_size=1024)
for module in (live, cyclones, predict, explain, history, performance, alerts):
    app.include_router(module.router, prefix="/api")


@app.get("/api/health", tags=["System"])
def health():
    return {"status": "healthy", "version": VERSION}


@app.get("/api/status", tags=["System"])
def status():
    """What is loaded. Paths are left out: this endpoint is public."""
    m = archive.meta
    return {
        "version": VERSION, "model": model_service.kind, "model_message": model_service.reason or None,
        "frame_step_hours": model_service.step_hours, "storms": len(archive.storms), "fixes": int(len(m)),
        "first_time": m["time"].min().isoformat() if len(m) else None,
        "last_time": m["time"].max().isoformat() if len(m) else None,
        "imagery": archive.images is not None, "analog_library": similarity_service.db is not None,
        "detector": detection_service.det is not None, "path_model": path_service.net is not None,
        "live_scanning": live_service.available, "history_storms": len(history_service.storms),
    }


# In the container the built frontend is served by the same process
_dist = ROOT / "frontend" / "dist"
if _dist.is_dir():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="frontend")
