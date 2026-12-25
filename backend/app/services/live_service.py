"""Live monitoring: the newest global scan, run on request and kept on disk."""
from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

import numpy as np
import pandas as pd
from fastapi import HTTPException
from PIL import Image

from app.config import ROOT, settings
from app.services.detection_service import detection_service
from app.services.history_service import BASINS, basin_of, history_service, region_alerts
from app.services.model_service import model_service
from app.services.path_service import path_service
from app.utils.image_processing import tint
from app.utils.meteorological import classify_intensity
from chakra_ml import live

FIRST = datetime(2021, 7, 14)  # the public mosaic archive starts a day and a half earlier
BUNDLED = ROOT / "data" / "live"
CACHE = ROOT / "data" / "live_cache"


class LiveService:
    """States: idle, running, error. The last good scan stays available throughout."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.state = {"status": "idle", "step": "", "progress": 0.0, "error": None}
        self.cal: Dict[str, Any] = {}
        p = settings.MODEL_DIR / "live.json"
        if p.is_file():
            self.cal = json.loads(p.read_text())

    @property
    def available(self) -> bool:
        return bool(self.cal) and detection_service.det is not None and model_service.kind == "chakra-onnx"

    def folder(self) -> Path | None:
        return next((d for d in (CACHE, BUNDLED) if (d / "scan.json").is_file()), None)

    def current(self) -> Dict[str, Any]:
        d = self.folder()
        scan = json.loads((d / "scan.json").read_text()) if d else None
        if scan:
            age = datetime.now(timezone.utc).replace(tzinfo=None) - datetime.fromisoformat(scan["time"])
            scan["age_minutes"] = int(age.total_seconds() // 60)
            # The mosaic appears about 35 minutes after its hour. Past three hours it is a record, not a live view.
            scan["is_live"] = age.total_seconds() < 3 * 3600
            scan["bundled"] = d == BUNDLED
        return {"available": self.available, "state": dict(self.state), "scan": scan}

    def start(self, when: datetime | None = None) -> None:
        if when is not None and not FIRST <= when <= datetime.now(timezone.utc).replace(tzinfo=None):
            raise HTTPException(422, f"Choose a time between {FIRST:%d %B %Y} and now.")
        if not self.available:
            raise HTTPException(503, "Live scanning needs the detector, the intensity model and models/live.json.")
        with self.lock:
            if self.state["status"] == "running":
                return
            self.state = {"status": "running", "step": "Starting", "progress": 0.0, "error": None}
        threading.Thread(target=self._run, args=(when,), daemon=True).start()

    def _run(self, when: datetime | None) -> None:
        def progress(step: str, share: float) -> None:
            self.state = {"status": "running", "step": step, "progress": share, "error": None}

        try:
            self.save(*self.scan(progress, when), CACHE)
            self.state = {"status": "idle", "step": "", "progress": 1.0, "error": None}
        except FileNotFoundError:
            self.state = {"status": "error", "step": "", "progress": 0.0,
                          "error": "NOAA has no complete set of images for that time. Try a few hours earlier or later."}
        except Exception as e:  # noqa: BLE001  (network, format or disk: report it and keep the previous scan)
            print(f"[live] scan failed: {e!r}")
            self.state = {"status": "error", "step": "", "progress": 0.0,
                          "error": "The scan did not finish. Check the internet connection and try again."}

    def scan(self, progress=lambda *_: None, when: datetime | None = None):
        res, mosaic = live.scan(detection_service.require(), model_service.net, self.cal, when, progress)
        t = pd.Timestamp(res["time"])
        for k, s in enumerate(res["storms"], 1):
            info = classify_intensity(s["vmax"])
            s |= {"id": f"L{t:%m%d%H}-{k}", "basin": basin_of(s["lat"], s["lon"]), "intensity_class": info["name"],
                  "intensity_short": info["short_name"], "intensity_color": info["color"]}
            s["region"] = BASINS[s["basin"]]
            fixes = [s, *s["past"][:3]]
            pad = [np.nan] * (4 - len(fixes))
            s["path"] = path_service.project(pad + [f["lat"] for f in fixes[::-1]], pad + [f["lon"] for f in fixes[::-1]],
                                             s["vmax"], s["basin"], t) if s["confidence"] >= 0.5 and len(fixes) > 1 else []
            if len(fixes) > 1:
                dx = ((s["lon"] - fixes[1]["lon"] + 180) % 360 - 180) * np.cos(np.radians(s["lat"]))
                dy = s["lat"] - fixes[1]["lat"]
                bearing = float(np.degrees(np.arctan2(dx, dy)) % 360)
                s["movement"] = {"speed_kmh": round(float(np.hypot(dx, dy)) * 111.2 / 6), "bearing_degrees": round(bearing),
                                 "cardinal_direction": "N NE E SE S SW W NW".split()[int((bearing + 22.5) // 45) % 8]}
            else:
                s["movement"] = None
        def label(s: Dict[str, Any]) -> str:
            ns, ew = "S" if s["lat"] < 0 else "N", "W" if s["lon"] < 0 else "E"
            return f"System near {abs(s['lat']):.0f}°{ns} {abs(s['lon']):.0f}°{ew}"

        seen = [{**s, "label": label(s),
                 "level": None if s["confidence"] >= 0.5 and s["vmax"] >= 34 else "YELLOW"}
                for s in res["storms"] if s["confidence"] >= 0.2]
        # Where a cyclone is certain, weaker signals nearby should not inflate the count
        certain = {s["basin"] for s in seen if s["confidence"] >= 0.5}
        seen = [s for s in seen if s["confidence"] >= 0.5 or s["basin"] not in certain]
        res["truth"] = self.truth(res["storms"], t)
        res["alerts"] = region_alerts(seen, res["time"], "live scan")
        res["source"] = "NOAA GMGSI global infrared mosaic"
        return res, mosaic

    @staticmethod
    def truth(storms: list, t: pd.Timestamp) -> list | None:
        """Cyclones on the best track at the time of a past scan, and whether the scan found them. None if not yet known."""
        if not history_service.storms or t.isoformat() > max(s["end"] for s in history_service.storms):
            return None
        out = []
        for a in history_service.active(t):
            if a["vmax"] < 34:
                continue
            near = [s for s in storms if s["confidence"] >= 0.5 and live.distance_km(s, a) < 300]
            best = min(near, key=lambda s: live.distance_km(s, a), default=None)
            out.append({**a, "found": best is not None, "off_km": best and round(live.distance_km(best, a)),
                        "estimate": best and best["vmax"]})
        return out

    def save(self, res: Dict[str, Any], mosaic: live.Mosaic, folder: Path) -> None:
        folder.mkdir(parents=True, exist_ok=True)
        # Drop to web-Mercator rows for the map: the mosaic is already on a Mercator grid
        res["bounds"] = [[float(mosaic.lat[-1]), -180.0], [float(mosaic.lat[0]), 180.0]]
        h, w = mosaic.counts.shape
        small = Image.fromarray(mosaic.counts).resize((3600, round(h * 3600 / w)), Image.Resampling.BILINEAR)
        Image.fromarray(tint(np.asarray(small))).save(folder / "mosaic.tmp", "JPEG", quality=84)
        (folder / "mosaic.tmp").replace(folder / "mosaic.jpg")
        (folder / "scan.tmp").write_text(json.dumps(res))
        (folder / "scan.tmp").replace(folder / "scan.json")


live_service = LiveService()
