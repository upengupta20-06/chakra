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


def cloud_png(kelvin: np.ndarray, lat: float) -> bytes:
    """Infrared crop as an RGBA map layer: clear sky transparent, deep cloud bright, edges feathered.

    Rows are resampled from equal latitude to equal Mercator spacing, which is how a
    web map stretches an image between its corners.
    """
    size, half = 512, 64 * 0.07
    merc = np.arcsinh(np.tan(np.radians(np.array([lat + half, lat - half]))))
    lats = np.degrees(np.arctan(np.sinh(np.linspace(*merc, size))))
    t = np.where(np.isfinite(kelvin), kelvin, 300.0)
    big = np.asarray(Image.fromarray(t.astype(np.float32), "F").resize((size, size), Image.Resampling.BICUBIC))
    rows = np.clip((lat + half - lats) / (2 * half) * size - 0.5, 0, size - 1)
    lo = np.floor(rows).astype(int)
    f = (rows - lo)[:, None]
    t = big[lo] * (1 - f) + big[np.minimum(lo + 1, size - 1)] * f

    stops = [(188, "#fff4e6"), (198, "#e8604a"), (208, "#ee9a50"), (218, "#f3cd86"), (230, "#f4efe6"), (245, "#b7c9d8"),
             (275, "#6d8aa3")]
    x = [s[0] for s in stops]
    lut = np.array([_rgb(s[1]) for s in stops], np.float32)
    rgb = np.stack([np.interp(t, x, lut[:, c]) for c in range(3)], -1)
    alpha = np.clip((285 - t) / 40, 0, 1) ** 0.8
    yy, xx = np.mgrid[-1 : 1 : size * 1j, -1 : 1 : size * 1j]
    alpha *= np.clip((1.0 - np.hypot(xx, yy)) / 0.22, 0, 1)
    out = np.dstack([rgb, 255 * 0.95 * alpha]).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(out, "RGBA").save(buf, format="PNG")
    return buf.getvalue()


def tint(counts: np.ndarray) -> np.ndarray:
    """Global mosaic counts (cold bright) in the portal's colours: navy sea, pale cloud, warm-coloured deep tops."""
    stops = [(0, "#000911"), (90, "#04101c"), (130, "#10253a"), (165, "#4b6982"), (195, "#cbd8e2"), (208, "#fffaf0"),
             (216, "#f8dfa8"), (226, "#eeb25c"), (238, "#e0604a"), (255, "#fff4e6")]
    lut = np.stack([np.interp(np.arange(256), [s[0] for s in stops], [_rgb(s[1])[c] for s in stops]) for c in range(3)], -1)
    return lut.astype(np.uint8)[counts]


def thumbnail(kelvin: np.ndarray, size: int = 168) -> bytes:
    """Square storm portrait for lists, in the portal's navy and gold."""
    t = np.nan_to_num(kelvin, nan=290.0)[24:104, 24:104]
    big = np.asarray(Image.fromarray(t.astype(np.float32), "F").resize((size, size), Image.Resampling.BICUBIC))
    stops = [(188, "#fff6e2"), (200, "#f6d59a"), (212, "#dca055"), (225, "#a8784e"), (243, "#5b6276"), (265, "#1f344c"),
             (295, "#04101c")]
    x = [s[0] for s in stops]
    lut = np.array([_rgb(s[1]) for s in stops], np.float32)
    rgb = np.stack([np.interp(big, x, lut[:, c]) for c in range(3)], -1).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, format="JPEG", quality=85)
    return buf.getvalue()
