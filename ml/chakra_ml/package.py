"""Build what ships with the repository from a trained run.

python -m chakra_ml.package --data data/full --models models --demo data/demo

 * models/analogs.npz  embeddings and outcomes of every pre-2022 fix, for analogue search
 * data/demo           full-resolution imagery for a few held-out storms
"""
from __future__ import annotations

import argparse
from pathlib import Path

import h5py
import numpy as np
import pandas as pd

from .build_dataset import write_archive
from .data import forecast_table

# (name, season, basin). All from test seasons: every prediction in the demo is out of sample.
DEMO_STORMS = [
    ("Ian", 2022, "ATLN"), ("Fiona", 2022, "ATLN"), ("Hinnamnor", 2022, "WPAC"), ("Mandous", 2022, "NIO"),
    ("Mocha", 2023, "NIO"), ("Biparjoy", 2023, "NIO"), ("Michaung", 2023, "NIO"), ("Tej", 2023, "NIO"),
    ("Otis", 2023, "EPAC"), ("Lee", 2023, "ATLN"), ("Mawar", 2023, "WPAC"), ("Freddy", 2023, "SIO"),
    ("Remal", 2024, "NIO"), ("Dana", 2024, "NIO"), ("Beryl", 2024, "ATLN"), ("Milton", 2024, "ATLN"),
    ("Helene", 2024, "ATLN"), ("Yagi", 2024, "WPAC"),
    ("Melissa", 2025, "ATLN"), ("Montha", 2025, "NIO"),
]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--models", type=Path, required=True)
    ap.add_argument("--demo", type=Path, required=True)
    args = ap.parse_args()
    meta = pd.read_csv(args.data / "cyclone_metadata.csv", parse_dates=["time"], keep_default_na=False, na_values=[""])

    emb = np.load(args.models / "embeddings.npy").astype(np.float32)
    _, dv, _ = forecast_table(meta)
    past = np.flatnonzero(meta["season"].to_numpy() <= 2021)
    mean, std = emb[past].mean(0), emb[past].std(0) + 1e-6
    z = (emb[past] - mean) / std
    z /= np.linalg.norm(z, axis=1, keepdims=True)
    m = meta.iloc[past]
    np.savez_compressed(
        args.models / "analogs.npz", mean=mean, std=std, vectors=np.rint(z * 127 / np.abs(z).max()).astype(np.int8),
        id=m["ID"].to_numpy("U9"), name=m["NAME"].to_numpy("U20"), basin=m["data_set"].to_numpy("U4"),
        time=m["time"].dt.strftime("%Y-%m-%d %H:%M").to_numpy("U16"), vmax=m["Vmax"].to_numpy(np.float32),
        peak=m.groupby("ID")["Vmax"].transform("max").to_numpy(np.float32),
        lat=m["latitude"].to_numpy(np.float32), lon=m["lon"].to_numpy(np.float32), dv=dv[past],
    )

    want = pd.DataFrame(DEMO_STORMS, columns=["NAME", "season", "data_set"])
    found = meta.reset_index(names="row").merge(want, on=["NAME", "season", "data_set"])
    for s in set(want["NAME"]) - set(found["NAME"]):
        print("demo storm not in archive:", s)
    rows = np.sort(found["row"].to_numpy())
    with h5py.File(args.data / "Cyclone_Images.h5") as f:
        images = f["Images"][rows]
    write_archive(meta.iloc[rows].copy(), images, args.demo)
    print(found.groupby(["season", "NAME"]).size())


if __name__ == "__main__":
    main()
