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

from .detect import STRIDE, Detector, _peaks, normalise
from .satellite import _download
from .serving import Runtime

BUCKET = "https://noaa-gmgsi-pds.s3.amazonaws.com/"
TOP = 50.0  # degrees of latitude scanned either side of the equator
SCAN_DEG = (0.28, 0.20, 0.14)  # degrees per detector pixel
TILE, STEP, EDGE = 128, 64, 10  # detector scene, spacing and the border where finds are left to the next tile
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


def sweep(det: Detector, m: Mosaic, near: list[dict] | None = None, floor: float = 0.05) -> list[dict]:
    """Every candidate on the globe with its raw score, or only those around given places.

    The globe is cut into overlapping scenes like the ones the detector was trained on,
    each with its own contrast. Setting contrast once for the whole planet loses storms
    that are less extreme than the coldest thunderstorms of the day.
    """
    found: list[dict] = []
    for view, deg in enumerate(SCAN_DEG):
        rows = int(np.ceil((2 * TOP / deg - TILE) / STEP)) * STEP + TILE
        cols = round(360 / deg / STEP) * STEP + TILE + STEP  # overlap itself, so the date line is not an edge
        top, left = rows * deg / 2, -180 - STEP / 2 * deg
        fine = 2  # average 2 x 2 samples per pixel
        lat = np.clip(top - (np.arange(rows * fine) + 0.5) * deg / fine, -TOP - 4, TOP + 4)
        lon = left + (np.arange(cols * fine) + 0.5) * deg / fine
        x = m.sample(lat, lon).astype(np.float32).reshape(rows, fine, cols, fine).mean(axis=(1, 3))
        tiles = [(r, c) for r in range(0, rows - TILE + 1, STEP) for c in range(0, cols - TILE + 1, STEP)]
        if near is not None:
            reach = (TILE / 2 * deg) * 111.2 + MATCH_KM
            mid = [{"lat": top - (r + TILE / 2) * deg, "lon": left + (c + TILE / 2) * deg} for r, c in tiles]
            tiles = [t for t, p in zip(tiles, mid) if any(distance_km(p, d) < reach for d in near)]
        if not tiles:
            continue
        out = det.raw(np.stack([normalise(x[r : r + TILE, c : c + TILE]) for r, c in tiles]))
        for (r0, c0), heat, box in zip(tiles, out["heat"], out["box"]):
            for r, c in _peaks(heat, floor):
                dy, dx, logh = box[r, c]
                py, px = (r + 0.5 + dy) * STRIDE, (c + 0.5 + dx) * STRIDE
                if EDGE <= px <= TILE - EDGE and EDGE <= py <= TILE - EDGE:
                    found.append({"lat": float(top - (r0 + py) * deg), "lon": float((left + (c0 + px) * deg + 180) % 360 - 180),
                                  "score": float(heat[r, c]), "half_deg": float(np.exp(logh) * STRIDE * deg), "view": view})
    return fuse(found)


def fuse(found: list[dict]) -> list[dict]:
    """One entry per storm. Its score is the mean over scales of the best find, so all scales must agree."""
    groups: list[list[dict]] = []
    for d in sorted(found, key=lambda d: -d["score"]):
        home = next((g for g in groups if distance_km(d, g[0]) < 300), None)
        if home is None:
            groups.append([d])
        else:
            home.append(d)
    out = []
    for g in groups:
        w = np.array([d["score"] for d in g])
        east = np.array([(d["lon"] - g[0]["lon"] + 180) % 360 - 180 for d in g])
        best = [max((d["score"] for d in g if d["view"] == v), default=0.0) for v in range(len(SCAN_DEG))]
        out.append({
            "lat": float(np.average([d["lat"] for d in g], weights=w)), "score": float(np.mean(best)),
            "lon": float((g[0]["lon"] + np.average(east, weights=w) + 180) % 360 - 180),
            "half_deg": float(np.average([d["half_deg"] for d in g], weights=w)),
        })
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
    def chance(score: float) -> float:
        s = np.clip(score, 1e-6, 1 - 1e-6)
        return float(1 / (1 + np.exp(-(cal["slope"] * np.log(s / (1 - s)) + cal["intercept"]))))

    progress("Looking for the newest mosaic", 0.05)
    when = when or latest()
    mosaics, sweeps = [], []
    for k in range(4):
        t = when - timedelta(hours=6 * k)
        progress(f"Scanning image {k + 1} of 4" + (f", {6 * k} hours earlier" if k else ", the newest"), 0.1 + 0.2 * k)
        mosaics.append(Mosaic(t))
        # The present and the previous scan cover the globe. Older ones only follow what the present one found.
        near = None if k < 2 else [d for d in sweeps[0] if chance(d["score"]) >= 0.1]
        sweeps.append(sweep(det, mosaics[-1], near))
    before = sum(chance(d["score"]) >= 0.5 for d in sweeps[1])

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
    progress("Done", 1.0)
    return {"time": when.isoformat(), "storms": storms, "previous_count": int(before)}, mosaics[0]
