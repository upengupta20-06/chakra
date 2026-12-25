"""Scan the latest global satellite mosaic for cyclones and estimate their wind.

Source: NOAA GMGSI longwave, an hourly 8 km infrared composite of GOES, Meteosat
and Himawari that covers every longitude and is public about 35 minutes after the
hour. NumPy, h5py, Pillow and ONNX Runtime only: the backend runs this as it is.
"""
from __future__ import annotations

import io
import re
import urllib.request
from collections.abc import Callable
from datetime import datetime, timedelta, timezone

import h5py
import numpy as np

from .detect import Detector, _peaks, normalise, resize
from .satellite import _download
from .serving import Runtime

BUCKET = "https://noaa-gmgsi-pds.s3.amazonaws.com/"
TOP = 50.0  # degrees of latitude scanned either side of the equator
SCAN_DEG = (0.28, 0.20)  # degrees per detector pixel
MATCH_KM = 450  # furthest a storm is allowed to move in six hours


def find_file(when: datetime) -> str | None:
    prefix = f"GMGSI_LW/{when:%Y/%m/%d/%H}/"
    with urllib.request.urlopen(f"{BUCKET}?list-type=2&prefix={prefix}", timeout=30) as r:
        keys = re.findall(r"<Key>([^<]+\.nc[^<]*|[^<]+GLOBCOMP[^<]+)</Key>", r.read().decode())
    return keys[-1] if keys else None


def latest(now: datetime | None = None, back_hours: int = 8) -> datetime:
    """Newest hour that has a mosaic."""
    t = (now or datetime.now(timezone.utc)).replace(minute=0, second=0, microsecond=0, tzinfo=None)
    for h in range(back_hours):
        if find_file(t - timedelta(hours=h)):
            return t - timedelta(hours=h)
    raise RuntimeError(f"no global mosaic in the last {back_hours} hours")


