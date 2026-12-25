"""Example images for the detection page.

python -m chakra_ml.samples --tracks ../data/full/ibtracs.csv --out ../frontend/public/samples

Scenes were chosen by what was really there, from seasons the detector never saw,
before looking at what it says about them.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import fsspec
import h5py
import numpy as np
import pandas as pd
from PIL import Image

from .satellite import GRIDSAT
from .scenes import fixes

# title, note, time, centre latitude, centre longitude, width in degrees. Storms sit off-centre on purpose.
SCENES = [
    ("Mocha", "Bay of Bengal, 13 May 2023", "2023-05-13 18:00", 16.5, 89.0, 20),
    ("Biparjoy", "Arabian Sea, 11 June 2023", "2023-06-11 12:00", 20.0, 70.5, 26),
    ("Freddy", "South Indian Ocean, 19 Feb 2023", "2023-02-19 06:00", -17.5, 62.0, 22),
    ("Milton", "Gulf of Mexico, 8 Oct 2024", "2024-10-08 06:00", 24.0, -86.5, 34),
    ("Remal", "Bay of Bengal, 26 May 2024", "2024-05-26 06:00", 19.0, 91.0, 24),
    ("Winter storm", "North Atlantic, 10 Jan 2024. Not a tropical cyclone", "2024-01-10 12:00", 41.0, -45.0, 30),
    ("Monsoon cloud", "Bay of Bengal, 20 July 2022. No cyclone", "2022-07-20 06:00", 15.0, 88.0, 26),
    ("Open ocean", "Central Pacific, 14 March 2023. No cyclone", "2023-03-14 00:00", 5.0, -150.0, 34),
]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--tracks", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    known = fixes(args.tracks)
    index = []
    for title, note, when, lat, lon, width in SCENES:
        t = pd.Timestamp(when)
        near = known[(known["time"] == t) & ((known["lat"] - lat).abs() < width / 2) & ((known["lon"] - lon).abs() < width / 2)]
        kinds = set(near["kind"])
        with fsspec.filesystem("https").open(GRIDSAT.format(t=t), block_size=2**20) as fo, h5py.File(fo) as f:
            n = round(width / 0.07)
            r, c = round((lat + 70) / 0.07) - n // 2, round((lon + 180) / 0.07) - n // 2
            d = f["irwin_cdr"]
            x = d[0, r : r + n, c : c + n].astype(np.float32)
            x[x == d.attrs["_FillValue"][0]] = np.nan
            x = x * d.attrs["scale_factor"][0] + d.attrs["add_offset"][0]
        grey = np.clip((305 - np.nan_to_num(x[::-1], nan=290)) / (305 - 190), 0, 1) * 255
        name = title.lower().replace(" ", "-") + ".jpg"
        Image.fromarray(grey.astype(np.uint8)).resize((560, 560), Image.Resampling.LANCZOS).save(args.out / name, quality=88)
        index.append({"file": name, "title": title, "note": note})
        print(title, "| in view:", "cyclone" if 1 in kinds else "ambiguous system" if kinds else "nothing on record")
    (args.out / "index.json").write_text(json.dumps(index, indent=1))


if __name__ == "__main__":
    main()
