"""The two Chakra networks.

intensity: 4 frames x 128 x 128 x 4 sensors -> current Vmax quantiles, MSLP, R34, embedding
forecast:  embedding + recent track history  -> Vmax change quantiles to +24 h, RI probability

Both take physical units. Normalisation and missing-data handling live inside the
graphs, so the exported ONNX files cannot be fed inconsistently by a caller.
"""
from __future__ import annotations

import keras
from keras import layers, ops

from .serving import FORECAST_FEATURES, LEADS, STEPS

SIZE = 128
QUANTILES = (0.05, 0.5, 0.95)
EMBED = 64

_CENTRE = [250.0, 235.0, 0.35, 1.0]
_SPREAD = [35.0, 18.0, 0.30, 1.0]


@keras.saving.register_keras_serializable("chakra")
class Normalise(layers.Layer):
    """Physical units -> roughly unit scale, NaN -> 0, plus a per-sensor availability flag."""

    def call(self, x):
        # Rain rate is heavy-tailed: compress before scaling
        rain = ops.sqrt(ops.maximum(x[..., 3:], 0.0))
        x = ops.concatenate([x[..., :3], rain], axis=-1)
        missing = ops.isnan(x)
        z = (ops.where(missing, ops.zeros_like(x), x) - ops.array(_CENTRE)) / ops.array(_SPREAD)
        z = ops.where(missing, ops.zeros_like(z), z)
        seen = ops.mean(1.0 - ops.cast(missing, "float32"), axis=(-3, -2))
        return z, seen

    def compute_output_shape(self, s):
        return s, (*s[:-3], s[-1])


@keras.saving.register_keras_serializable("chakra")
class TimeEmbedding(layers.Layer):
    def build(self, shape):
        self.table = self.add_weight(shape=(1, shape[1], shape[2]), initializer="random_normal", name="table")

    def call(self, x):
        return x + self.table


@keras.saving.register_keras_serializable("chakra")
class OrderedQuantiles(layers.Layer):
    """(low gap, median, high gap) -> quantiles that can never cross."""

    def call(self, x):
        lo, mid, hi = x[..., 0:1], x[..., 1:2], x[..., 2:3]
        return ops.concatenate([mid - ops.softplus(lo), mid, mid + ops.softplus(hi)], axis=-1)


def _block(x, filters, stride):
    skip = x
    x = layers.Conv2D(filters, 3, strides=stride, padding="same", use_bias=False)(x)
    x = layers.BatchNormalization()(x)
    x = layers.Activation("relu")(x)
    x = layers.Conv2D(filters, 3, padding="same", use_bias=False)(x)
    x = layers.BatchNormalization()(x)
    if stride != 1 or skip.shape[-1] != filters:
        skip = layers.AveragePooling2D(stride, padding="same")(skip) if stride != 1 else skip
        skip = layers.Conv2D(filters, 1, use_bias=False)(skip)
        skip = layers.BatchNormalization()(skip)
    return layers.Activation("relu")(layers.Add()([x, skip]))


def frame_encoder(size: int, width: int = 32) -> keras.Model:
    """One normalised frame -> one token. Pools the inner core separately from the
    full scene, because peak wind is set within ~150 km of the centre."""
    x = inp = keras.Input((size, size, 4))
    x = layers.Conv2D(width, 3, padding="same", use_bias=False)(x)
    x = layers.BatchNormalization()(x)
    x = layers.Activation("relu")(x)
    for mult in (1, 2, 4, 4):
        x = _block(x, width * mult, 2)
    k = x.shape[1] // 4
    core = layers.Cropping2D(k)(x)
    x = layers.Concatenate()([
        layers.GlobalAveragePooling2D()(x), layers.GlobalAveragePooling2D()(core), layers.GlobalMaxPooling2D()(core),
    ])
    return keras.Model(inp, layers.Dense(128, activation="relu")(x), name="frame_encoder")


def _heads(z):
    # Offsets start the outputs at a typical storm, in knots / hPa / nautical miles
    v = OrderedQuantiles()(layers.Dense(3)(z))
    p = layers.Dense(1)(z)
    r = layers.Dense(1)(z)
    return {
        "vmax": layers.Rescaling(25.0, 55.0, name="vmax")(v),
        "mslp": layers.Rescaling(20.0, 985.0, name="mslp")(p),
        "r34": layers.Rescaling(50.0, 60.0, name="r34")(r),
    }


