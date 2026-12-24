"""Score the exported models on the held-out seasons (2022 onwards).

python -m chakra_ml.evaluate --data data/full --models models

Writes models/metrics.json, which the API serves as-is: no number on the
performance page is typed by hand.
"""
from __future__ import annotations

import argparse
import json
from itertools import combinations
from pathlib import Path

import keras
import numpy as np
from sklearn.metrics import roc_auc_score

from . import model as M  # noqa: F401  (registers custom layers for load_model)
from .data import forecast_table, load_archive, pool
from .encoding import CHANNELS
from .serving import LEADS, STEPS, Runtime, sensor_key
from .tracks import sequence_index

EDGES = [34, 64, 83, 96, 113, 137]
CLASSES = ["TD", "TS", "Cat 1", "Cat 2", "Cat 3", "Cat 4", "Cat 5"]
BASIN_NAMES = {"ATLN": "Atlantic", "EPAC": "Eastern Pacific", "WPAC": "Western Pacific",
               "NIO": "North Indian", "SIO": "South Indian", "SPAC": "South Pacific"}


def r(x, n=2):
    return None if x is None or not np.isfinite(x) else round(float(x), n)


def rmse(e):
    return float(np.sqrt(np.mean(np.square(e))))


def storm_bootstrap(storms, fn, n=1000, seed=0):
    """95% interval resampling whole storms: fixes of one storm are not independent."""
    rng = np.random.default_rng(seed)
    ids, inv = np.unique(storms, return_inverse=True)
    groups = [np.flatnonzero(inv == k) for k in range(len(ids))]
    vals = [fn(np.concatenate([groups[k] for k in rng.integers(0, len(ids), len(ids))])) for _ in range(n)]
    return [r(v) for v in np.percentile(vals, [2.5, 97.5])]


