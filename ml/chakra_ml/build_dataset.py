"""Build a training archive: python -m chakra_ml.build_dataset --out data/full --first 2005 --last 2024

Resumable. Each season is written to its own shard, then shards are merged into
the Cyclone_Images.h5 / cyclone_metadata.csv pair the backend reads.
"""
from __future__ import annotations

import argparse
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import h5py
import numpy as np
import pandas as pd

from .encoding import CROP, encode, write_attrs
from .satellite import frames_at
from .tracks import IBTRACS_URL, load_tracks, split_of


def _job(when: pd.Timestamp, rows: list[int], centres: list[tuple[float, float]]):
    crops = frames_at(when, centres)
    return rows, None if crops is None else [encode(c) for c in crops]


def build_season(tracks: pd.DataFrame, shard: Path, workers: int) -> None:
    images = np.full((len(tracks), CROP, CROP, 4), 255, np.uint8)
    groups = tracks.reset_index(drop=True).groupby("time")
    t0 = time.time()
    with ProcessPoolExecutor(workers) as pool:
        jobs = [
            pool.submit(_job, when, g.index.tolist(), list(zip(g["latitude"], g["lon"])))
            for when, g in groups
        ]
        for n, job in enumerate(as_completed(jobs), 1):
            rows, crops = job.result()
            if crops is not None:
                images[rows] = crops
            if n % 200 == 0 or n == len(jobs):
                print(f"{shard.stem}: {n}/{len(jobs)} times, {time.time() - t0:.0f}s", flush=True)

    # A frame without infrared is unusable; the other three may legitimately be absent.
    keep = (images[..., 0] != 255).mean(axis=(1, 2)) > 0.8
    tmp = shard.with_suffix(".tmp.npz")
    np.savez(tmp, images=images[keep], rows=tracks.index.values[keep])
    tmp.rename(shard)


def write_archive(meta: pd.DataFrame, images: np.ndarray, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    with h5py.File(out / "Cyclone_Images.h5", "w") as f:
        d = f.create_dataset(
            "Images", data=images, chunks=(1, *images.shape[1:]), compression="gzip", compression_opts=6,
            shuffle=False,
        )
        write_attrs(d)
    meta = meta.reset_index(drop=True)
    meta["image_index"] = np.arange(len(meta))
    meta.to_csv(out / "cyclone_metadata.csv", index=False, date_format="%Y-%m-%d %H:%M:%S")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--first", type=int, default=2005)
    ap.add_argument("--last", type=int, default=2024)
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--tracks", type=Path, help="local IBTrACS CSV (downloaded when omitted)")
    args = ap.parse_args()

    shards = args.out / "shards"
    shards.mkdir(parents=True, exist_ok=True)
    csv = args.tracks or args.out / "ibtracs.csv"
    if not csv.exists():
        print("downloading IBTrACS ...", flush=True)
        urllib.request.urlretrieve(IBTRACS_URL, csv)

    tracks = load_tracks(csv, args.first, args.last)
    print(f"{len(tracks)} fixes, {tracks['ID'].nunique()} storms", flush=True)
    for season in range(args.last, args.first - 1, -1):
        shard = shards / f"{season}.npz"
        if not shard.exists():
            build_season(tracks[tracks["season"] == season], shard, args.workers)

    metas, images = [], []
    for season in range(args.first, args.last + 1):
        with np.load(shards / f"{season}.npz") as z:
            metas.append(tracks.loc[z["rows"]])
            images.append(z["images"])
    meta = pd.concat(metas, ignore_index=True)
    meta["split"] = split_of(meta["season"])
    write_archive(meta, np.concatenate(images), args.out)
    print(meta.groupby("split").agg(fixes=("ID", "size"), storms=("ID", "nunique")))


if __name__ == "__main__":
    main()