class Mosaic:
    """One hour. counts is (rows, cols) uint8, north first, longitude rising from 180W, cold bright."""

    def __init__(self, when: datetime):
        key = find_file(when)
        if key is None:
            raise FileNotFoundError(f"no mosaic for {when:%Y-%m-%d %H} UTC")
        with h5py.File(io.BytesIO(_download(BUCKET + key))) as f:
            data = f["data"][0]
            lat, lon = f["lat"][:, 0], f["lon"][0]
        order = np.argsort(lon)
        rows = np.abs(lat) <= TOP + 5
        self.when, self.lat, self.lon = when, lat[rows], lon[order]
        self.counts = np.clip(np.nan_to_num(data[rows][:, order], nan=0), 0, 255).astype(np.uint8)

    @staticmethod
    def kelvin(counts: np.ndarray) -> np.ndarray:
        """Standard VISR infrared count to brightness temperature."""
        c = counts.astype(np.float32)
        return np.where(c <= 176, 330 - c / 2, 418 - c)

    def sample(self, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
        """Nearest counts on the grid of the given latitudes and longitudes."""
        r = np.clip(np.searchsorted(-self.lat, -lat), 0, len(self.lat) - 1)
        c = np.searchsorted(self.lon, (lon + 180) % 360 - 180) % len(self.lon)
        return self.counts[np.ix_(r, c)]

    def crop(self, lat: float, lon: float) -> np.ndarray:
        """128 x 128 at 0.07 degrees in kelvin, north up: what the intensity network expects."""
        o = (np.arange(128) - 64) * 0.07
        return self.kelvin(self.sample(lat - o, lon + o)).astype(np.float32)


def sweep(det: Detector, m: Mosaic, floor: float = 0.05) -> list[dict]:
    """Every candidate on the globe, with raw score. The map is padded so the date line is not an edge."""
    views = []
    for deg in SCAN_DEG:
        rows = int(2 * TOP / deg) // 32 * 32
        cols = int(np.ceil(400 / deg / 32)) * 32
        half = rows * deg / 2
        fine = 2  # average 2 x 2 samples per pixel
        lat = half - (np.arange(rows * fine) + 0.5) * deg / fine
        lon = -200 + (np.arange(cols * fine) + 0.5) * deg / fine
        x = resize(m.sample(lat, lon).astype(np.float32), rows, cols)
        # Contrast is set by the tropics, not by frozen high latitudes
        t = x[np.abs(half - (np.arange(rows) + 0.5) * deg) < 35]
        x = normalise(np.clip(x, *np.percentile(t, [1, 99.5])))
        out = det.raw(x[None])
        heat, box = out["heat"][0], out["box"][0]
        found = []
        for r, c in _peaks(heat, floor):
            dy, dx, logh = box[r, c]
            lo = -200 + (c + 0.5 + dx) * 8 * deg
            if -180 <= lo < 180:
                found.append({"lat": float(half - (r + 0.5 + dy) * 8 * deg), "lon": float(lo),
                              "score": float(heat[r, c]), "half_deg": float(np.exp(logh) * 8 * deg)})
        views.append(found)
    out = []
    for a in views[0]:
        b = min(views[1], key=lambda d: distance_km(a, d), default=None)
        if b and distance_km(a, b) < 300:
            w = np.array([a["score"], b["score"]])
            mean = {k: float(np.average([a[k], b[k]], weights=w)) for k in ("lat", "lon", "half_deg")}
            out.append({**mean, "score": float(w.mean())})
    return sorted(out, key=lambda d: -d["score"])


def distance_km(a: dict, b: dict) -> float:
    dx = ((a["lon"] - b["lon"] + 180) % 360 - 180) * np.cos(np.radians((a["lat"] + b["lat"]) / 2))
    return float(np.hypot(dx, a["lat"] - b["lat"]) * 111.2)


def history_of(now: dict, earlier: list[list[dict]]) -> list[dict | None]:
    """Follow a storm back through earlier sweeps (newest first). Stops at the first gap."""
    out: list[dict | None] = []
    at, motion = now, (0.0, 0.0)
    for found in earlier:
        guess = {"lat": at["lat"] - motion[0], "lon": at["lon"] - motion[1]}
        near = [d for d in found if distance_km(d, guess) < MATCH_KM]
        if not near:
            break
        best = max(near, key=lambda d: d["score"] - distance_km(d, guess) / 2000)
        motion = (at["lat"] - best["lat"], (at["lon"] - best["lon"] + 180) % 360 - 180)
        out.append(best)
        at = best
    return out + [None] * (len(earlier) - len(out))


def estimate(net: Runtime, storm: dict, past: list[dict | None], mosaics: list[Mosaic]) -> dict[str, np.ndarray]:
    """Wind from infrared only. mosaics are newest first and match [storm, *past].

    Where the storm was lost in an earlier sweep its last known position is used:
    a blank frame would tell the network the storm had only just formed.
    """
    x = np.full((4, 128, 128, 4), np.nan, np.float32)
    at = storm
    for k, (m, p) in enumerate(zip(mosaics, [storm, *past])):
        at = p or at
        x[3 - k, ..., 0] = m.crop(at["lat"], at["lon"])
    if storm["lat"] < 0:
        x = x[:, ::-1]
    return {k: v[0] for k, v in net.sequence(x[None].copy()).items()}


def scan(det: Detector, net: Runtime, cal: dict, when: datetime | None = None,
         progress: Callable[[str, float], None] = lambda text, share: None) -> tuple[dict, Mosaic]:
    """The full live product. cal holds the confidence and interval corrections measured on past storms."""
    progress("Looking for the newest mosaic", 0.05)
    when = when or latest()
    mosaics, sweeps = [], []
    for k in range(4):
        t = when - timedelta(hours=6 * k)
        progress(f"Scanning {t:%d %b %H:%M} UTC", 0.1 + 0.2 * k)
        mosaics.append(Mosaic(t))
        sweeps.append(sweep(det, mosaics[-1]))

    def chance(score: float) -> float:
        s = np.clip(score, 1e-6, 1 - 1e-6)
        return float(1 / (1 + np.exp(-(cal["slope"] * np.log(s / (1 - s)) + cal["intercept"]))))

    progress("Estimating wind", 0.92)
    storms = []
    for d in sweeps[0]:
        p = chance(d["score"])
        if p < 0.1:
            continue
        past = history_of(d, sweeps[1:])
        out = estimate(net, d, past, mosaics)
        q, m = out["vmax"], cal["wind_margin_kt"]
        fixes = [{"time": (when - timedelta(hours=6 * (k + 1))).isoformat(), "lat": round(f["lat"], 1), "lon": round(f["lon"], 1)}
                 for k, f in enumerate(past) if f]
        storms.append({
            "lat": round(d["lat"], 1), "lon": round(d["lon"], 1), "confidence": round(p, 3), "half_deg": round(d["half_deg"], 1),
            "vmax": round(max(0.0, float(q[1])), 0), "vmax_range": [round(max(0.0, float(q[0]) - m)), round(float(q[2]) + m)],
            "mslp": round(float(out["mslp"][0])), "past": fixes,
        })
    before = sum(chance(d["score"]) >= 0.5 for d in sweeps[1])
    progress("Done", 1.0)
    return {"time": when.isoformat(), "storms": storms, "previous_count": int(before)}, mosaics[0]