def regression(p, y, storms):
    e = p - y
    return {
        "mae": r(np.abs(e).mean()), "mae_ci": storm_bootstrap(storms, lambda i: np.abs(e[i]).mean()),
        "rmse": r(rmse(e)), "rmse_ci": storm_bootstrap(storms, lambda i: rmse(e[i])),
        "bias": r(e.mean()), "r2": r(1 - np.sum(e**2) / np.sum((y - y.mean()) ** 2), 4),
        "pearson_corr": r(np.corrcoef(p, y)[0, 1], 4),
        **{f"within_{k}kt_pct": r(np.mean(np.abs(e) <= k) * 100, 1) for k in (5, 10, 15, 20)},
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--models", type=Path, required=True)
    args = ap.parse_args()

    meta, images = load_archive(args.data)
    frames = pool(images, 64)
    del images
    seq = sequence_index(meta, STEPS)
    season = meta["season"].to_numpy()
    te, tr = np.flatnonzero(season >= 2022), np.flatnonzero(season <= 2019)
    y = meta["Vmax"].to_numpy(float)[te]
    storms = meta["ID"].to_numpy()[te]
    basin = meta["data_set"].to_numpy()[te]
    cal = json.loads((args.models / "calibration.json").read_text())
    rt = Runtime(args.models / "intensity.onnx")

    # ---- intensity, for every combination of working sensors ----
    subsets, full = [], None
    for n in (4, 3, 2, 1):
        for keep in combinations(range(4), n):
            key = sensor_key(CHANNELS[i] for i in keep)
            out = rt.run_index(frames, seq[te], keep)
            q, m = out["vmax"], cal["intensity_margin_kt"][key]
            lo, hi = q[:, 0] - m, q[:, 2] + m
            e = q[:, 1] - y
            subsets.append({
                "sensors": key, "mae": r(np.abs(e).mean()), "rmse": r(rmse(e)), "bias": r(e.mean()),
                "coverage_pct": r(np.mean((y >= lo) & (y <= hi)) * 100, 1), "mean_width_kt": r((hi - lo).mean(), 1),
            })
            print(subsets[-1], flush=True)
            if n == 4:
                full = out
    p = full["vmax"][:, 1].astype(float)
    err = p - y
    metrics = regression(p, y, storms)
    ca, cp = np.digitize(y, EDGES), np.digitize(p, EDGES)
    metrics["exact_class_accuracy_pct"] = r(np.mean(ca == cp) * 100, 1)
    metrics["within_1class_accuracy_pct"] = r(np.mean(np.abs(ca - cp) <= 1) * 100, 1)
    metrics["interval_coverage_pct"] = subsets[0]["coverage_pct"]
    metrics["interval_width_kt"] = subsets[0]["mean_width_kt"]
    conf = np.zeros((7, 7), int)
    np.add.at(conf, (ca, cp), 1)

    # ---- what each design choice buys ----
    y_tr = meta["Vmax"].to_numpy(float)[tr]
    single = keras.models.load_model(args.models / "single_frame.keras", compile=False)
    # Same four-turn averaging as the full model, so the comparison is only about the extra frames
    now = frames[te].astype(np.float32)
    turns = [single.predict(np.rot90(now, k, axes=(1, 2)), batch_size=256, verbose=0)["vmax"][:, 1] for k in range(4)]
    ps = np.mean(turns, axis=0).astype(float)
    ablation = [
        {"model": "Climatology (training mean)", **regression(np.full_like(y, y_tr.mean()), y, storms)},
        {"model": "Single-frame CNN", **regression(ps, y, storms)},
        {"model": "Chakra: 4-frame CNN + transformer", **metrics},
    ]
    ablation = [{k: a[k] for k in ("model", "mae", "mae_ci", "rmse", "rmse_ci")} for a in ablation]
    # Blank early frames reveal that a storm has only just been named, which hints that it
    # is weak. Scoring fixes with all four frames shows the gain is not just that hint.
    has_all = (seq[te] >= 0).all(axis=1)
    full_history = {
        "samples": int(has_all.sum()), "rmse_single": r(rmse((ps - y)[has_all])),
        "rmse_chakra": r(rmse(err[has_all])), "rmse_ci": storm_bootstrap(storms[has_all], lambda i: rmse(err[has_all][i])),
    }
    print("full history", full_history, flush=True)
    extra = {}
    for k, col in (("mslp", "MSLP"), ("r34", "R35")):
        t = meta[col].to_numpy(float)[te]
        ok = np.isfinite(t)
        extra[k] = {"mae": r(np.abs(full[k][ok, 0] - t[ok]).mean()), "samples": int(ok.sum())}

    # ---- forecasts against the baselines they must beat ----
    feats, dv, ri = forecast_table(meta)
    emb = full["embedding"]
    fc = Runtime(args.models / "forecast.onnx").run(embedding=emb, track=feats[te])
    fc0 = Runtime(args.models / "forecast_track_only.onnx").run(embedding=emb, track=feats[te])
    d6 = feats[te][:, 1]
    leads = []
    for j, h in enumerate(LEADS):
        ok = np.isfinite(dv[te][:, j])
        t, s = dv[te][ok, j], storms[ok]
        m = cal["forecast_margin_kt"][str(h)]
        q = fc["dvmax"][ok, j]
        cand = {"persistence": 0 * t, "trend": np.clip(d6[ok], -20, 20) * h / 6 * 0.5,
                "track_only": fc0["dvmax"][ok, j, 1], "chakra": q[:, 1]}
        mae = {k: np.abs(v - t) for k, v in cand.items()}

        def skill(i, a=mae["chakra"], b=mae["persistence"]):
            return (1 - a[i].mean() / b[i].mean()) * 100

        leads.append({
            "lead_h": h, "samples": int(ok.sum()), **{f"mae_{k}": r(v.mean()) for k, v in mae.items()},
            "skill_vs_persistence_pct": r(skill(slice(None)), 1),
            "skill_ci": storm_bootstrap(s, skill),
            "coverage_pct": r(np.mean((t >= q[:, 0] - m) & (t <= q[:, 2] + m)) * 100, 1),
        })
        print(leads[-1], flush=True)

    ok = np.isfinite(ri[te])
    o, base = ri[te][ok], cal["ri_base_rate"]

    def ri_scores(prob):
        bs, ref = np.mean((prob - o) ** 2), np.mean((base - o) ** 2)
        return {"auc": r(roc_auc_score(o, prob), 3), "brier": r(bs, 4), "brier_skill_pct": r((1 - bs / ref) * 100, 1)}

    pr = fc["ri"][ok, 0].astype(float)
    rel = []
    for lo, hi in zip([0, .02, .05, .1, .2, .3, .45], [.02, .05, .1, .2, .3, .45, 1.01]):
        b = (pr >= lo) & (pr < hi)
        if b.sum() >= 20:
            rel.append({"forecast": r(pr[b].mean(), 3), "observed": r(o[b].mean(), 3), "count": int(b.sum())})

    pick = np.random.default_rng(0).permutation(len(y))[:600]
    hist, edges = np.histogram(np.clip(err, -40, 40), bins=16, range=(-40, 40))
    result = {
        "source": "[HELD-OUT SEASONS]",
        "test_seasons": [int(season[te].min()), int(season[te].max())],
        "evaluation_samples": int(len(te)), "evaluation_storms": int(len(np.unique(storms))),
        "training_samples": int(len(tr)), "training_seasons": [int(season[tr].min()), 2019],
        "metrics": metrics, "structure": extra, "ablation": ablation, "full_history": full_history,
        "scatter_data": [{"actual": y[i], "predicted": r(p[i], 1)} for i in pick],
        "residual_distribution": [
            {"bin": f"{a:.0f} to {b:.0f}", "midpoint": (a + b) / 2, "count": int(c)}
            for a, b, c in zip(edges[:-1], edges[1:], hist)],
        "mae_by_intensity": [
            {"category": c, "mae": r(np.abs(err[ca == k]).mean()), "bias": r(err[ca == k].mean()), "count": int((ca == k).sum())}
            for k, c in enumerate(CLASSES) if (ca == k).any()],
        "confusion_matrix": {"classes": CLASSES, "matrix": conf.tolist()},
        "performance_by_basin": [
            {"basin": b, "basin_name": BASIN_NAMES[b], "samples": int((basin == b).sum()),
             "mae": r(np.abs(err[basin == b]).mean()), "rmse": r(rmse(err[basin == b]))} for b in sorted(set(basin))],
        "sensor_subsets": subsets,
        "forecast": {"leads": leads, "ri": {**ri_scores(pr), "track_only": ri_scores(fc0["ri"][ok, 0].astype(float)),
                                            "events": int(o.sum()), "samples": int(ok.sum()), "base_rate": base,
                                            "reliability": rel}},
    }
    (args.models / "metrics.json").write_text(json.dumps(result, indent=1))
    print(json.dumps({"metrics": metrics, "ablation": ablation, "ri": result["forecast"]["ri"]}, indent=1))


if __name__ == "__main__":
    main()