def single_frame_model(size: int = 64) -> keras.Model:
    """Encoder pre-training, and the ablation that shows what the sequence adds."""
    inp = keras.Input((size, size, 4), name="frame")
    z, seen = Normalise()(inp)
    t = layers.Concatenate()([frame_encoder(size)(z), seen])
    z = layers.Dense(EMBED, activation="relu")(layers.Dropout(0.3)(t))
    return keras.Model(inp, _heads(z), name="single_frame")


def intensity_model(size: int = 64) -> keras.Model:
    """CNN tokens per frame, mixed over time by a small transformer."""
    inp = keras.Input((STEPS, size, size, 4), name="sequence")
    z, seen = Normalise()(inp)
    # Folding time into the batch keeps the encoder a plain CNN and exports cleanly
    tok = ops.reshape(z, (-1, size, size, 4))
    tok = frame_encoder(size)(tok)
    tok = ops.reshape(tok, (-1, STEPS, 128))
    tok = layers.Dense(96)(layers.Concatenate()([tok, seen]))
    tok = TimeEmbedding()(tok)
    for _ in range(2):
        a = layers.LayerNormalization()(tok)
        a = layers.MultiHeadAttention(4, 24, dropout=0.1)(a, a)
        tok = layers.Add()([tok, a])
        f = layers.LayerNormalization()(tok)
        f = layers.Dense(96)(layers.Dropout(0.1)(layers.Dense(192, activation="silu")(f)))
        tok = layers.Add()([tok, f])
    tok = layers.LayerNormalization()(tok)
    z = layers.Concatenate()([tok[:, -1], ops.mean(tok, axis=1)])
    z = layers.Dense(EMBED, activation="tanh", name="embedding")(layers.Dropout(0.3)(z))
    return keras.Model(inp, {**_heads(z), "embedding": z}, name="intensity")


def serving_model(trained: keras.Model, size: int) -> keras.Model:
    """Accept the archive's 128 px crops and pool to the training resolution."""
    k = SIZE // size
    inp = keras.Input((STEPS, SIZE, SIZE, 4), name="sequence")
    x = ops.reshape(inp, (-1, STEPS, size, k, size, k, 4))
    return keras.Model(inp, trained(ops.mean(x, axis=(3, 5))), name="chakra_intensity")


def forecast_model(mean, std, use_image: bool = True) -> keras.Model:
    """Quantiles of the wind change at each lead time, and the chance of rapid intensification."""
    emb = keras.Input((EMBED,), name="embedding")
    tab = keras.Input((len(FORECAST_FEATURES),), name="track")
    t = layers.Rescaling([float(1 / s) for s in std], [float(-m / s) for m, s in zip(mean, std)])(tab)
    parts = [t, layers.Dropout(0.2)(layers.Dense(24, activation="silu")(emb))] if use_image else [t]
    x = layers.Concatenate()(parts) if len(parts) > 1 else t
    for _ in range(2):
        x = layers.Dropout(0.2)(layers.Dense(96, activation="silu")(x))
    q = OrderedQuantiles()(layers.Reshape((len(LEADS), 3))(layers.Dense(len(LEADS) * 3)(x)))
    return keras.Model(
        [emb, tab],
        {
            "dvmax": layers.Rescaling(15.0, name="dvmax")(q),
            "ri": layers.Dense(1, activation="sigmoid", name="ri", bias_initializer=keras.initializers.Constant(-2.7))(x),
        },
        name="chakra_forecast",
    )


@keras.saving.register_keras_serializable("chakra")
def pinball(y, q):
    """Quantile loss with NaN targets ignored. Accepts sample weights from fit()."""
    y = ops.cast(y, "float32")
    ok = 1.0 - ops.cast(ops.isnan(y), "float32")
    y = ops.where(ops.isnan(y), ops.zeros_like(y), y)
    e = y - q
    tau = ops.array(QUANTILES)
    return ops.mean(ok * ops.maximum(tau * e, (tau - 1.0) * e), axis=-1)


@keras.saving.register_keras_serializable("chakra")
def masked_huber(y, p):
    y = ops.cast(y, "float32")
    ok = 1.0 - ops.cast(ops.isnan(y), "float32")
    e = ops.abs(ops.where(ops.isnan(y), ops.zeros_like(y), y) - p)
    return ops.mean(ok * ops.where(e < 5.0, 0.1 * e**2, e - 2.5), axis=-1)
