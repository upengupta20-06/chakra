"""Storm tracks and satellite frames, addressed by storm and time."""
from __future__ import annotations

from functools import lru_cache
from typing import Any, Dict, List, Optional

import h5py
import numpy as np
import pandas as pd
from fastapi import HTTPException

from app.config import settings
from app.utils.image_processing import colorize, to_png
from app.utils.meteorological import (
    classify_intensity,
    intensity_trend,
    lifecycle_stage,
    movement,
    pressure_from_wind,
)
from chakra_ml.encoding import CHANNELS

CHANNEL_NAMES = {
    "IR1": "Infrared window (11 µm)",
    "WV": "Water vapour (6.7 µm)",
    "VIS": "Visible (0.6 µm)",
    "PMW": "Microwave rain rate",
}


def _num(x) -> Optional[float]:
    return None if pd.isna(x) else float(x)


class Archive:
    def __init__(self) -> None:
        self.meta = pd.DataFrame()
        self.storms: Dict[str, pd.DataFrame] = {}
        self.images = None
        self.codec: Optional[dict] = None
        self.units_known = False
        self._load()

    def _load(self) -> None:
        if not settings.METADATA_PATH.is_file():
            print(f"[archive] no metadata at {settings.METADATA_PATH}")
            return
        # keep_default_na: a storm called "Nan" or a basin "NA" must survive
        df = pd.read_csv(settings.METADATA_PATH, keep_default_na=False, na_values=[""], dtype={"ID": str, "time": str})
        t = df["time"].str.strip()
        compact = t.str.fullmatch(r"\d{10}").all()  # TCIR writes 2005082818
        df["time"] = pd.to_datetime(t, format="%Y%m%d%H" if compact else None)
        for c in ("NAME", "RMW", "split"):
            if c not in df:
                df[c] = None
        df = df.sort_values(["ID", "time"]).reset_index(drop=True)
        self.meta = df
        self.storms = {str(k): g.reset_index(drop=True) for k, g in df.groupby("ID")}

        if settings.H5_PATH.is_file():
            self.images = h5py.File(settings.H5_PATH, "r")["Images"]
            a = self.images.attrs
            if "encoding" in a:
                self.codec = {k: np.asarray(a[k]) for k in ("scale", "offset", "sqrt")} | {"missing": int(a["missing"])}
            self.units_known = self.codec is not None or settings.ARCHIVE_UNITS == "physical"
        print(f"[archive] {len(df)} fixes, {len(self.storms)} storms, imagery: {self.images is not None}")

    # ---- lookup ----
    def storm(self, cyclone_id: str) -> pd.DataFrame:
        g = self.storms.get(cyclone_id)
        if g is None:
            raise HTTPException(404, f"Cyclone '{cyclone_id}' not found.")
        return g

    def row_at(self, cyclone_id: str, at: Optional[str]) -> int:
        """Position of the fix at a time (nearest earlier one). Defaults to peak intensity."""
        g = self.storm(cyclone_id)
        if at is None:
            return int(g["Vmax"].idxmax())
        try:
            t = pd.Timestamp(at)
        except ValueError:
            raise HTTPException(422, f"'{at}' is not a valid time.") from None
        if t.tzinfo is not None:
            t = t.tz_convert("UTC").tz_localize(None)
        n = int((g["time"] <= t).sum()) - 1
        if n < 0:
            raise HTTPException(404, f"{cyclone_id} has no fix at or before {t}.")
        return n

    def row_before(self, g: pd.DataFrame, n: int, hours: float) -> Optional[int]:
        hit = np.flatnonzero(g["time"].to_numpy() == (g["time"][n] - pd.Timedelta(hours=hours)).to_datetime64())
        return int(hit[0]) if len(hit) else None

    # ---- imagery ----
    @lru_cache(maxsize=128)
    def frame(self, image_index: int) -> Optional[np.ndarray]:
        """(128, 128, 4) float32 with NaN gaps, north-up."""
        if self.images is None or not 0 <= image_index < self.images.shape[0]:
            return None
        raw = self.images[image_index]
        x = raw.astype(np.float32)
        if self.codec:
            x = x * self.codec["scale"] + self.codec["offset"]
            x = np.where(self.codec["sqrt"], x**2, x).astype(np.float32)
            x[raw == self.codec["missing"]] = np.nan
        x.setflags(write=False)
        return x

    def sequence_rows(self, cyclone_id: str, n: int, step_hours: int) -> List[Optional[int]]:
        g = self.storm(cyclone_id)
        return [self.row_before(g, n, step_hours * k) if k else n for k in (3, 2, 1, 0)]

    def sequence(self, cyclone_id: str, n: int, step_hours: int) -> Optional[np.ndarray]:
        """(4, 128, 128, 4) ending at fix n. Absent past frames stay NaN: they are never invented."""
        g = self.storm(cyclone_id)
        out = np.full((4, 128, 128, 4), np.nan, np.float32)
        for k, row in enumerate(self.sequence_rows(cyclone_id, n, step_hours)):
            f = self.frame(int(g["image_index"][row])) if row is not None else None
            if f is not None:
                out[k] = f
        return out if np.isfinite(out[-1, ..., 0]).any() else None

    def satellite(self, cyclone_id: str, n: int, step_hours: int) -> List[Dict[str, Any]]:
        g = self.storm(cyclone_id)
        frames = []
        for k, row in zip((3, 2, 1, 0), self.sequence_rows(cyclone_id, n, step_hours)):
            f = self.frame(int(g["image_index"][row])) if row is not None else None
            if f is None:
                continue
            channels = {}
            for i, code in enumerate(CHANNELS):
                x = f[..., i]
                ok = bool(np.isfinite(x).any())
                channels[code] = {
                    "code": code, "name": CHANNEL_NAMES[code], "image_url": to_png(colorize(x, i)), "has_data": ok,
                    **{s: round(float(fn(x)), 2) if ok else None for s, fn in
                       (("min", np.nanmin), ("max", np.nanmax), ("mean", np.nanmean))},
                }
            frames.append({
                "image_index": int(g["image_index"][row]), "time": g["time"][row].isoformat(),
                "timestep_label": f"T-{k * step_hours}h" if k else "CURRENT", "channels": channels,
            })
        return frames

    # ---- storm records ----
    def state(self, cyclone_id: str, n: int) -> Dict[str, Any]:
        g = self.storm(cyclone_id)
        row = g.iloc[n]
        v = float(row["Vmax"])
        d24, d6 = (None if b is None else v - float(g["Vmax"][b]) for b in (self.row_before(g, n, h) for h in (24, 6)))
        trend = intensity_trend(d24, d6)
        info = classify_intensity(v)
        stage = lifecycle_stage(v, float(g["Vmax"][: n + 1].max()), trend["delta_vmax"])
        hours = (row["time"] - g["time"][n - 1]).total_seconds() / 3600 if n else 0
        mslp = _num(row["MSLP"])
        return {
            "current_time": row["time"].isoformat(),
            "current_latitude": float(row["latitude"]), "current_longitude": float(row["lon"]),
            "current_vmax": v, "current_mslp": mslp if mslp is not None else pressure_from_wind(v),
            "mslp_estimated": mslp is None, "current_r35": _num(row["R35"]), "current_rmw": _num(row["RMW"]),
            "intensity_class": info["name"], "intensity_short": info["short_name"], "intensity_color": info["color"],
            "severity": info["severity"], "lifecycle_stage": stage["stage"], "lifecycle_desc": stage["description"],
            "trend": trend["trend"], "is_ri": trend["is_ri"], "trend_desc": trend["description"],
            "delta_vmax": trend["delta_vmax"], "trend_window_hours": trend["window_hours"],
            "movement": movement(g["latitude"][: n + 1].tolist(), g["lon"][: n + 1].tolist(), hours),
        }

    def ri_events(self, cyclone_id: str) -> List[int]:
        """Fixes where the last 24 h brought +30 kt or more."""
        g = self.storm(cyclone_id)
        prev = [self.row_before(g, n, 24) for n in range(len(g))]
        return [n for n, p in enumerate(prev) if p is not None and g["Vmax"][n] - g["Vmax"][p] >= 30]

    @lru_cache(maxsize=1)
    def all_summaries(self) -> List[Dict[str, Any]]:
        out = []
        for cid, g in self.storms.items():
            peak = int(g["Vmax"].idxmax())
            s = self.state(cid, peak)
            out.append({
                "cyclone_id": cid, "name": _name(g), "season": int(g["time"][0].year), "basin": str(g["data_set"][0]),
                "observations_count": len(g),
                "start_time": g["time"].iloc[0].isoformat(), "end_time": g["time"].iloc[-1].isoformat(),
                "peak_vmax": float(g["Vmax"].max()), "had_ri": bool(self.ri_events(cid)),
                "latest_image_index": int(g["image_index"].iloc[-1]),
                **{k: s[k] for k in ("current_time", "current_vmax", "current_latitude", "current_longitude", "current_mslp",
                                     "current_r35", "intensity_class", "intensity_short", "intensity_color", "trend", "is_ri")},
                "track": [[float(a), float(b)] for a, b in zip(g["latitude"], g["lon"])],
            })
        return sorted(out, key=lambda c: c["peak_vmax"], reverse=True)

    def summaries(self, basin: Optional[str], search: Optional[str], limit: int, offset: int) -> Dict[str, Any]:
        rows = self.all_summaries()
        if basin and basin.upper() != "ALL":
            rows = [c for c in rows if c["basin"].upper() == basin.upper()]
        if search:
            q = search.strip().lower()
            rows = [c for c in rows if q in f"{c['cyclone_id']} {c['name'] or ''} {c['basin']} {c['season']}".lower()]
        return {"total": len(rows), "limit": limit, "offset": offset, "cyclones": rows[offset : offset + limit]}

    def detail(self, cyclone_id: str, at: Optional[str]) -> Dict[str, Any]:
        g, n = self.storm(cyclone_id), self.row_at(cyclone_id, at)
        ri = set(self.ri_events(cyclone_id))
        history = []
        for k, row in enumerate(g.itertuples()):
            v, p = float(row.Vmax), _num(row.MSLP)
            history.append({
                "time": row.time.isoformat(), "latitude": float(row.latitude), "longitude": float(row.lon), "vmax": v,
                "mslp": p if p is not None else pressure_from_wind(v), "r35": _num(row.R35),
                "image_index": int(row.image_index), "intensity_class": classify_intensity(v)["short_name"], "is_ri": k in ri,
            })
        return {
            "cyclone_id": cyclone_id, "name": _name(g), "season": int(g["time"][0].year), "basin": str(g["data_set"][0]),
            "observations_count": len(g), "start_time": history[0]["time"], "end_time": history[-1]["time"],
            "peak_vmax": float(g["Vmax"].max()), "peak_time": history[int(g["Vmax"].idxmax())]["time"],
            "min_mslp": min(h["mslp"] for h in history), "held_out": g["split"][0] == "test",
            "fix_index": n, "history": history, **self.state(cyclone_id, n),
        }


def _name(g: pd.DataFrame) -> Optional[str]:
    n = g["NAME"].iloc[-1]
    return None if pd.isna(n) or str(n).lower() in ("unnamed", "not_named", "") else str(n)


archive = Archive()
