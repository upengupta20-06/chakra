"""Global infrared frames and cyclone positions for training the detector.

python -m chakra_ml.scenes --out data/full --tracks data/full/ibtracs.csv

The intensity archive only holds storm-centred crops, so it cannot teach a model
what the absence of a cyclone looks like. These frames cover every longitude at
50S to 50N, at random times whether or not a storm was active.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import fsspec
import h5py
import numpy as np
import pandas as pd

from .encoding import CODECS, MISSING
from .satellite import GRIDSAT
from .tracks import load_tracks

DEG = 0.14  # two GridSat pixels
LAT0, LON0 = -50.0, -180.0  # south-west corner
ROWS, COLS = 714, 2571
CYCLONE_KT = 34  # what counts as a cyclone: tropical-storm strength or more
BUSY = 2600  # extra training frames from times with two or more cyclones, which random times undersample
COUNTS = {"train": 2800, "val": 400, "test": 800}
SEASONS = {"train": (2005, 2019), "val": (2020, 2021), "test": (2022, 2025)}


def encode_ir(kelvin: np.ndarray) -> np.ndarray:
    c = CODECS["IR1"]
    out = np.full(kelvin.shape, MISSING, np.uint8)
    ok = np.isfinite(kelvin)
    out[ok] = np.clip(np.rint((kelvin[ok] - c.offset) / c.scale), 0, MISSING - 1)
    return out


def global_ir(when: pd.Timestamp) -> np.ndarray | None:
    """(ROWS, COLS) uint8, south to north, 2x2 averaged. Reads only the infrared chunk."""
    fs = fsspec.filesystem("https")
    for _ in range(4):
        try:
            with fs.open(GRIDSAT.format(t=when), block_size=2**20, cache_type="readahead") as fo, h5py.File(fo) as f:
                d = f["irwin_cdr"]
                first = round((LAT0 + 70) / 0.07)
                x = d[0, first : first + 2 * ROWS, : 2 * COLS].astype(np.float32)
                x[x == d.attrs["_FillValue"][0]] = np.nan
                x = x * d.attrs["scale_factor"][0] + d.attrs["add_offset"][0]
            return encode_ir(x.reshape(ROWS, 2, COLS, 2).mean(axis=(1, 3)))
        except FileNotFoundError:
            return None
        except Exception as e:  # noqa: BLE001  (network, truncated file: retry)
            err = e
    print("skipping", when, repr(err)[:120], flush=True)
    return None


def fixes(csv: Path) -> pd.DataFrame:
    """Every known system at synoptic hours. kind: 1 cyclone, 0 ambiguous (depressions,
    remnants, extratropical stages, systems only other agencies followed)."""
    good = load_tracks(csv, 2005, 2025)
    good = good.rename(columns={"latitude": "lat"})
    raw = pd.read_csv(csv, usecols=["SID", "ISO_TIME", "LAT", "LON"], skiprows=[1])
    raw = raw.rename(columns={"LAT": "lat", "LON": "lon"})
    raw["time"] = pd.to_datetime(raw["ISO_TIME"])
    raw["lon"] = ((raw["lon"] + 180) % 360) - 180
    strong = good[good["Vmax"] >= CYCLONE_KT]
    key = set(zip(strong["SID"], strong["time"]))
    rest = raw[[(s, t) not in key for s, t in zip(raw["SID"], raw["time"])]]
    # Half-width of the box to draw, in degrees: a little beyond the gale radius
    half = np.clip(strong["R35"].fillna(110) * 1.6 / 60, 2.5, 6.0)
    return pd.concat([
        strong[["time", "lat", "lon", "Vmax", "ID"]].assign(kind=1, half=half),
        rest[["time", "lat", "lon"]].assign(kind=0, half=3.0, Vmax=np.nan, ID=""),
    ], ignore_index=True)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--tracks", type=Path, required=True)
    ap.add_argument("--workers", type=int, default=16)
    args = ap.parse_args()

    rng = np.random.default_rng(11)
    times, split = [], []
    for name, (a, b) in SEASONS.items():
        every = pd.date_range(f"{a}-01-01", f"{b}-10-31 18:00", freq="6h")
        times += sorted(rng.choice(every, COUNTS[name], replace=False))
        split += [name] * COUNTS[name]
    fx = fixes(args.tracks)
    active = fx[(fx["kind"] == 1) & fx["time"].dt.year.between(*SEASONS["train"])].groupby("time").size()
    busy = active.index[active >= 2].difference(pd.DatetimeIndex(times))
    times += sorted(rng.choice(busy, BUSY, replace=False))
    split += ["train"] * BUSY
    meta = pd.DataFrame({"time": times, "split": split, "ok": False})

    # Frames already on disk are reused, so changing the list above only fetches what is new
    old, old_meta = None, args.out / "scenes.csv"
    if old_meta.exists():
        (args.out / "scenes.npy").rename(args.out / "scenes_old.npy")
        old = np.load(args.out / "scenes_old.npy", mmap_mode="r")
        have = pd.read_csv(old_meta, parse_dates=["time"])
        have = {t: n for n, (t, ok) in enumerate(zip(have["time"], have["ok"])) if ok}
    frames = np.lib.format.open_memmap(args.out / "scenes.npy", "w+", np.uint8, (len(meta), ROWS, COLS))
    todo = []
    for n, t in enumerate(meta["time"]):
        if old is not None and t in have:
            frames[n], meta.loc[n, "ok"] = old[have[t]], True
        else:
            todo.append(n)
    print(f"{len(meta) - len(todo)} reused, {len(todo)} to fetch", flush=True)
    with ProcessPoolExecutor(args.workers) as pool:
        jobs = {pool.submit(global_ir, meta["time"][n]): n for n in todo}
        for k, job in enumerate(as_completed(jobs), 1):
            x, n = job.result(), jobs[job]
            if x is not None and (x != MISSING).mean() > 0.9:
                frames[n], meta.loc[n, "ok"] = x, True
            if k % 250 == 0:
                print(f"{k}/{len(todo)}", flush=True)
    frames.flush()
    meta.to_csv(args.out / "scenes.csv", index=False)
    (args.out / "scenes_old.npy").unlink(missing_ok=True)
    fx[fx["time"].isin(meta["time"])].to_csv(args.out / "scenes_fixes.csv", index=False)
    print(meta.groupby("split")["ok"].agg(["size", "sum"]))


if __name__ == "__main__":
    main()
