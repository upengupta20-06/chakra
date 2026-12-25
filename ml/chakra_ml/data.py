"""Arrays and tf.data pipelines shared by training and evaluation."""
from __future__ import annotations

from pathlib import Path

import h5py
import numpy as np
import pandas as pd
import tensorflow as tf

from .encoding import decode
from .serving import LEADS, STEPS, track_features
from .tracks import sequence_index


def load_archive(root: Path) -> tuple[pd.DataFrame, np.ndarray]:
    meta = pd.read_csv(root / "cyclone_metadata.csv", parse_dates=["time"], keep_default_na=False, na_values=[""])
    with h5py.File(root / "Cyclone_Images.h5") as f:
        images = f["Images"][:]
    # Southern storms spin the other way. Mirroring them lets one model learn from all
    # basins. The same flip is applied when serving.
    south = meta["latitude"].to_numpy() < 0
    images[south] = images[south][:, ::-1]
    return meta, images


def pool(codes: np.ndarray, size: int) -> np.ndarray:
    """uint8 crops -> float16 physical units at the training resolution."""
    k = codes.shape[1] // size
    out = np.empty((len(codes), size, size, 4), np.float16)
    for i in range(0, len(codes), 512):
        x = decode(codes[i : i + 512])
        out[i : i + 512] = x.reshape(-1, size, k, size, k, 4).mean(axis=(2, 4))
    return out


def sample_weight(vmax: np.ndarray) -> np.ndarray:
    """Major storms are rare but matter most: weight by inverse root frequency."""
    bins = np.digitize(vmax, [34, 64, 96, 113, 137])
    w = 1.0 / np.sqrt(np.bincount(bins, minlength=6)[bins])
    return (w / w.mean()).astype(np.float32)


@tf.function
def _augment(x):
    """Random rotation and small recentring, shared by every frame of a sequence."""
    a = tf.random.uniform([], 0, 2 * np.pi)
    n = tf.cast(tf.shape(x)[1], tf.float32)
    c, s, m = tf.cos(a), tf.sin(a), (n - 1) / 2
    shift = tf.random.normal([2], 0.0, 0.8)  # ~12 km: best-track positions are not exact
    t = [c, -s, m - c * m + s * m + shift[0], s, c, m - s * m - c * m + shift[1], 0.0, 0.0]
    return tf.raw_ops.ImageProjectiveTransformV3(
        images=x, transforms=[t], output_shape=tf.shape(x)[1:3], fill_value=0.0,
        interpolation="NEAREST", fill_mode="REFLECT",
    )


@tf.function
def _drop_sensors(x):
    """Blank whole sensors at random so an outage is something the model has seen."""
    keep = tf.random.uniform([4]) > [0.10, 0.25, 0.25, 0.25]
    keep = tf.cond(tf.reduce_any(keep), lambda: keep, lambda: tf.constant([True, False, False, False]))
    x = tf.where(keep, x, np.nan)
    # Independently lose one past frame now and then
    lose = tf.logical_and(tf.random.uniform([tf.shape(x)[0]]) < 0.08, tf.range(tf.shape(x)[0]) < tf.shape(x)[0] - 1)
    return tf.where(lose[:, None, None, None], np.nan, x)


def make_dataset(frames, index, targets=None, weight=None, batch=64, train=False, seed=0):
    """frames: (N,S,S,4) float16. index: (M, T) rows into frames, -1 for absent."""
    size = frames.shape[1]
    steps = index.shape[1]

    def fetch(i):
        rows = index[i]
        x = frames[rows].astype(np.float32)
        x[rows < 0] = np.nan
        return x

    ds = tf.data.Dataset.range(len(index))
    if train:
        ds = ds.shuffle(len(index), seed=seed)

    def load(i):
        x = tf.numpy_function(fetch, [i], tf.float32)
        x = tf.ensure_shape(x, (steps, size, size, 4))
        if train:
            x = _drop_sensors(_augment(x))
        return x if steps > 1 else x[0]

    if targets is None:
        return ds.map(load, tf.data.AUTOTUNE).batch(batch).prefetch(2)
    y = {k: tf.constant(v, tf.float32) for k, v in targets.items()}
    w = tf.constant(weight if weight is not None else np.ones(len(index), np.float32))
    ds = ds.map(lambda i: (load(i), {k: v[i] for k, v in y.items()}, {k: w[i] for k in y}), tf.data.AUTOTUNE)
    return ds.batch(batch, drop_remainder=train).prefetch(2)


def intensity_targets(meta: pd.DataFrame) -> dict[str, np.ndarray]:
    return {
        "vmax": meta[["Vmax"]].to_numpy(np.float32),
        "mslp": meta[["MSLP"]].to_numpy(np.float32),
        "r34": meta[["R35"]].to_numpy(np.float32),
    }


def forecast_table(meta: pd.DataFrame):
    """Track features, Vmax change at each lead (NaN once the storm is gone), RI flag."""
    idx = sequence_index(meta, STEPS)
    v, p = meta["Vmax"].to_numpy(float), meta["MSLP"].to_numpy(float)
    la, lo = meta["latitude"].to_numpy(float), meta["lon"].to_numpy(float)
    doy, basin = meta["time"].dt.day_of_year.to_numpy(), meta["data_set"].to_numpy()

    def at(a, rows):
        return np.where(rows < 0, np.nan, a[rows])

    feats = np.stack([
        track_features(at(v, r), at(p, r), at(la, r), at(lo, r), basin[n], doy[n]) for n, r in enumerate(idx)
    ])
    key = {(i, t): n for n, (i, t) in enumerate(zip(meta["ID"], meta["time"]))}
    dv = np.full((len(meta), len(LEADS)), np.nan, np.float32)
    for j, h in enumerate(LEADS):
        fut = np.array([key.get((i, t + pd.Timedelta(hours=h)), -1) for i, t in zip(meta["ID"], meta["time"])])
        dv[:, j] = at(v, fut) - v
    ri = np.where(np.isnan(dv[:, -1]), np.nan, dv[:, -1] >= 30).astype(np.float32)
    return feats, dv, ri
