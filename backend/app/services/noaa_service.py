"""Optional ADT-HURSAT reference layer, read from a CSV the operator supplies."""
from typing import Any, Dict

import pandas as pd

from app.config import settings

_FIELDS = {"ci_number": "CI", "raw_t": "RawT", "final_t": "FinalT", "eye_scene": "EyeScene", "cloud_scene": "CloudScene",
           "eye_size_km": "EyeSize", "cloud_sym": "CloudSym", "cdo_size_km": "CDOSize", "rmw_km": "RMW", "shear_kt": "Shear"}


class NOAAService:
    def __init__(self) -> None:
        self.df = None
        p = settings.NOAA_DATA_PATH
        if p and p.is_file():
            self.df = pd.read_csv(p, dtype={"cyclone_id": str})
            self.df["time"] = pd.to_datetime(self.df["time"])

    def lookup(self, cyclone_id: str, when: pd.Timestamp) -> Dict[str, Any]:
        """The nearest record within three hours, or an explicit miss."""
        if self.df is None:
            return {"layer_connected": False, "matched": False, "message": "No ADT-HURSAT file configured (NOAA_DATA_PATH)."}
        rows = self.df[self.df["cyclone_id"] == cyclone_id]
        gap = (rows["time"] - when).abs()
        if rows.empty or gap.min() > pd.Timedelta(hours=3):
            return {"layer_connected": True, "matched": False, "message": f"No ADT-HURSAT record for {cyclone_id} near {when}."}
        row = rows.loc[gap.idxmin()]
        return {"layer_connected": True, "matched": True, "observation_time": row["time"].isoformat(),
                **{k: (None if c not in row or pd.isna(row[c]) else row[c].item() if hasattr(row[c], "item") else row[c])
                   for k, c in _FIELDS.items()}}


noaa_service = NOAAService()
