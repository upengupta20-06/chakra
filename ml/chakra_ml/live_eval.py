"""Calibrate the live scanner on 2021 and test it on 2022-2025.

python -m chakra_ml.live_eval --tracks data/full/ibtracs.csv --models models

This runs the exact code of a live scan on past mosaics from the live feed, so the
result covers the whole chain: finding the storm, centring on it, following it
back 18 hours and reading its wind from infrared alone.
"""
from __future__ import annotations

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from . import live
from .detect import Detector
from .scenes import fixes
from .serving import Runtime, conformal_margin

HIT_KM = 300


def examine(when: datetime, det: Detector, net: Runtime, truth: pd.DataFrame) -> list[dict]:
    """One row per detection and one per missed cyclone."""
    try:
        mosaics = [live.Mosaic(when - timedelta(hours=6 * k)) for k in range(4)]
    except (FileNotFoundError, RuntimeError, OSError):
        return []
    first = live.sweep(det, mosaics[0])
    sweeps = [first, *(live.sweep(det, m, [d for d in first if d["score"] > 0.15]) for m in mosaics[1:])]
    now = truth[(truth["time"] == when) & (truth["lat"].abs() < 45)]
    real, vague = now[now["kind"] == 1].to_dict("records"), now[now["kind"] == 0].to_dict("records")
    rows, taken = [], set()
    for d in sweeps[0]:
        km = [live.distance_km(d, t) for t in real]
        k = int(np.argmin(km)) if km else -1
        row = {"when": when, "score": d["score"], "match": False, "missed": False}
        if k >= 0 and km[k] < HIT_KM and k not in taken:
            taken.add(k)
            out = live.estimate(net, d, live.history_of(d, sweeps[1:]), mosaics)
            row |= {"match": True, "km": km[k], "vmax": real[k]["Vmax"], "q": out["vmax"].tolist()}
        elif any(live.distance_km(d, t) < 450 for t in [*vague, *real]):
            continue  # a depression, remnant or a second look at the same storm: neither right nor wrong
        rows.append(row)
    rows += [{"when": when, "score": 0.0, "match": False, "missed": True, "vmax": t["Vmax"]}
             for k, t in enumerate(real) if k not in taken]
    return rows or [{"when": when, "score": 0.0, "match": False, "missed": False}]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--tracks", type=Path, required=True)
    ap.add_argument("--models", type=Path, required=True)
    ap.add_argument("--scans", type=int, nargs=2, default=(130, 260), help="calibration, test")
    args = ap.parse_args()
    det = Detector(args.models / "detector.onnx")
    net = Runtime(args.models / "intensity.onnx")
    truth = fixes(args.tracks)
    rng = np.random.default_rng(17)
    spans = {"cal": ("2021-07-14", "2021-12-31 18:00"), "test": ("2022-01-01", "2025-10-31 18:00")}
    rows = {}
    for (name, (a, b)), n in zip(spans.items(), args.scans):
        times = [pd.Timestamp(t).to_pydatetime() for t in sorted(rng.choice(pd.date_range(a, b, freq="6h"), n, replace=False))]
        with ThreadPoolExecutor(6) as pool:
            parts = list(pool.map(lambda t: examine(t, det, net, truth), times))
        rows[name] = pd.DataFrame([r for p in parts for r in p])
        print(name, len([p for p in parts if p]), "scans", len(rows[name]), "rows", flush=True)

    c = rows["cal"][~rows["cal"]["missed"] & (rows["cal"]["score"] > 0)]
    s = np.clip(c["score"], 1e-6, 1 - 1e-6)
    lr = LogisticRegression(C=100).fit(np.log(s / (1 - s)).to_numpy()[:, None], c["match"])
    slope, intercept = float(lr.coef_[0, 0]), float(lr.intercept_[0])
    got = c[c["match"]]
    margin = conformal_margin(np.array(got["q"].tolist()), got["vmax"].to_numpy())

    t = rows["test"]
    s = np.clip(t["score"], 1e-6, 1 - 1e-6)
    call = (1 / (1 + np.exp(-(slope * np.log(s / (1 - s)) + intercept))) >= 0.5) & (t["score"] > 0)
    scans = t["when"].nunique()
    known = t[t["match"] | t["missed"]]
    found = call & t["match"]
    q, v = np.array(t[found]["q"].tolist()), t[found]["vmax"].to_numpy()
    e = q[:, 1] - v
    strong = known["vmax"] >= 64
    metrics = {
        "seasons": [2022, 2025], "scans": int(scans), "cyclones": int(len(known)),
        "detected_pct": round(100 * float(call[known.index].mean()), 1),
        "detected_strong_pct": round(100 * float(call[known.index][strong].mean()), 1),
        "false_per_scan": round(float((call & ~t["match"]).sum() / scans), 2),
        "precision_pct": round(100 * float(found.sum() / max(1, call.sum())), 1),
        "median_position_error_km": round(float(t[found]["km"].median())),
        "wind_mae": round(float(np.abs(e).mean()), 1), "wind_rmse": round(float(np.sqrt(np.mean(e**2))), 1),
        "wind_bias": round(float(e.mean()), 1),
        "wind_coverage_pct": round(100 * float(np.mean((v >= q[:, 0] - margin) & (v <= q[:, 2] + margin))), 1),
    }
    out = {"slope": slope, "intercept": intercept, "wind_margin_kt": round(margin, 1), "metrics": metrics}
    (args.models / "live.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1), flush=True)


if __name__ == "__main__":
    main()
