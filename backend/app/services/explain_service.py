"""Why the model said what it said, measured by perturbing its input.

Sensor contributions are exact Shapley values over the 16 on/off combinations.
The spatial map is occlusion sensitivity. Both are in knots and both come from
re-running the network, not from a formula about what storms look like.
"""
from __future__ import annotations

from itertools import combinations
from math import factorial
from typing import Any, Dict

import numpy as np

from app.services.model_service import model_service
from app.utils.image_processing import colorize, overlay_signed, to_png
from chakra_ml.encoding import CHANNELS

GRID = 8  # occlusion cells per side


def shapley(value: Dict[frozenset, float], n: int = 4) -> np.ndarray:
    """Exact Shapley values from the value of every coalition of n players."""
    phi = np.zeros(n)
    for i in range(n):
        others = [j for j in range(n) if j != i]
        for size in range(n):
            w = factorial(size) * factorial(n - size - 1) / factorial(n)
            for s in combinations(others, size):
                phi[i] += w * (value[frozenset(s) | {i}] - value[frozenset(s)])
    return phi


def explain(cyclone_id: str, n: int, base_channel: int) -> Dict[str, Any]:
    seq = model_service.sequence(cyclone_id, n)
    coalitions = [frozenset(c) for k in range(5) for c in combinations(range(4), k)]
    runs = []
    for c in coalitions:
        x = seq.copy()
        x[..., [i for i in range(4) if i not in c]] = np.nan
        runs.append(x)
    cell = 128 // GRID
    for r in range(GRID):
        for col in range(GRID):
            x = seq.copy()
            x[:, r * cell : (r + 1) * cell, col * cell : (col + 1) * cell] = np.nan
            runs.append(x)
    v = model_service.run(np.stack(runs))["vmax"][:, 1].astype(float)
    value = dict(zip(coalitions, v[:16]))
    full, empty = value[frozenset(range(4))], value[frozenset()]
    phi = shapley(value)

    # Positive: seeing this cell pushed the estimate up. Bilinear upsampling for display only.
    effect = full - v[16:].reshape(GRID, GRID)
    centres = (np.arange(128) + 0.5) / cell - 0.5
    rows = np.stack([np.interp(centres, np.arange(GRID), effect[:, c]) for c in range(GRID)], 1)
    smooth = np.stack([np.interp(centres, np.arange(GRID), rows[r]) for r in range(128)])

    now = seq[-1]
    if not np.isfinite(now[..., base_channel]).any():
        base_channel = 0
    r, c = np.unravel_index(np.abs(effect).argmax(), effect.shape)
    km = float(np.hypot(r - GRID / 2 + 0.5, c - GRID / 2 + 0.5) * cell * 7.78)
    total = np.abs(phi).sum() or 1.0
    present = np.isfinite(seq).any(axis=(0, 1, 2))
    return {
        "cyclone_id": cyclone_id, "ai_vmax": round(full, 1), "baseline_vmax": round(empty, 1),
        "sensors": [
            {"code": code, "effect_kt": round(float(phi[i]), 1), "share_pct": round(100 * abs(float(phi[i])) / total, 1),
             "observed": bool(present[i])} for i, code in enumerate(CHANNELS)],
        "highest_contributor": CHANNELS[int(np.abs(phi).argmax())],
        "occlusion_grid_kt": np.round(effect, 2).tolist(), "peak_effect_kt": round(float(effect[r, c]), 1),
        "peak_distance_km": round(km), "base_channel": CHANNELS[base_channel],
        "overlay_image_url": to_png(overlay_signed(colorize(now[..., base_channel], base_channel), smooth, np.abs(effect).max())),
        "methodology": "Sensor effects are exact Shapley values over all 16 sensor on/off combinations. "
                       "The map hides one 125 km cell at a time in all four frames and records the change in estimated wind.",
        "disclaimer": "Shows what this network responds to. It is not evidence of a physical cause.",
    }
