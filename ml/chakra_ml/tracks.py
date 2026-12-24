"""IBTrACS best tracks: the intensity labels and storm positions."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

IBTRACS_URL = (
    "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/"
    "v04r01/access/csv/ibtracs.since1980.list.v04r01.csv"
)

BASINS = {"NA": "ATLN", "SA": "ATLN", "EP": "EPAC", "WP": "WPAC", "NI": "NIO", "SI": "SIO", "SP": "SPAC"}

_USE = [
    "SID", "SEASON", "BASIN", "NAME", "ISO_TIME", "NATURE", "TRACK_TYPE", "USA_ATCF_ID",
    "USA_LAT", "USA_LON", "USA_STATUS", "USA_WIND", "USA_PRES", "USA_RMW",
    "USA_R34_NE", "USA_R34_SE", "USA_R34_SW", "USA_R34_NW",
]
# Tropical and subtropical stages. Extratropical lows, waves and remnants are
# excluded: their winds come from a different process than the cloud pattern shows.
_TROPICAL = {"TD", "TS", "HU", "TY", "ST", "TC", "SD", "SS"}


def load_tracks(csv: Path, first_year: int, last_year: int) -> pd.DataFrame:
    """Six-hourly tropical fixes with 1-minute winds from NHC/JTWC.

    Only the synoptic hours are kept: IBTrACS fills the 3-hourly points between
    them by interpolation, so they are not independent labels.
    """
    # keep_default_na: basin code "NA" is the North Atlantic, not a missing value
    df = pd.read_csv(csv, usecols=_USE, skiprows=[1], keep_default_na=False, low_memory=False)
    df["time"] = pd.to_datetime(df["ISO_TIME"])
    num = ["USA_LAT", "USA_LON", "USA_WIND", "USA_PRES", "USA_RMW", *[c for c in _USE if "R34" in c]]
    df[num] = df[num].apply(pd.to_numeric, errors="coerce")
    df["SEASON"] = df["SEASON"].astype(int)

    df = df[
        df["SEASON"].between(first_year, last_year)
        & df["time"].dt.hour.isin([0, 6, 12, 18])
        & (df["time"].dt.minute == 0)
        & (df["TRACK_TYPE"].str.strip().str.lower() == "main")
        & df["USA_STATUS"].str.strip().isin(_TROPICAL)
        & df[["USA_LAT", "USA_LON", "USA_WIND"]].notna().all(axis=1)
        & (df["USA_WIND"] >= 15)
        & (df["USA_LAT"].abs() <= 50)
    ].copy()

    # Gale radius: mean over the quadrants that reported one. A zero quadrant is a
    # real "no gales here" once the storm has gales anywhere.
    r34 = df[[c for c in _USE if "R34" in c]]
    out = pd.DataFrame({
        "data_set": df["BASIN"].str.strip().map(BASINS),
        "ID": df["USA_ATCF_ID"].str.strip(),
        "NAME": df["NAME"].str.strip().str.title(),
        "SID": df["SID"],
        "season": df["SEASON"],
        "time": df["time"],
        "latitude": df["USA_LAT"].round(2),
        "lon": (((df["USA_LON"] + 180) % 360) - 180).round(2),
        "Vmax": df["USA_WIND"],
        "MSLP": df["USA_PRES"],
        "R35": r34.fillna(0).mean(axis=1).where(r34.notna().any(axis=1)).round(1),
        "RMW": df["USA_RMW"],
    })
    out = out[(out["ID"] != "") & out["data_set"].notna()]
    out = out.drop_duplicates(["ID", "time"]).sort_values(["ID", "time"])
    # A storm crossing basins keeps the basin it formed in, so it stays one record.
    out["data_set"] = out.groupby("ID")["data_set"].transform("first")
    return out.reset_index(drop=True)


def sequence_index(meta: pd.DataFrame, steps: int = 4, hours: int = 6) -> np.ndarray:
    """(N, steps) rows of meta ending at each fix, oldest first; -1 where absent.

    meta must have a clean RangeIndex. Rows with a missing history are kept and
    flagged, because the first fixes of a storm are exactly when guidance matters.
    """
    key = {(i, t): n for n, (i, t) in enumerate(zip(meta["ID"], meta["time"]))}
    idx = np.full((len(meta), steps), -1, np.int64)
    for s in range(steps):
        lag = pd.Timedelta(hours=hours * (steps - 1 - s))
        idx[:, s] = [key.get((i, t - lag), -1) for i, t in zip(meta["ID"], meta["time"])]
    return idx


def split_of(season: pd.Series) -> pd.Series:
    """Split by season, so no storm (or its near-duplicate frames) spans splits."""
    return pd.Series(
        np.select([season <= 2019, season <= 2021], ["train", "val"], "test"), index=season.index
    )
