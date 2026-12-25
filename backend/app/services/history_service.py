"""Every storm since 2005, and what each basin looked like at any past moment."""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from fastapi import HTTPException

from app.config import ROOT
from app.services.archive import archive
from app.utils.meteorological import classify_intensity

BASINS = {
    "NIO": "North Indian Ocean", "WPAC": "Western Pacific", "ATLN": "Atlantic", "EPAC": "Eastern Pacific",
    "SIO": "South Indian Ocean", "SPAC": "South Pacific",
}
LEVELS = {
    "RED": ("Critical Cyclone Warning", "Continuous monitoring, every scan"),
    "ORANGE": ("Cyclone Watch", "Review every 3 hours"),
    "YELLOW": ("Weather Advisory", "Review every 6 hours"),
    "GREEN": ("Normal Conditions", "Routine daily check"),
}


def level_of(vmax: float) -> str:
    return "RED" if vmax >= 64 else "ORANGE" if vmax >= 34 else "YELLOW"


def basin_of(lat: float, lon: float) -> str:
    """Basin from position, with the usual WMO boundaries."""
    lon = (lon + 180) % 360 - 180
    if lat < 0:
        return "SIO" if 20 <= lon < 135 else "SPAC" if lon >= 135 or lon < -70 else "ATLN"
    if 30 <= lon < 100:
        return "NIO"
    if lon >= 100:
        return "WPAC"
    # Central America separates the two oceans along a diagonal
    return "EPAC" if lon < -100 or (lon < -77 and lat < 8 - (lon + 77) * 0.55) else "ATLN"


def region_alerts(systems: List[Dict[str, Any]], when: str, source: str) -> List[Dict[str, Any]]:
    """One row per monitored basin, worst first. systems need basin, vmax and a label."""
    out = []
    for code, name in BASINS.items():
        here = sorted((s for s in systems if s["basin"] == code), key=lambda s: -s["vmax"])
        top = here[0] if here else None
        level = "GREEN" if top is None else top.get("level") or level_of(top["vmax"])
        title, action = LEVELS[level]
        out.append({
            "level": level, "title": title, "basin": code, "region": name, "time": when, "recommended": action,
            "systems": len(here), "source": source, "cyclone_id": top and top.get("cyclone_id"), "label": top and top["label"],
            "vmax": top and top["vmax"], "intensity": top and classify_intensity(top["vmax"])["name"],
        })
    order = list(LEVELS)
    return sorted(out, key=lambda a: order.index(a["level"]))


class HistoryService:
    def __init__(self) -> None:
        path = ROOT / "data" / "history.json"
        self.storms: List[Dict[str, Any]] = json.loads(path.read_text())["storms"] if path.is_file() else []
        self.by_id = {s["id"]: s for s in self.storms}

    @lru_cache(maxsize=1)
    def summaries(self) -> List[Dict[str, Any]]:
        rows = []
        for s in self.storms:
            info = classify_intensity(s["peak_vmax"])
            rows.append({**{k: v for k, v in s.items() if k != "track"}, "category": info["short_name"], "color": info["color"],
                         "in_archive": s["id"] in archive.storms})
        return rows

    def track(self, storm_id: str) -> Dict[str, Any]:
        s = self.by_id.get(storm_id)
        if s is None:
            raise HTTPException(404, f"No storm '{storm_id}' in the historical record.")
        return s

    def active(self, when: pd.Timestamp) -> List[Dict[str, Any]]:
        """Storms in progress at a past time, with their position and wind then."""
        out = []
        iso = when.isoformat()
        for s in self.storms:
            if s["start"] <= iso <= s["end"]:
                hours = (when - pd.Timestamp(s["start"])).total_seconds() / 3600
                span = (pd.Timestamp(s["end"]) - pd.Timestamp(s["start"])).total_seconds() / 3600
                k = int(np.clip(round(hours / max(span, 1) * (len(s["track"]) - 1)), 0, len(s["track"]) - 1))
                lat, lon, v = s["track"][k]
                out.append({"cyclone_id": s["id"], "label": s["name"] or s["id"], "basin": s["basin"], "lat": lat, "lon": lon,
                            "vmax": float(v), "in_archive": s["id"] in archive.storms})
        return sorted(out, key=lambda s: -s["vmax"])


history_service = HistoryService()
