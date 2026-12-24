"""Colour-mapping of satellite channels to PNG data URLs."""
import base64
import io

import numpy as np
from PIL import Image

# Fixed physical ranges, so colours mean the same thing in every frame and storm.
# Infrared colours follow the usual enhancement: warm sea dark, cold tops bright.
_STOPS = {
    0: [(300, "#0b1020"), (280, "#27324d"), (253, "#7b8794"), (243, "#1f9bcf"), (228, "#2fbf71"),
        (218, "#f2d13c"), (208, "#ef7d22"), (198, "#d7263d"), (188, "#f7e8f3")],
    1: [(265, "#4a2410"), (250, "#a5673f"), (240, "#c9c3b4"), (230, "#5fa8c4"), (215, "#1c5fa8"), (195, "#eef7ff")],
    2: [(0.0, "#05070c"), (0.35, "#5c6470"), (0.9, "#ffffff")],
    3: [(0.0, "#0a1020"), (0.5, "#12395c"), (2, "#1b8a8f"), (6, "#7bc950"), (12, "#f5c518"), (20, "#e4572e"), (30, "#f7e8f3")],
}
_MISSING = np.array([24, 28, 38], np.float32)


def _rgb(hexcode: str) -> list[int]:
    return [int(hexcode[i : i + 2], 16) for i in (1, 3, 5)]


def colorize(field: np.ndarray, channel: int) -> np.ndarray:
    """2-D physical field -> (H, W, 3) uint8. Gaps are drawn flat slate."""
    stops = sorted(_STOPS[channel])
    x = [s[0] for s in stops]
    lut = np.array([_rgb(s[1]) for s in stops], np.float32)
    gap = ~np.isfinite(field)
    v = np.where(gap, x[0], field)
    rgb = np.stack([np.interp(v, x, lut[:, c]) for c in range(3)], -1)
    rgb[gap] = _MISSING
    return rgb.astype(np.uint8)


def to_png(rgb: np.ndarray) -> str:
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def overlay_signed(base: np.ndarray, effect: np.ndarray, limit: float) -> np.ndarray:
    """Blend a signed effect map over an image: red raises the estimate, blue lowers it."""
    e = np.clip(effect / max(limit, 1e-6), -1, 1)[..., None]
    grey = base.mean(-1, keepdims=True).repeat(3, -1) * 0.8
    tint = np.where(e > 0, np.array([255, 70, 60]), np.array([60, 130, 255]))
    a = np.abs(e) * 0.75
    return (grey * (1 - a) + tint * a).astype(np.uint8)
