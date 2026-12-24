"""Storm-centred crops from NOAA's public archives on AWS (no credentials needed).

IR1, WV and VIS come from GridSat-B1 and microwave rain rate from CMORPH: the
same sources TCIR was assembled from, but open-ended in time.
"""
from __future__ import annotations

import http.client
import io
import time
import urllib.error
import urllib.request

import h5py
import numpy as np
import pandas as pd

from .encoding import CROP, GRID_DEG

GRIDSAT = "https://noaa-cdr-gridsat-b1-pds.s3.amazonaws.com/data/{t:%Y}/GRIDSAT-B1.{t:%Y.%m.%d.%H}.v02r01.nc"
CMORPH = (
    "https://noaa-cdr-precip-cmorph-pds.s3.amazonaws.com/data/30min/8km/{t:%Y/%m/%d}/"
    "CMORPH_V1.0_ADJ_8km-30min_{t:%Y%m%d%H}.nc"
)


def _download(url: str, retries: int = 6) -> bytes | None:
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            err: Exception = e
        except (OSError, http.client.HTTPException) as e:  # includes connections cut off mid-file
            err = e
        time.sleep(2**attempt)
    raise RuntimeError(f"giving up on {url}") from err


def _crop(field: np.ndarray, rows: np.ndarray, cols: np.ndarray, fill: float) -> np.ndarray:
    """Sample field at integer rows/cols. Longitude wraps, latitude pads with fill."""
    ok = (rows >= 0) & (rows < field.shape[0])
    out = np.full((len(rows), len(cols)), fill, np.float32)
    out[ok] = field[np.ix_(rows[ok], cols % field.shape[1])]
    return out


def frames_at(when: pd.Timestamp, centres: list[tuple[float, float]]) -> list[np.ndarray] | None:
    """Crops for every storm active at one time, north-up, in physical units.

    One global file covers all storms at that hour, so callers group by time.
    Returns None when the infrared file is missing from the archive.
    """
    raw = _download(GRIDSAT.format(t=when))
    if raw is None:
        return None
    half = CROP // 2
    offsets = np.arange(CROP) - half
    crops = [np.full((CROP, CROP, 4), np.nan, np.float32) for _ in centres]

    with h5py.File(io.BytesIO(raw)) as f:
        lat0, lon0 = float(f["lat"][0]), float(f["lon"][0])
        for ch, var in enumerate(("irwin_cdr", "irwvp", "vschn")):
            d = f[var]
            lo, hi = d.attrs["valid_range"]
            field = d[0]
            for crop, (lat, lon) in zip(crops, centres):
                rows = round((lat - lat0) / GRID_DEG) + offsets[::-1]  # north-up
                cols = round((lon - lon0) / GRID_DEG) + offsets
                x = _crop(field, rows, cols, np.nan)
                x[x == d.attrs["_FillValue"][0]] = np.nan
                x = x * d.attrs["scale_factor"][0] + d.attrs["add_offset"][0]
                x[(x < lo) | (x > hi)] = np.nan
                # Night-side visible is a field of zeros, which is "no light", not "dark cloud"
                if var == "vschn" and not np.nanmean(np.nan_to_num(x) > 0.03) > 0.5:
                    x[:] = np.nan
                crop[..., ch] = x

    raw = _download(CMORPH.format(t=when))
    if raw is not None:
        with h5py.File(io.BytesIO(raw)) as f:
            d = f["cmorph"]
            lat, lon = f["lat"][:], f["lon"][:]
            field = d[0]
            for crop, (clat, clon) in zip(crops, centres):
                rows = np.rint((clat + offsets[::-1] * GRID_DEG - lat[0]) / (lat[1] - lat[0])).astype(int)
                cols = np.rint(((clon + offsets * GRID_DEG) % 360 - lon[0]) / (lon[1] - lon[0])).astype(int)
                x = _crop(field, rows, cols, np.nan)
                x[x < 0] = np.nan
                crop[..., 3] = x * d.attrs["scale_factor"][0]
    return crops
