"""Inference on the exported graphs. NumPy and ONNX Runtime only.

The backend imports this module, and so do calibration and evaluation: the
published metrics therefore describe exactly what the API returns.
"""
from __future__ import annotations

from collections.abc import Iterable
from pathlib import Path

import numpy as np
import onnxruntime as ort

from .encoding import CHANNELS

STEPS = 4  # frames per sequence, six hours apart
LEADS = (6, 12, 18, 24)  # forecast lead times, hours
FORECAST_FEATURES = (
    "vmax", "dv6", "dv12", "dv18", "abs_lat", "speed_east", "speed_poleward",
    "mslp_deficit", "season_sin", "season_cos", "potential_gap",
    "is_atln", "is_epac", "is_wpac", "is_nio", "is_sio", "is_spac",
)


def sensor_key(names: Iterable[str]) -> str:
    have = set(names)
    return "+".join(c for c in CHANNELS if c in have)


def conformal_margin(q: np.ndarray, y: np.ndarray, coverage: float = 0.9) -> float:
    """Conformalised quantile regression (Romano et al., 2019).

    The amount to widen (or, if negative, tighten) the predicted low/high quantiles
    so that they hold the truth at the requested rate on unseen storms.
    """
    score = np.maximum(q[:, 0] - y, y - q[:, 2])
    n = len(score)
    return float(np.quantile(score, min(1.0, np.ceil((n + 1) * coverage) / n), method="higher"))


def track_features(vmax, mslp, lat, lon, basin: str, day_of_year: int) -> np.ndarray:
    """Forecast inputs from up to four 6-hourly fixes, oldest first.

    This is the single definition used for training and serving. NaN marks an
    absent past fix; change terms then fall back to zero (persistence).
    """
    v = np.asarray(vmax, float)
    now = v[-1]
    dv = [np.nan_to_num(now - v[-1 - k]) if len(v) > k else 0.0 for k in (1, 2, 3)]
    east = north = 0.0
    if len(lat) > 1 and np.isfinite(lat[-2]):
        north = (lat[-1] - lat[-2]) * 60 / 6  # knots
        dlon = (lon[-1] - lon[-2] + 180) % 360 - 180
        east = dlon * 60 * np.cos(np.radians(lat[-1])) / 6
    poleward = north if lat[-1] >= 0 else -north
    p = mslp[-1] if np.isfinite(mslp[-1]) else 1010 - 0.7 * max(now - 20, 0)
    # Peak of the local season, so the two hemispheres share one phase
    phase = 2 * np.pi * ((day_of_year + (0 if lat[-1] >= 0 else 182)) % 365) / 365
    # Room left to intensify falls with latitude; a crude stand-in for potential intensity
    gap = max(0.0, 160 - 3.2 * max(abs(lat[-1]) - 15, 0)) - now
    onehot = [float(basin == b) for b in ("ATLN", "EPAC", "WPAC", "NIO", "SIO", "SPAC")]
    out = np.array([now, *dv, abs(lat[-1]), east, poleward, 1010 - p, np.sin(phase), np.cos(phase), gap, *onehot])
    assert len(out) == len(FORECAST_FEATURES)
    return out.astype(np.float32)


PATH_LEADS = (12, 24, 36, 48, 72)  # hours


def path_features(lat, lon, vmax, basin: str, day_of_year: int) -> np.ndarray:
    """Inputs of the path model from up to four 6-hourly fixes, oldest first (NaN if absent).

    Motion is east and poleward in km per 6 h, so both hemispheres share one model.
    """
    sign = 1.0 if lat[-1] >= 0 else -1.0
    steps = []
    for k in range(1, 4):
        a, b = -1 - k, -k
        if len(lat) > k and np.isfinite(lat[a]) and np.isfinite(lat[b]):
            east = ((lon[b] - lon[a] + 180) % 360 - 180) * 111.2 * np.cos(np.radians(lat[b]))
            steps.append((east, sign * (lat[b] - lat[a]) * 111.2, 1.0))
        else:
            steps.append((*steps[-1][:2], 0.0) if steps else (0.0, 0.0, 0.0))  # hold the newest known motion
    phase = 2 * np.pi * ((day_of_year + (0 if sign > 0 else 182)) % 365) / 365
    onehot = [float(basin == b) for b in ("ATLN", "EPAC", "WPAC", "NIO", "SIO", "SPAC")]
    return np.array([v for s in steps for v in s] + [
        abs(lat[-1]), np.sin(np.radians(lon[-1])), np.cos(np.radians(lon[-1])), vmax, np.sin(phase), np.cos(phase), *onehot,
    ], np.float32)


def displace(lat: float, lon: float, east_km: np.ndarray, poleward_km: np.ndarray):
    """Move a point. Returns latitudes and longitudes (not wrapped, so paths stay continuous)."""
    sign = 1.0 if lat >= 0 else -1.0
    new = np.clip(lat + sign * poleward_km / 111.2, -80, 80)
    return new, lon + east_km / (111.2 * np.cos(np.radians((lat + new) / 2)))


class Runtime:
    def __init__(self, path: Path, threads: int = 0):
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = threads
        self.sess = ort.InferenceSession(str(path), opt, providers=["CPUExecutionProvider"])
        self.names = [o.name for o in self.sess.get_outputs()]

    def run(self, **feeds: np.ndarray) -> dict[str, np.ndarray]:
        out = self.sess.run(None, {k: v.astype(np.float32, copy=False) for k, v in feeds.items()})
        return dict(zip(self.names, out))

    def sequence(self, x: np.ndarray, batch: int = 64) -> dict[str, np.ndarray]:
        """(N, 4, 128, 128, 4) physical units -> outputs averaged over four 90-degree turns.

        A storm has no preferred orientation, so averaging turns removes a little noise
        for free. The number of turns is part of the model and never varies by caller.
        """
        parts: dict[str, list[np.ndarray]] = {k: [] for k in self.names}
        for i in range(0, len(x), batch):
            chunk = x[i : i + batch]
            turns = [self.run(sequence=np.rot90(chunk, k, axes=(2, 3)).copy()) for k in range(4)]
            for k in self.names:
                parts[k].append(np.mean([t[k] for t in turns], axis=0))
        return {k: np.concatenate(v) for k, v in parts.items()}

    def run_index(self, frames: np.ndarray, index: np.ndarray, keep: tuple[int, ...] = (0, 1, 2, 3), batch: int = 64):
        """Run over rows of a pooled frame store (training/evaluation convenience)."""
        k = 128 // frames.shape[1]
        off = [c for c in range(4) if c not in keep]
        parts: dict[str, list[np.ndarray]] = {n: [] for n in self.names}
        for i in range(0, len(index), batch):
            rows = index[i : i + batch]
            x = frames[rows].astype(np.float32)
            x[rows < 0] = np.nan
            x[..., off] = np.nan
            # The served graph pools 128 -> 64; repeating pixels makes that pooling exact
            out = self.sequence(x.repeat(k, 2).repeat(k, 3), batch)
            for n in self.names:
                parts[n].append(out[n])
        return {n: np.concatenate(v) for n, v in parts.items()}
