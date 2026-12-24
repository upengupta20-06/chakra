"""Intensity and forecast inference on the exported ONNX graphs."""
from __future__ import annotations

import json
from typing import Any, Dict, List, Optional, Sequence

import numpy as np
from fastapi import HTTPException

from app.config import settings
from app.services.archive import archive
from app.utils.meteorological import classify_intensity
from chakra_ml.encoding import CHANNELS
from chakra_ml.serving import LEADS, Runtime, sensor_key, track_features


class ModelService:
    """Wraps either the Chakra ONNX bundle or a legacy single-output Keras checkpoint."""

    def __init__(self) -> None:
        self.kind: Optional[str] = None
        self.reason = ""
        self.step_hours = 6
        self.calibration: Dict[str, Any] = {}
        self.net = self.forecaster = None
        path = settings.MODEL_PATH
        try:
            if path.suffix in (".keras", ".h5") and path.is_file():
                from app.services.legacy_keras import LegacyKerasModel

                self.net, self.kind, self.step_hours = LegacyKerasModel(path, settings.TRAIN_Y_PATH), "legacy-keras", 3
            elif (path / "intensity.onnx").is_file():
                self.calibration = json.loads((path / "calibration.json").read_text())
                self.net, self.kind = Runtime(path / "intensity.onnx"), "chakra-onnx"
                self.forecaster = Runtime(path / "forecast.onnx")
            else:
                self.reason = f"No model found at {path}."
        except (OSError, ValueError, RuntimeError, ImportError) as e:
            self.kind, self.reason = None, f"Model at {path} could not be loaded: {e}"
        print(f"[model] {self.kind or self.reason}")

    @property
    def available(self) -> bool:
        return self.kind is not None

    def sequence(self, cyclone_id: str, n: int) -> np.ndarray:
        """Model input for one fix, mirrored for southern storms exactly as in training."""
        if not self.available:
            raise HTTPException(503, self.reason)
        if self.kind == "chakra-onnx" and archive.images is not None and not archive.units_known:
            raise HTTPException(503, "This archive does not say what units its images are in. The model needs kelvin, "
                                     "reflectance and mm/h: set ARCHIVE_UNITS=physical if that is what it holds.")
        x = archive.sequence(cyclone_id, n, self.step_hours)
        if x is None:
            raise HTTPException(422, f"No infrared imagery for {cyclone_id} at this time.")
        south = archive.storm(cyclone_id)["latitude"][n] < 0
        return x[:, ::-1].copy() if south and self.kind == "chakra-onnx" else x

    def run(self, batch: np.ndarray) -> Dict[str, np.ndarray]:
        return self.net.sequence(batch)

    def interval(self, q: np.ndarray, sensors: Sequence[str]) -> List[float]:
        m = self.calibration["intensity_margin_kt"][sensor_key(sensors)]
        return [round(max(0.0, float(q[0]) - m), 1), round(float(q[2]) + m, 1)]

    def intensity(self, cyclone_id: str, n: int, active: Optional[List[str]] = None) -> Dict[str, Any]:
        seq = self.sequence(cyclone_id, n)
        requested = [c for c in CHANNELS if active is None or c in active]
        if not requested:
            raise HTTPException(422, "At least one sensor must stay on.")
        seq[..., [i for i, c in enumerate(CHANNELS) if c not in requested]] = np.nan
        # What the model really saw: visible is absent at night whatever was requested
        seen = [c for i, c in enumerate(CHANNELS) if np.isfinite(seq[..., i]).any()]
        if not seen:
            raise HTTPException(422, "None of the selected sensors observed the storm in this window.")
        out = self.run(seq[None])
        q = out["vmax"][0]
        vmax = round(max(0.0, float(q[1])), 1)
        info = classify_intensity(vmax)
        res: Dict[str, Any] = {
            "ai_vmax": vmax, "vmax_unit": "kt", "intensity_class": info["name"], "intensity_short": info["short_name"],
            "intensity_color": info["color"], "channels_used": {c: c in seen for c in CHANNELS},
            "active_channels_count": len(seen), "model": self.kind, "model_available": True,
            "estimated_range": None, "coverage": None, "ai_mslp": None, "ai_r34": None,
        }
        if self.calibration:
            res |= {
                "estimated_range": self.interval(q, seen), "coverage": self.calibration["coverage"],
                "ai_mslp": round(float(out["mslp"][0, 0]), 1), "ai_r34": round(max(0.0, float(out["r34"][0, 0])), 1),
            }
        return res

    def track_vector(self, cyclone_id: str, n: int) -> np.ndarray:
        g = archive.storm(cyclone_id)
        rows = archive.sequence_rows(cyclone_id, n, 6)

        def past(col: str) -> list:
            return [np.nan if r is None else float(g[col][r]) for r in rows]

        return track_features(past("Vmax"), past("MSLP"), past("latitude"), past("lon"),
                              str(g["data_set"][0]), int(g["time"][n].day_of_year))

    def forecast(self, embedding: np.ndarray, track: np.ndarray) -> Dict[str, np.ndarray]:
        """Batched. Returns calibrated change quantiles (N, leads, 3) and RI probability (N,)."""
        out = self.forecaster.run(embedding=embedding, track=track)
        q = out["dvmax"].copy()
        m = np.array([self.calibration["forecast_margin_kt"][str(h)] for h in LEADS])
        q[..., 0] -= m
        q[..., 2] += m
        return {"dvmax": q, "ri": out["ri"][:, 0]}


model_service = ModelService()
