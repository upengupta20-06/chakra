"""Train both networks: python -m chakra_ml.train --data data/full --out models

Seasons are split as: train <= 2019, early stopping 2020, conformal calibration
2021, test >= 2022. The test seasons are never touched here.
"""
from __future__ import annotations

import argparse
import json
from itertools import combinations
from pathlib import Path

import keras
import numpy as np

from . import model as M
from .data import (
    forecast_table,
    intensity_targets,
    load_archive,
    make_dataset,
    pool,
    sample_weight,
)
from .encoding import CHANNELS
from .export import export
from .serving import LEADS, STEPS, Runtime, conformal_margin, sensor_key
from .tracks import sequence_index

SIZE = 64


def compile_(model: keras.Model, lr: float, steps: int) -> None:
    schedule = keras.optimizers.schedules.CosineDecay(
        lr * 0.1, max(1, steps - steps // 10), alpha=0.01, warmup_target=lr, warmup_steps=steps // 10)
    model.compile(
        keras.optimizers.AdamW(schedule, weight_decay=1e-2, clipnorm=1.0),
        loss={"vmax": M.pinball, "mslp": M.masked_huber, "r34": M.masked_huber},
        loss_weights={"vmax": 1.0, "mslp": 0.15, "r34": 0.05},
    )


class ValRMSE(keras.callbacks.Callback):
    """Keep the weights with the best validation RMSE of the median wind."""

    def __init__(self, ds, truth):
        super().__init__()
        self.ds, self.truth, self.best, self.weights = ds, truth, np.inf, None

    def on_epoch_end(self, epoch, logs=None):
        p = self.model.predict(self.ds, verbose=0)["vmax"][:, 1]
        rmse = float(np.sqrt(np.mean((p - self.truth) ** 2)))
        if rmse < self.best:
            self.best, self.weights = rmse, self.model.get_weights()
        print(f"  epoch {epoch + 1}: loss {logs['loss']:.3f}  val RMSE {rmse:.2f} kt (best {self.best:.2f})", flush=True)

    def on_train_end(self, logs=None):
        self.model.set_weights(self.weights)


def fit_intensity(model, frames, index, meta, rows, epochs, lr, batch):
    tr, va = rows["train"], rows["stop"]
    y = intensity_targets(meta)
    w = sample_weight(meta["Vmax"].to_numpy()[tr])
    ds = make_dataset(frames, index[tr], {k: v[tr] for k, v in y.items()}, w, batch, train=True)
    val = make_dataset(frames, index[va], batch=256)
    # Train on the supervised heads only; the embedding output has no target
    model = keras.Model(model.input, {k: model.output[k] for k in y})
    compile_(model, lr, epochs * (len(tr) // batch))
    cb = ValRMSE(val, meta["Vmax"].to_numpy()[va])
    model.fit(ds, epochs=epochs, verbose=0, shuffle=False, callbacks=[cb])
    return cb.best


def fit_forecast(emb, feats, dv, ri, rows, use_image, seed):
    keras.utils.set_random_seed(seed)
    tr = rows["train"][~np.isnan(dv[rows["train"], 0])]
    va = rows["stop"][~np.isnan(dv[rows["stop"], -1])]
    m = M.forecast_model(feats[tr].mean(0), feats[tr].std(0) + 1e-3, use_image)

    def bce(y, p):
        y = keras.ops.cast(y, "float32")
        ok = 1.0 - keras.ops.cast(keras.ops.isnan(y), "float32")
        y = keras.ops.where(keras.ops.isnan(y), keras.ops.zeros_like(y), y)
        p = keras.ops.clip(p, 1e-6, 1 - 1e-6)
        return -keras.ops.mean(ok * (y * keras.ops.log(p) + (1 - y) * keras.ops.log(1 - p)), axis=-1)

    m.compile(keras.optimizers.AdamW(1e-3, weight_decay=1e-2), loss={"dvmax": M.pinball, "ri": bce},
              loss_weights={"dvmax": 1.0, "ri": 4.0})

    def xy(r):
        return [emb[r], feats[r]], {"dvmax": dv[r][..., None], "ri": ri[r][:, None]}

    m.fit(*xy(tr), validation_data=xy(va), epochs=60, batch_size=256, verbose=0,
          callbacks=[keras.callbacks.EarlyStopping(patience=8, restore_best_weights=True),
                     keras.callbacks.ReduceLROnPlateau(patience=3, factor=0.4)])
    return m


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--epochs", type=int, nargs=2, default=(14, 12), help="single-frame, sequence")
    ap.add_argument("--batch", type=int, default=64)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()
    keras.utils.set_random_seed(args.seed)
    args.out.mkdir(parents=True, exist_ok=True)

    meta, images = load_archive(args.data)
    frames = pool(images, SIZE)
    del images
    season = meta["season"].to_numpy()
    rows = {k: np.flatnonzero(m) for k, m in {
        "train": season <= 2019, "stop": season == 2020, "calib": season == 2021}.items()}
    print({k: len(v) for k, v in rows.items()}, flush=True)
    seq = sequence_index(meta, STEPS)
    log: dict = {"rows": {k: int(len(v)) for k, v in rows.items()}, "seed": args.seed}

    print("single-frame CNN", flush=True)
    single = M.single_frame_model(SIZE)
    log["val_rmse_single"] = fit_intensity(single, frames, seq[:, -1:], meta, rows, args.epochs[0], 1e-3, args.batch * 2)
    single.save(args.out / "single_frame.keras")

    print("sequence model", flush=True)
    net = M.intensity_model(SIZE)
    net.get_layer("frame_encoder").set_weights(single.get_layer("frame_encoder").get_weights())
    log["val_rmse_sequence"] = fit_intensity(net, frames, seq, meta, rows, args.epochs[1], 5e-4, args.batch)
    net.save(args.out / "intensity.keras")

    rng = np.random.default_rng(0)
    x = np.stack([rng.normal(m, s, (4, STEPS, M.SIZE, M.SIZE)) for m, s in ((260, 25), (235, 12), (0.4, 0.2), (2, 2))], -1)
    x[0, ..., 2] = np.nan
    x[1, 0] = np.nan
    export(M.serving_model(net, SIZE), args.out / "intensity.onnx", {"sequence": x.astype(np.float32)})

    # Everything below uses the exported graph through the serving code path, so the
    # calibration and the forecast inputs match what the API will produce.
    rt = Runtime(args.out / "intensity.onnx")
    print("embeddings", flush=True)
    out = rt.run_index(frames, seq)
    emb = out["embedding"]
    np.save(args.out / "embeddings.npy", emb.astype(np.float16))

    print("conformal margins per sensor subset", flush=True)
    ca, y = rows["calib"], meta["Vmax"].to_numpy()
    margins = {}
    for n in range(1, 5):
        for keep in combinations(range(4), n):
            q = rt.run_index(frames, seq[ca], keep)["vmax"]
            margins[sensor_key(CHANNELS[i] for i in keep)] = round(conformal_margin(q, y[ca]), 2)
    print(margins, flush=True)

    print("forecast heads", flush=True)
    feats, dv, ri = forecast_table(meta)
    heads = {}
    for name, use_image in (("forecast", True), ("forecast_track_only", False)):
        heads[name] = fit_forecast(emb, feats, dv, ri, rows, use_image, args.seed)
        export(heads[name] if use_image else _with_unused_embedding(heads[name]), args.out / f"{name}.onnx",
               {"embedding": emb[:4].astype(np.float32), "track": feats[:4]})
    q = heads["forecast"].predict([emb[ca], feats[ca]], verbose=0)["dvmax"]
    lead_margins = [round(conformal_margin(q[ok, j], dv[ca][ok, j]), 2)
                    for j in range(len(LEADS)) for ok in [~np.isnan(dv[ca][:, j])]]

    (args.out / "calibration.json").write_text(json.dumps({
        "coverage": 0.9, "intensity_margin_kt": margins,
        "forecast_margin_kt": dict(zip(map(str, LEADS), lead_margins)),
        "ri_base_rate": round(float(np.nanmean(ri[rows["train"]])), 4),
    }, indent=2))
    (args.out / "training_log.json").write_text(json.dumps(log, indent=2))


def _with_unused_embedding(m: keras.Model) -> keras.Model:
    """Converters prune unused inputs. Add a zero-weight path so both heads share a signature."""
    emb, tab = m.inputs
    y = m.output
    zero = keras.ops.mean(emb, axis=1, keepdims=True) * 0.0
    return keras.Model([emb, tab], {"dvmax": y["dvmax"] + zero[..., None], "ri": y["ri"] + zero})


if __name__ == "__main__":
    main()
