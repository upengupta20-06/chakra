"""Storm structure measured directly from the imagery. No neural network involved."""
from __future__ import annotations

from typing import Any, Dict, Optional

import numpy as np

PIXEL_KM = 7.78
_y, _x = np.mgrid[:128, :128] - 63.5
RADIUS_KM = np.hypot(_x, _y) * PIXEL_KM
_OCTANT = np.digitize(np.arctan2(-_y, _x), np.linspace(-np.pi, np.pi, 9)[1:-1])
_COMPASS = "N NE E SE S SW W NW".split()
RINGS = np.arange(0, 420, 15)


def _ring_means(field: np.ndarray) -> np.ndarray:
    out = np.full(len(RINGS), np.nan)
    for k, r in enumerate(RINGS):
        v = field[(RADIUS_KM >= r) & (RADIUS_KM < r + 15)]
        if np.isfinite(v).mean() > 0.5:
            out[k] = np.nanmean(v)
    return out


def measure(frame: Optional[np.ndarray]) -> Dict[str, Any]:
    if frame is None or not np.isfinite(frame[..., 0]).any():
        return {"available": False}
    ir = frame[..., 0] - 273.15
    ring = _ring_means(ir)
    inner = RINGS < 200
    k = int(np.nanargmin(np.where(inner, ring, np.inf)))
    wall = float(ring[k])
    centre = ir[RADIUS_KM < 40]
    eye_temp = float(np.nanmax(centre))
    # An eye is a warm centre inside a cold ring. 15 °C separates it from texture in the canopy.
    has_eye = k >= 1 and wall < -45 and eye_temp - wall >= 15
    band = (RADIUS_KM >= RINGS[k]) & (RADIUS_KM < RINGS[k] + 30)
    sectors = [np.nanmean(ir[band & (_OCTANT == i)]) for i in range(8)]
    near = RADIUS_KM < 200
    cold = near & (ir < -60)
    offset = None
    if cold.sum() >= 20:
        ox, oy = float(_x[cold].mean() * PIXEL_KM), float(-_y[cold].mean() * PIXEL_KM)
        bearing = np.degrees(np.arctan2(ox, oy)) % 360
        offset = {"km": round(float(np.hypot(ox, oy))), "toward": _COMPASS[int((bearing + 22.5) // 45) % 8]}
    rain = frame[..., 3]
    rr = _ring_means(rain)
    has_rain = bool(np.isfinite(rr[inner]).any())
    return {
        "available": True, "has_eye": bool(has_eye), "eye_temp_c": round(eye_temp, 1) if has_eye else None,
        "coldest_ring_c": round(wall, 1), "coldest_ring_radius_km": int(RINGS[k] + 7),
        "ring_asymmetry_c": round(float(np.nanstd(sectors)), 1),
        "cold_cloud_pct": round(100 * float(np.nanmean(np.where(np.isfinite(ir[near]), ir[near] < -60, np.nan))), 1),
        "cold_cloud_offset": offset,
        "peak_rain_ring_mm_h": round(float(np.nanmax(rr[inner])), 1) if has_rain else None,
        "peak_rain_radius_km": int(RINGS[int(np.nanargmax(np.where(inner, rr, -np.inf)))] + 7) if has_rain else None,
        "profile": [{"radius_km": int(r + 7), "ir_c": None if np.isnan(t) else round(float(t), 1),
                     "rain_mm_h": None if np.isnan(p) else round(float(p), 2)} for r, t, p in zip(RINGS, ring, rr)],
        "methodology": "Azimuthal means of infrared temperature and microwave rain rate about the best-track centre.",
    }
