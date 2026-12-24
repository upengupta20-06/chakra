"""+6 to +24 h wind forecasts and rapid-intensification risk."""
from __future__ import annotations

from functools import lru_cache
from typing import Any, Dict

import numpy as np
import pandas as pd
from fastapi import HTTPException

from app.services.archive import archive
from app.services.model_service import model_service
from app.utils.meteorological import classify_intensity
from chakra_ml.serving import LEADS


def _require_forecaster() -> None:
    if not model_service.available:
        raise HTTPException(503, model_service.reason)
    if model_service.forecaster is None:
        raise HTTPException(501, "The legacy Keras checkpoint has no forecast head.")


def forecast(cyclone_id: str, n: int) -> Dict[str, Any]:
    _require_forecaster()
    g = archive.storm(cyclone_id)
    out = model_service.run(model_service.sequence(cyclone_id, n)[None])
    fc = model_service.forecast(out["embedding"], model_service.track_vector(cyclone_id, n)[None])
    v0 = float(g["Vmax"][n])
    leads = []
    for h, (lo, mid, hi) in zip(LEADS, fc["dvmax"][0]):
        v = round(max(0.0, v0 + float(mid)), 1)
        hit = np.flatnonzero(g["time"] == g["time"][n] + pd.Timedelta(hours=h))
        info = classify_intensity(v)
        leads.append({
            "lead_h": h, "valid_time": (g["time"][n] + pd.Timedelta(hours=h)).isoformat(), "vmax": v,
            "low": round(max(0.0, v0 + float(lo)), 1), "high": round(v0 + float(hi), 1), "delta": round(v - v0, 1),
            "intensity_class": info["short_name"], "intensity_color": info["color"],
            # Archived storms already happened: show what came next so the forecast can be judged
            "observed": float(g["Vmax"][hit[0]]) if len(hit) else None,
        })
    p, base = float(fc["ri"][0]), float(model_service.calibration["ri_base_rate"])
    return {
        "cyclone_id": cyclone_id, "initial_time": g["time"][n].isoformat(), "initial_vmax": v0,
        "coverage": model_service.calibration["coverage"], "leads": leads,
        "ri": {"probability": round(p, 3), "base_rate": base, "times_climatology": round(p / base, 1),
               "level": "HIGH" if p >= 4 * base else "ELEVATED" if p >= 2 * base else "LOW"},
    }


@lru_cache(maxsize=64)
def timeline(cyclone_id: str) -> Dict[str, Any]:
    """The model run at every fix of a storm, next to the best track."""
    _require_forecaster()
    g = archive.storm(cyclone_id)
    rows, seqs = [], []
    for n in range(len(g)):
        try:
            seqs.append(model_service.sequence(cyclone_id, n))
            rows.append(n)
        except HTTPException as e:
            if e.status_code != 422:  # 422: no imagery at this fix, leave a gap
                raise
    if not rows:
        raise HTTPException(422, f"No infrared imagery for {cyclone_id}.")
    batch = np.stack(seqs)
    out = model_service.run(batch)
    fc = model_service.forecast(out["embedding"], np.stack([model_service.track_vector(cyclone_id, n) for n in rows]))
    seen = np.isfinite(batch).any(axis=(1, 2, 3))
    names = np.array(["IR1", "WV", "VIS", "PMW"])
    points = []
    for k, n in enumerate(rows):
        q = out["vmax"][k]
        lo, hi = model_service.interval(q, names[seen[k]])
        points.append({
            "time": g["time"][n].isoformat(), "fix_index": n, "observed": float(g["Vmax"][n]),
            "ai": round(max(0.0, float(q[1])), 1), "low": lo, "high": hi, "ri_probability": round(float(fc["ri"][k]), 3),
        })
    err = np.array([p["ai"] - p["observed"] for p in points])
    return {
        "cyclone_id": cyclone_id, "points": points,
        "mae": round(float(np.abs(err).mean()), 1), "bias": round(float(err.mean()), 1),
        "inside_interval_pct": round(100 * float(np.mean([p["low"] <= p["observed"] <= p["high"] for p in points])), 0),
    }
