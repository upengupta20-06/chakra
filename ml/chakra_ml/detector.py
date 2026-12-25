"""Train and test the cyclone detector: python -m chakra_ml.detector --data data/full --out models

A small centre-point detector (Zhou et al., 2019). Scenes are cut from global
infrared frames at random places and zooms: about half hold a cyclone, the rest
are ordinary weather, including mid-latitude storms and thunderstorm clusters.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import keras
import numpy as np
import pandas as pd
import tensorflow as tf
from keras import layers, ops
from PIL import Image
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score

from .detect import STRIDE, Detector, normalise
from .encoding import MISSING
from .export import export
from .scenes import COLS, DEG, LAT0, LON0, ROWS

SIDE = 128
GRID = SIDE // STRIDE
WIDTHS = (8.0, 50.0)  # scene width in degrees: a close-up to an ocean basin


class Scenes:
    """Random scenes with targets from the global frames of one split."""

    def __init__(self, root: Path, split: str):
        meta = pd.read_csv(root / "scenes.csv", parse_dates=["time"])
        fx = pd.read_csv(root / "scenes_fixes.csv", parse_dates=["time"])
        self.frames = np.load(root / "scenes.npy", mmap_mode="r")
        self.rows = np.flatnonzero((meta["split"] == split) & meta["ok"])
        self.times = meta["time"].to_numpy()
        self.by_row = {n: fx[fx["time"] == self.times[n]].reset_index(drop=True) for n in self.rows}
        self.storms = [(n, k) for n in self.rows for k in np.flatnonzero(
            (self.by_row[n]["kind"] == 1) & (self.by_row[n]["lat"].abs() < 42))]

    def cut(self, n: int, lat: float, lon: float, width: float):
        """Scene centred at lat/lon. Returns grey (SIDE, SIDE), north up, and systems as (x, y, half, kind, vmax) in pixels."""
        w = width / DEG
        cx, cy = (lon - LON0) / DEG, (lat - LAT0) / DEG
        cy = np.clip(cy, w / 2, ROWS - w / 2)
        left, low = cx - w / 2, cy - w / 2
        cols = np.arange(int(np.floor(left)), int(np.ceil(left + w)) + 1)
        r0, r1 = max(0, int(np.floor(low))), min(ROWS, int(np.ceil(low + w)) + 1)
        img = np.asarray(self.frames[n, r0:r1])[:, cols % COLS].astype(np.float32)
        img[img == MISSING] = np.nan
        img = np.where(np.isfinite(img), 254 - img, np.nan)  # cold is bright
        img = np.nan_to_num(img, nan=float(np.nanmedian(img)) if np.isfinite(img).any() else 0.0)
        img = np.asarray(Image.fromarray(img[::-1], "F").resize(
            (SIDE, SIDE), Image.Resampling.BILINEAR,
            box=(left - cols[0], max(0.0, r1 - (low + w)), left - cols[0] + w, min(float(len(img)), r1 - low))))
        f = self.by_row[n]
        dx = ((f["lon"].to_numpy() - lon + 180) % 360 - 180) / DEG
        x = (dx + w / 2) * SIDE / w
        y = SIDE - ((f["lat"].to_numpy() - LAT0) / DEG - low) * SIDE / w
        half = f["half"].to_numpy() / DEG * SIDE / w
        keep = (x > 0) & (x < SIDE) & (y > 0) & (y < SIDE)
        return img, np.stack([x, y, half, f["kind"].to_numpy(float), f["Vmax"].to_numpy(float)], 1)[keep]

    def sample(self, rng, want_storm: bool, width: float | None = None):
        width = width or float(np.exp(rng.uniform(*np.log(WIDTHS))))
        if want_storm:
            n, k = self.storms[rng.integers(len(self.storms))]
            f = self.by_row[n].iloc[k]
            off = rng.uniform(-0.42, 0.42, 2) * width
            return self.cut(n, f["lat"] + off[0], f["lon"] + off[1], width)
        n = self.rows[rng.integers(len(self.rows))]
        return self.cut(n, rng.uniform(-42, 42), rng.uniform(-180, 180), width)


def distort(x: np.ndarray, rng) -> np.ndarray:
    """What happens to satellite pictures before someone uploads them."""
    lo, hi = np.percentile(x, [1, 99])
    x = np.clip((x - lo) / max(hi - lo, 1e-3), 0, 1)
    x = x ** np.exp(rng.normal(0, 0.35))
    if rng.random() < 0.25:  # brightness of a colour-enhanced image: no longer monotonic for cold cloud
        knots = np.array([0, 0.45, 0.6, 0.7, 0.8, 0.9, 1.0])
        x = np.interp(x, knots, np.concatenate([[0, rng.uniform(0.3, 0.6)], rng.uniform(0.15, 1.0, 5)]))
    if rng.random() < 0.3:  # coastlines and grid lines
        for _ in range(rng.integers(1, 5)):
            level = rng.choice([0.0, 1.0, rng.random()])
            if rng.random() < 0.5:
                i = rng.integers(SIDE)
                x[(i, slice(None)) if rng.random() < 0.5 else (slice(None), i)] = level
            else:
                p = np.clip(np.cumsum(rng.normal(0, 1.2, (160, 2)), 0) + rng.uniform(0, SIDE, 2), 0, SIDE - 1).astype(int)
                x[p[:, 0], p[:, 1]] = level
    if rng.random() < 0.2:  # caption bar or border
        k, level = rng.integers(4, 16), rng.choice([0.0, 1.0])
        side = rng.integers(4)
        x = np.rot90(x, side).copy()
        x[:k] = level
        x = np.rot90(x, -side).copy()
    if rng.random() < 0.3:
        x = x + rng.normal(0, rng.uniform(0.01, 0.06), x.shape)
    return x


def targets(systems: np.ndarray):
    """CenterNet targets: peak map, weight map, box (dy, dx, log half) and where the box counts."""
    heat, weight = np.zeros((GRID, GRID), np.float32), np.ones((GRID, GRID), np.float32)
    box, at = np.zeros((GRID, GRID, 3), np.float32), np.zeros((GRID, GRID), np.float32)
    yy, xx = np.mgrid[:GRID, :GRID] + 0.5
    for x, y, half, kind, _ in systems[np.argsort(systems[:, 3])]:
        gx, gy, gh = x / STRIDE, y / STRIDE, half / STRIDE
        if kind == 0:  # neither rewarded nor punished
            weight[np.hypot(xx - gx, yy - gy) < max(1.5, gh)] = 0
            continue
        r, c = min(GRID - 1, int(gy)), min(GRID - 1, int(gx))
        s = np.clip(gh / 3, 0.6, 2.5)
        blob = np.exp(-((xx - c - 0.5) ** 2 + (yy - r - 0.5) ** 2) / (2 * s**2))
        heat = np.maximum(heat, blob.astype(np.float32))
        weight[r, c] = 1
        box[r, c], at[r, c] = (gy - r - 0.5, gx - c - 0.5, np.log(max(gh, 0.3))), 1
    return heat, weight, box, at


def build() -> keras.Model:
    def conv(x, f, s=1):
        x = layers.Conv2D(f, 3, strides=s, padding="same", use_bias=False)(x)
        return layers.Activation("relu")(layers.BatchNormalization()(x))

    def res(x, f, s):
        y = conv(x, f, s)
        z = layers.BatchNormalization()(layers.Conv2D(f, 3, padding="same", use_bias=False)(y))
        return layers.Activation("relu")(layers.Add()([y, z]))

    inp = keras.Input((None, None, 1), name="scene")
    x = conv(inp, 24, 2)
    x = res(x, 40, 2)
    c3 = res(x, 64, 2)
    c4 = res(c3, 96, 2)
    c5 = res(c4, 128, 2)
    up = layers.UpSampling2D(2)(conv(c5, 96))
    up = conv(layers.Add()([up, c4]), 64)
    x = conv(layers.Add()([layers.UpSampling2D(2)(up), c3]), 64)
    heat = layers.Conv2D(1, 1, activation="sigmoid", bias_initializer=keras.initializers.Constant(-4.0), name="heat")(x)
    box = layers.Conv2D(3, 1, name="box")(conv(x, 48))
    return keras.Model(inp, {"heat": heat, "box": box}, name="chakra_detector")


def heat_loss(y, p):
    t, w = y[..., :1], y[..., 1:2]
    p = ops.clip(p, 1e-5, 1 - 1e-5)
    pos = ops.cast(t > 0.999, "float32")
    loss = -(pos * (1 - p) ** 2 * ops.log(p) + (1 - pos) * (1 - t) ** 4 * p**2 * ops.log(1 - p)) * w
    return ops.sum(loss, axis=(1, 2, 3)) / (1 + ops.sum(pos, axis=(1, 2, 3)))


def box_loss(y, p):
    at = y[..., 3:]
    return ops.sum(at * ops.abs(y[..., :3] - p), axis=(1, 2, 3)) / (1 + ops.sum(at, axis=(1, 2, 3)))


def stream(src: Scenes, batch: int, steps: int):
    def one(i):
        rng = np.random.default_rng((int(i), 5))
        img, sysm = src.sample(rng, rng.random() < 0.5)
        img = distort(img, rng)
        if rng.random() < 0.5:  # an east-west mirror swaps hemispheres, which the detector must not care about
            img, sysm = img[:, ::-1], sysm * [-1, 1, 1, 1, 1] + [SIDE, 0, 0, 0, 0]
        if rng.random() < 0.5:
            img, sysm = img[::-1], sysm * [1, -1, 1, 1, 1] + [0, SIDE, 0, 0, 0]
        heat, weight, box, at = targets(sysm)
        return (normalise(img)[..., None].astype(np.float32), np.stack([heat, weight], -1),
                np.concatenate([box, at[..., None]], -1).astype(np.float32))

    def load(i):
        x, h, b = tf.numpy_function(one, [i], (tf.float32, tf.float32, tf.float32))
        return (tf.ensure_shape(x, (SIDE, SIDE, 1)),
                {"heat": tf.ensure_shape(h, (GRID, GRID, 2)), "box": tf.ensure_shape(b, (GRID, GRID, 4))})

    return tf.data.Dataset.range(batch * steps).map(load, 4).batch(batch).prefetch(4)


def fixed_scenes(src: Scenes, n: int, seed: int):
    """An unchanging test: half the scenes are placed on a cyclone, half anywhere."""
    rng = np.random.default_rng(seed)
    out = []
    for i in range(n):
        width = float(np.exp(rng.uniform(*np.log(WIDTHS))))
        img, sysm = src.sample(rng, i % 2 == 0, width)
        real = sysm[sysm[:, 3] == 1]
        if not len(real) and len(sysm):
            continue  # only an ambiguous system in view: no right answer
        out.append((img, real, width))
    return out


def judge(det: Detector, scenes, sides=(128, 192)):
    rows = []
    for img, real, width in scenes:
        d = det.find(img, sides)
        top = d[0] if d else {"score": 0.0, "x": -1e9, "y": -1e9, "half": 1}
        km = width * 111.2 / SIDE
        dist = np.hypot(real[:, 0] - top["x"], real[:, 1] - top["y"]) * km if len(real) else np.array([np.inf])
        k = int(dist.argmin())
        rows.append({"truth": bool(len(real)), "score": top["score"], "km": float(dist[k]), "width": width,
                     "vmax": float(real[:, 4].max()) if len(real) else np.nan})
    return pd.DataFrame(rows)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--epochs", type=int, default=16)
    ap.add_argument("--steps", type=int, default=400)
    ap.add_argument("--batch", type=int, default=64)
    args = ap.parse_args()
    keras.utils.set_random_seed(3)

    train, val = Scenes(args.data, "train"), Scenes(args.data, "val")
    print(f"{len(train.rows)} frames, {len(train.storms)} cyclone fixes", flush=True)
    vs = fixed_scenes(val, 800, 1)
    vx = np.stack([normalise(s[0]) for s in vs])[..., None]
    vt = np.array([len(s[1]) > 0 for s in vs])
    net = build()
    print(net.count_params(), "parameters", flush=True)
    total = args.epochs * args.steps
    sched = keras.optimizers.schedules.CosineDecay(1e-4, total - 400, alpha=0.01, warmup_target=2e-3, warmup_steps=400)
    net.compile(keras.optimizers.AdamW(sched, weight_decay=1e-2, clipnorm=5.0), loss={"heat": heat_loss, "box": box_loss},
                loss_weights={"heat": 1.0, "box": 0.5})
    best = {"auc": 0.0, "w": None}

    def check(epoch, logs):
        auc = roc_auc_score(vt, net.predict(vx, batch_size=128, verbose=0)["heat"].max(axis=(1, 2, 3)))
        if auc > best["auc"]:
            best.update(auc=auc, w=net.get_weights())
        print(f"  epoch {epoch + 1}: loss {logs['loss']:.3f}  val AUC {auc:.4f}", flush=True)

    ds = stream(train, args.batch, total)
    net.fit(ds.repeat(), epochs=args.epochs, steps_per_epoch=args.steps, verbose=0,
            callbacks=[keras.callbacks.LambdaCallback(on_epoch_end=check)])
    net.set_weights(best["w"])
    net.save(args.out / "detector.keras")
    export(net, args.out / "detector.onnx", {"scene": vx[:4].astype(np.float32)})
    assess(args.data, args.out)


def assess(data: Path, out: Path) -> None:
    det = Detector(out / "detector.onnx")
    # Calibrate confidence and pick the operating point on 2020-2021 only
    v = judge(det, fixed_scenes(Scenes(data, "val"), 2400, 21))
    s = np.clip(v["score"], 1e-6, 1 - 1e-6)
    lr = LogisticRegression(C=100).fit(np.log(s / (1 - s)).to_numpy()[:, None], v["truth"])
    det.cal = {"slope": float(lr.coef_[0, 0]), "intercept": float(lr.intercept_[0])}

    t = judge(det, fixed_scenes(Scenes(data, "test"), 4000, 22))
    p = det.confidence(t["score"].to_numpy())
    yes, call = t["truth"].to_numpy(), p >= 0.5
    hit = call & yes
    cat = pd.cut(t["vmax"], [33, 63, 95, 200], labels=["Tropical storm", "Category 1 to 2", "Category 3 to 5"])
    size = pd.cut(t["width"], [0, 15, 28, 60], labels=["Close-up, under 1,650 km", "Regional, to 3,100 km", "Basin, to 5,500 km"])
    bins = np.linspace(0, 1, 11)
    res = {
        "test_seasons": [2022, 2025], "scenes": int(len(t)), "with_cyclone": int(yes.sum()),
        "auc": round(float(roc_auc_score(yes, p)), 4), "average_precision": round(float(average_precision_score(yes, p)), 4),
        "accuracy_pct": round(100 * float(np.mean(call == yes)), 1),
        "detection_rate_pct": round(100 * float(np.mean(call[yes])), 1),
        "false_alarm_pct": round(100 * float(np.mean(call[~yes])), 1),
        "median_position_error_km": round(float(t["km"][hit].median())),
        "by_strength": [{"group": str(g), "scenes": int(len(i)), "detected_pct": round(100 * float(call[i].mean()), 1)}
                        for g, i in t[yes].groupby(cat[yes], observed=True).groups.items()],
        "by_zoom": [{"group": str(g), "scenes": int(len(i)), "accuracy_pct": round(100 * float((call == yes)[i].mean()), 1),
                     "median_position_error_km": round(float(t["km"][i][hit[i]].median()))}
                    for g, i in t.groupby(size, observed=True).groups.items()],
        "confidence_histogram": [{"from": round(float(a), 1), "to": round(float(b), 1),
                                  "cyclone": int((yes & (p >= a) & (p < b + (b == 1))).sum()),
                                  "none": int((~yes & (p >= a) & (p < b + (b == 1))).sum())} for a, b in zip(bins, bins[1:])],
    }
    (out / "detector.json").write_text(json.dumps({"calibration": det.cal, "metrics": res}, indent=1))
    print(json.dumps(res, indent=1), flush=True)


if __name__ == "__main__":
    main()
