"""Projected path from recent motion and climatology, with a measured error circle."""
from __future__ import annotations

import json
from typing import Any, Dict, Optional, Sequence

import numpy as np
import pandas as pd
from fastapi import HTTPException

from app.config import settings
from app.services.archive import archive
from chakra_ml.serving import PATH_LEADS, Runtime, displace, path_features


class PathService:
    def __init__(self) -> None:
        self.net: Optional[Runtime] = None
        self.info: Dict[str, Any] = {"leads": []}
        if (settings.MODEL_DIR / "path.onnx").is_file():
            self.net = Runtime(settings.MODEL_DIR / "path.onnx")
            self.info = json.loads((settings.MODEL_DIR / "path.json").read_text())

    def project(self, lat: Sequence[float], lon: Sequence[float], vmax: float, basin: str, when: pd.Timestamp) -> list:
        """lat and lon are four 6-hourly positions, oldest first, NaN where unknown."""
        if self.net is None:
            raise HTTPException(503, "The path model is not installed (models/path.onnx).")
        x = path_features(lat, lon, vmax, basin, int(when.day_of_year))
        steady = x[None, :2] * (np.array(PATH_LEADS) / 6)[:, None]
        km = steady + self.net.run(motion=x[None])["correction"][0] * np.array(self.info["scale_km"])
        la, lo = displace(float(lat[-1]), float(lon[-1]), km[:, 0], km[:, 1])
        return [{"lead_h": h, "valid_time": (when + pd.Timedelta(hours=h)).isoformat(), "latitude": round(float(a), 2),
                 "longitude": round(float(b), 2), "radius_km": m["radius_km"], "typical_error_km": m["error_km"]}
                for h, a, b, m in zip(PATH_LEADS, la, lo, self.info["leads"])]

    def for_storm(self, cyclone_id: str, n: int) -> Dict[str, Any]:
        g = archive.storm(cyclone_id)
        rows = archive.sequence_rows(cyclone_id, n, 6)

        def past(col: str) -> list:
            return [np.nan if r is None else float(g[col][r]) for r in rows]

        when = g["time"][n]
        points = self.project(past("latitude"), past("lon"), float(g["Vmax"][n]), str(g["data_set"][0]), when)
        for p in points:
            hit = np.flatnonzero(g["time"] == pd.Timestamp(p["valid_time"]))
            p["observed"] = None
            if len(hit):
                a, b = float(g["latitude"][hit[0]]), float(g["lon"][hit[0]])
                dx = ((b - p["longitude"] + 180) % 360 - 180) * np.cos(np.radians((a + p["latitude"]) / 2))
                p["observed"] = {"latitude": a, "longitude": b, "error_km": round(float(np.hypot(dx, a - p["latitude"]) * 111.2))}
        return {
            "cyclone_id": cyclone_id, "initial_time": when.isoformat(), "points": points,
            "start": {"latitude": float(g["latitude"][n]), "longitude": float(g["lon"][n])},
            "method": "Climatology and persistence: recent motion, position, season, basin and strength. No steering winds.",
        }


path_service = PathService()
