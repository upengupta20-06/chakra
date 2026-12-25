"""Cyclone / no cyclone for any satellite picture."""
from __future__ import annotations

import io
import json
from typing import Any, Dict, Optional

import numpy as np
from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import settings
from chakra_ml.detect import Detector, normalise, resize

MAX_BYTES = 15 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 60_000_000


class DetectionService:
    def __init__(self) -> None:
        self.det: Optional[Detector] = None
        self.metrics: Dict[str, Any] = {}
        path = settings.MODEL_DIR / "detector.onnx"
        if path.is_file():
            info = json.loads((settings.MODEL_DIR / "detector.json").read_text())
            self.det, self.metrics = Detector(path, info["calibration"]), info["metrics"]

    def require(self) -> Detector:
        if self.det is None:
            raise HTTPException(503, "The cyclone detector is not installed (models/detector.onnx).")
        return self.det

    def analyse_upload(self, data: bytes) -> Dict[str, Any]:
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "Images up to 15 MB are accepted.")
        try:
            img = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
            img.thumbnail((1600, 1600))
            rgb = np.asarray(img.convert("RGB"), np.float32)
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError, ValueError):
            raise HTTPException(415, "That file could not be read as an image. Use PNG, JPEG, WebP, GIF or TIFF.") from None
        if min(rgb.shape[:2]) < 48:
            raise HTTPException(422, "The image is too small. Use at least 48 pixels on each side.")
        grey = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
        if np.ptp(np.percentile(grey, [2, 98])) < 8:
            raise HTTPException(422, "The image is almost a single colour, so there is nothing to analyse.")
        spread = rgb.max(-1) - rgb.min(-1)
        colourful = float(np.mean(spread > 40))
        res = self.analyse(grey)
        res["notes"] = []
        if colourful > 0.25:
            res["notes"].append("Colour image: only brightness is used, so colour-enhanced or true-colour pictures are less "
                                "reliable than greyscale infrared.")
        if max(grey.shape) / min(grey.shape) > 2.5:
            res["notes"].append("Very wide or tall image: cyclones that fill only a small part of it may be missed.")
        return res

    def analyse(self, grey: np.ndarray) -> Dict[str, Any]:
        """grey: cold cloud bright. Positions are returned as fractions of the image."""
        det = self.require()
        h, w = grey.shape
        found = []
        for d in det.find(grey):
            p = float(det.confidence(d["score"]))
            if p >= 0.5 or not found:
                found.append({**d, "confidence": p})
        best = found[0]["confidence"] if found else float(det.confidence(0.0))
        boxes = [{
            "x": round(d["x"] / w, 4), "y": round(d["y"] / h, 4),
            "half_w": round(d["half"] / w, 4), "half_h": round(d["half"] / h, 4),
            "confidence": round(d["confidence"], 3), "pattern": pattern(grey, d["x"], d["y"], d["half"]),
        } for d in found if d["confidence"] >= 0.5]
        return {
            "cyclone": bool(boxes), "confidence": round(best if boxes else 1 - best, 3), "cyclone_probability": round(best, 3),
            "detections": boxes, "width": w, "height": h, "heat": self.heat(grey),
        }

    def heat(self, grey: np.ndarray) -> list:
        """Coarse map of where the network responds, for the overlay."""
        h, w = grey.shape
        k = 160 / min(h, w)
        nh, nw = (max(32, round(s * k / 32) * 32) for s in (h, w))
        return np.round(self.det.raw(resize(normalise(grey), nh, nw)[None])["heat"][0], 3).tolist()


_R = np.linspace(0.04, 0.6, 15)  # ring radii, as a share of the box half-width
_T = np.arange(24) * np.pi / 12
_DY, _DX = np.outer(_R, np.sin(_T)), np.outer(_R, np.cos(_T))


def pattern(grey: np.ndarray, x: float, y: float, half: float) -> Dict[str, Any]:
    """What the cloud inside a detection looks like, measured from pixels in rings around the storm's own centre."""
    n = 96
    side = max(8, int(round(2 * half)))
    g = np.pad(normalise(grey) * 0.27 + 0.45, side, mode="edge")
    r0, c0 = (max(0, int(round(v - half)) + side) for v in (y, x))
    z = resize(g[r0 : r0 + side, c0 : c0 + side], n, n)

    def polar(cy: float, cx: float) -> np.ndarray:
        """(rings, directions) brightness about a centre given in box units."""
        i = np.clip(((_DY + cy + 1) / 2 * n).astype(int), 0, n - 1)
        j = np.clip(((_DX + cx + 1) / 2 * n).astype(int), 0, n - 1)
        return z[i, j]

    # The box is only centred to within a cell, so look for the real centre near its middle.
    # An eye settles it: a dark spot enclosed by bright cloud on every side.
    def enclosure(c: tuple) -> tuple:
        p = polar(*c)
        sides = p.reshape(len(_R), 8, 3).mean(axis=2).min(axis=1)  # the weakest direction of each ring
        k = 2 + int(sides[2:9].argmax())
        return float(sides[k] - p[0].mean()), float(sides[k])

    shifts = np.linspace(-0.35, 0.35, 29)
    spots = {(a, b): enclosure((a, b)) for a in shifts for b in shifts if np.hypot(a, b) <= 0.35}
    centre = max(spots, key=lambda c: spots[c][0])
    contrast, wall = spots[centre]
    # On storms of known strength, 0.25 shows an eye in half of major storms and one in twenty tropical storms
    eye = contrast > 0.25 and wall > 0.6
    if not eye:  # otherwise the centre is where the rings are most even
        centre = min(spots, key=lambda c: polar(*c)[:9].std(axis=1).mean() + 0.05 * np.hypot(*c))
    p = polar(*centre)
    ring = p.mean(axis=1)
    return {
        "eye": bool(eye), "eye_contrast": round(max(0.0, contrast), 2),
        "symmetry_pct": round(100 * float(np.clip(1 - p[:10].std(axis=1).mean() / 0.25, 0, 1))),
        "cloud_cover_pct": round(100 * float(np.mean(z > 0.6))),
        "core_brightness_pct": round(100 * float(np.clip(ring[2:7].mean(), 0, 1))),
        "size_of_image_pct": round(100 * float(min(1.0, (2 * half) ** 2 / grey.size))),
    }


detection_service = DetectionService()
