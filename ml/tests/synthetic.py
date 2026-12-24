"""A tiny fake archive for tests: colder, rounder cloud tops mean stronger wind."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from chakra_ml.build_dataset import write_archive
from chakra_ml.encoding import CROP, encode
from chakra_ml.tracks import split_of

BASIN_CYCLE = ["ATLN", "EPAC", "WPAC", "NIO", "SIO", "SPAC"]


def make_archive(out: Path, storms_per_season: int = 2, fixes: int = 12, seasons=range(2018, 2024), seed: int = 0) -> Path:
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[:CROP, :CROP] - CROP // 2
    dist = np.hypot(xx, yy)
    rows, images = [], []
    for season in seasons:
        for s in range(storms_per_season):
            basin = BASIN_CYCLE[(season + s) % 6]
            sign = -1 if basin in ("SIO", "SPAC") else 1
            peak = rng.uniform(45, 150)
            for k in range(fixes):
                v = round((25 + (peak - 25) * np.sin(np.pi * k / fixes)) / 5) * 5.0
                rows.append({
                    "data_set": basin, "ID": f"XX{s + 1:02d}{season}", "NAME": f"Test{season}{s}", "SID": f"{season}{s}",
                    "season": season, "time": pd.Timestamp(season, 8, 1 + s) + pd.Timedelta(hours=6 * k),
                    "latitude": sign * (12 + 0.4 * k), "lon": 70.0 + 0.6 * k, "Vmax": v, "MSLP": 1010 - 0.7 * (v - 20),
                    "R35": v if v >= 35 else np.nan, "RMW": 25.0,
                })
                cloud = np.exp(-((dist / (20 + v / 4)) ** 2)) * v / 150
                f = np.stack([290 - 100 * cloud, 245 - 45 * cloud, 0.1 + 0.8 * cloud, 12 * cloud], -1)
                f += rng.normal(0, [2, 1, 0.02, 0.2], f.shape)
                if k % 2:
                    f[..., 2] = np.nan  # night
                images.append(encode(f.astype(np.float32)))
    meta = pd.DataFrame(rows)
    meta["split"] = split_of(meta["season"])
    write_archive(meta, np.stack(images), out)
    return out


if __name__ == "__main__":
    import sys

    make_archive(Path(sys.argv[1]), storms_per_season=12)
