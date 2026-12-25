"""Find cyclones in an infrared image. NumPy, Pillow and ONNX Runtime only.

Works on any greyscale scene where cold cloud is bright: a GridSat frame, a live
geostationary scan or an uploaded picture. The scale does not need to be known.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

STRIDE = 8


def normalise(grey: np.ndarray) -> np.ndarray:
    """Per-image contrast stretch, so absolute temperature is not needed."""
    x = grey.astype(np.float32)
    ok = np.isfinite(x)
    if not ok.any():
        return np.zeros_like(x)
    lo, hi = np.percentile(x[ok], [1, 99])
    x = np.where(ok, x, lo)
    return (np.clip((x - lo) / max(hi - lo, 1e-3), 0, 1) - 0.45) / 0.27


def resize(x: np.ndarray, height: int, width: int) -> np.ndarray:
    return np.asarray(Image.fromarray(x.astype(np.float32), "F").resize((width, height), Image.Resampling.BILINEAR))


def _peaks(heat: np.ndarray, floor: float) -> np.ndarray:
    pad = np.pad(heat, 1, constant_values=-1)
    around = np.max([pad[1 + i : pad.shape[0] - 1 + i, 1 + j : pad.shape[1] - 1 + j]
                     for i in (-1, 0, 1) for j in (-1, 0, 1)], axis=0)
    return np.argwhere((heat >= around) & (heat >= floor))


class Detector:
    def __init__(self, path: Path, calibration: dict | None = None):
        self.sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        self.names = [o.name for o in self.sess.get_outputs()]
        self.cal = calibration or {"slope": 1.0, "intercept": 0.0}

    def raw(self, batch: np.ndarray) -> dict[str, np.ndarray]:
        """(N, H, W) normalised, sides divisible by 32 -> heat (N, H/8, W/8) and box (N, H/8, W/8, 3)."""
        out = dict(zip(self.names, self.sess.run(None, {"scene": batch[..., None].astype(np.float32)})))
        return {"heat": out["heat"][..., 0], "box": out["box"]}

    def confidence(self, score: np.ndarray | float) -> np.ndarray:
        """Peak score -> how often such a peak was a real cyclone on the calibration seasons."""
        s = np.clip(score, 1e-6, 1 - 1e-6)
        return 1 / (1 + np.exp(-(self.cal["slope"] * np.log(s / (1 - s)) + self.cal["intercept"])))

    def find(self, grey: np.ndarray, short_sides: tuple[int, ...] = (128, 192), floor: float = 0.05) -> list[dict]:
        """Candidates sorted by score. x, y and half are in pixels of the input image."""
        h, w = grey.shape
        x = normalise(grey)
        found = []
        for side in short_sides:
            k = side / min(h, w)
            nh, nw = (max(32, round(s * k / 32) * 32) for s in (h, w))
            out = self.raw(resize(x, nh, nw)[None])
            heat, box = out["heat"][0], out["box"][0]
            for r, c in _peaks(heat, floor):
                dy, dx, logh = box[r, c]
                found.append({
                    "score": float(heat[r, c]), "y": float((r + 0.5 + dy) * STRIDE * h / nh),
                    "x": float((c + 0.5 + dx) * STRIDE * w / nw), "half": float(np.exp(logh) * STRIDE * w / nw), "side": side,
                })
        return merge(found, len(short_sides))


def merge(found: list[dict], views: int) -> list[dict]:
    """Average detections of the same storm across scales. A storm seen at only one scale is marked down."""
    out = []
    for d in sorted(found, key=lambda d: -d["score"]):
        for m in out:
            if np.hypot(d["x"] - m["x"], d["y"] - m["y"]) < 0.6 * max(d["half"], m["half"]):
                if d["side"] not in m["sides"]:
                    m["sides"].add(d["side"])
                    m["total"] += d["score"]
                break
        else:
            out.append({**d, "sides": {d["side"]}, "total": d["score"]})
    for m in out:
        m["score"] = m.pop("total") / views
        m.pop("sides"), m.pop("side")
    return sorted(out, key=lambda d: -d["score"])
