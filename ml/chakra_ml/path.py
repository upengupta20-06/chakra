"""Where the storm goes next: python -m chakra_ml.path --data data/full --out models

A climatology-and-persistence model in the tradition of CLIPER: it knows only the
recent motion, position, season, basin and strength. It sees no steering winds, so
it is a baseline that operational models beat, and it is labelled that way in the app.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import keras
import numpy as np
import pandas as pd
from keras import layers

from .export import export
from .serving import PATH_LEADS, STEPS, path_features
from .tracks import sequence_index


def table(meta: pd.DataFrame):
    idx = sequence_index(meta, STEPS)
    la, lo, v = (meta[c].to_numpy(float) for c in ("latitude", "lon", "Vmax"))
    doy, basin = meta["time"].dt.day_of_year.to_numpy(), meta["data_set"].to_numpy()

    def at(a, r):
        return np.where(r < 0, np.nan, a[r])

    x = np.stack([path_features(at(la, r), at(lo, r), v[n], basin[n], doy[n]) for n, r in enumerate(idx)])
    key = {(i, t): n for n, (i, t) in enumerate(zip(meta["ID"], meta["time"]))}
    y = np.full((len(meta), len(PATH_LEADS), 2), np.nan)
    sign = np.where(la >= 0, 1.0, -1.0)
    for j, h in enumerate(PATH_LEADS):
        f = np.array([key.get((i, t + pd.Timedelta(hours=h)), -1) for i, t in zip(meta["ID"], meta["time"])])
        fla, flo = at(la, f), at(lo, f)
        y[:, j, 0] = ((flo - lo + 180) % 360 - 180) * 111.2 * np.cos(np.radians((la + fla) / 2))
        y[:, j, 1] = sign * (fla - la) * 111.2
    return x, y


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    keras.utils.set_random_seed(5)
    meta = pd.read_csv(args.data / "cyclone_metadata.csv", parse_dates=["time"], keep_default_na=False, na_values=[""])
    x, y = table(meta)
    season = meta["season"].to_numpy()
    lead6 = np.array(PATH_LEADS) / 6
    steady = x[:, None, :2] * lead6[None, :, None]  # carry on as now

    # Learn the correction to steady motion, scaled so every lead matters equally
    scale = np.nanstd((y - steady)[season <= 2019], axis=0)
    mean, std = x[season <= 2019].mean(0), x[season <= 2019].std(0) + 1e-3
    inp = keras.Input((x.shape[1],), name="motion")
    h = layers.Rescaling([float(1 / s) for s in std], [float(-m / s) for m, s in zip(mean, std)])(inp)
    for _ in range(2):
        h = layers.Dropout(0.1)(layers.Dense(96, activation="silu")(h))
    raw = layers.Dense(len(PATH_LEADS) * 2)(h)
    net = keras.Model(inp, {"correction": layers.Reshape((len(PATH_LEADS), 2), name="correction")(raw)})

    def loss(t, p):
        t = keras.ops.cast(t, "float32")
        ok = 1.0 - keras.ops.cast(keras.ops.isnan(t[..., 0]), "float32")
        t = keras.ops.where(keras.ops.isnan(t), keras.ops.zeros_like(t), t)
        return keras.ops.sum(ok * keras.ops.sqrt(keras.ops.sum((t - p) ** 2, -1) + 1e-4), -1) / (keras.ops.sum(ok, -1) + 1e-3)

    has = ~np.isnan(y[:, 0, 0])
    tr, va = has & (season <= 2019), has & (season == 2020)
    t = (y - steady) / scale
    net.compile(keras.optimizers.AdamW(1e-3, weight_decay=1e-2), loss={"correction": loss})
    net.fit(x[tr], {"correction": t[tr]}, validation_data=(x[va], {"correction": t[va]}), epochs=80, batch_size=256, verbose=0,
            callbacks=[keras.callbacks.EarlyStopping(patience=8, restore_best_weights=True),
                       keras.callbacks.ReduceLROnPlateau(patience=3, factor=0.4)])
    export(net, args.out / "path.onnx", {"motion": x[:4]})
    pred = steady + net.predict(x, batch_size=4096, verbose=0)["correction"] * scale

    dist = np.sqrt(((pred - y) ** 2).sum(-1))
    base = np.sqrt(((steady - y) ** 2).sum(-1))
    cal, te = season == 2021, season >= 2022
    leads = []
    for j, h in enumerate(PATH_LEADS):
        # Circle that held two thirds of storms in 2021, the convention forecast cones use
        r67 = float(np.nanquantile(dist[cal, j], 2 / 3))
        ok = te & ~np.isnan(dist[:, j])
        leads.append({"lead_h": h, "samples": int(ok.sum()), "error_km": round(float(dist[ok, j].mean())),
                      "persistence_km": round(float(base[ok, j].mean())), "radius_km": round(r67),
                      "inside_pct": round(100 * float(np.mean(dist[ok, j] <= r67)), 1)})
        print(leads[-1], flush=True)
    (args.out / "path.json").write_text(json.dumps({"scale_km": np.round(scale, 3).tolist(), "leads": leads}, indent=1))


if __name__ == "__main__":
    main()
