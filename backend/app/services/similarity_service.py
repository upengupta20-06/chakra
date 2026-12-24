"""Past storms that looked the same to the network, and what they did next."""
from __future__ import annotations

from typing import Any, Dict

import numpy as np
from fastapi import HTTPException

from app.config import settings
from app.services.archive import archive
from app.services.model_service import model_service
from app.utils.meteorological import classify_intensity


class SimilarityService:
    def __init__(self) -> None:
        self.db = None
        path = settings.MODEL_PATH / "analogs.npz"
        if path.is_file():
            with np.load(path) as z:
                self.db = {k: z[k] for k in z.files}
            v = self.db["vectors"].astype(np.float32)
            self.db["vectors"] = v / np.linalg.norm(v, axis=1, keepdims=True)

    def find(self, cyclone_id: str, n: int, limit: int) -> Dict[str, Any]:
        if self.db is None:
            raise HTTPException(501, "No analogue library is installed with this model.")
        db = self.db
        seq = model_service.sequence(cyclone_id, n)
        z = (model_service.run(seq[None])["embedding"][0] - db["mean"]) / db["std"]
        cos = db["vectors"] @ (z / np.linalg.norm(z))
        cos[db["id"] == cyclone_id] = -1  # a storm is not its own analogue

        matches, used = [], set()
        for k in np.argsort(-cos):  # best moment of each storm
            if db["id"][k] in used:
                continue
            used.add(db["id"][k])
            d24 = float(db["dv"][k, 3])
            name = str(db["name"][k])
            matches.append({
                "cyclone_id": str(db["id"][k]), "name": None if name.lower() in ("unnamed", "not_named", "nan") else name,
                "basin": str(db["basin"][k]), "year": int(db["time"][k][:4]), "time": str(db["time"][k]),
                "vmax": float(db["vmax"][k]), "peak_vmax": float(db["peak"][k]),
                "intensity_class": classify_intensity(float(db["vmax"][k]))["short_name"],
                "similarity": round(float(cos[k]), 3), "change_24h": None if np.isnan(d24) else d24,
                "in_archive": str(db["id"][k]) in archive.storms,
            })
            if len(matches) == max(limit, 20):
                break
        d = np.array([m["change_24h"] for m in matches[:20] if m["change_24h"] is not None])
        return {
            "cyclone_id": cyclone_id, "library_size": int(len(cos)), "matches": matches[:limit],
            "outcomes": None if not len(d) else {
                "analogs": int(len(d)), "median_change_24h": float(np.median(d)),
                "p25": float(np.percentile(d, 25)), "p75": float(np.percentile(d, 75)),
                "intensified_pct": round(100 * float(np.mean(d >= 10))), "rapid_pct": round(100 * float(np.mean(d >= 30))),
            },
            "disclaimer": "Similar to the network does not mean the same future: treat the outcomes as context, not a forecast.",
        }


similarity_service = SimilarityService()
