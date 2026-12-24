"""Adapter for the original ConvLSTM + Transformer checkpoint (best_cyclone_model.keras).

Point MODEL_PATH at the .keras file and install requirements-keras.txt. The
checkpoint predicts one scaled wind value from 3-hourly frames in the archive's
own units, so intervals, forecasts and analogues are not available with it.
"""
from pathlib import Path

import numpy as np
import tensorflow as tf
from tensorflow.keras import layers


@tf.keras.utils.register_keras_serializable()
class PositionalEmbedding(layers.Layer):
    def __init__(self, sequence_length=4, embed_dim=64, **kwargs):
        super().__init__(**kwargs)
        self.sequence_length, self.embed_dim = sequence_length, embed_dim
        self.position_embedding = layers.Embedding(sequence_length, embed_dim)

    def call(self, inputs):
        return inputs + self.position_embedding(tf.range(self.sequence_length))

    def get_config(self):
        return {**super().get_config(), "sequence_length": self.sequence_length, "embed_dim": self.embed_dim}


@tf.keras.utils.register_keras_serializable()
class TransformerEncoder(layers.Layer):
    def __init__(self, embed_dim=64, num_heads=4, ff_dim=128, dropout=0.1, **kwargs):
        super().__init__(**kwargs)
        self.cfg = {"embed_dim": embed_dim, "num_heads": num_heads, "ff_dim": ff_dim, "dropout": dropout}
        self.attention = layers.MultiHeadAttention(num_heads=num_heads, key_dim=embed_dim // num_heads)
        self.ffn = tf.keras.Sequential([layers.Dense(ff_dim, activation="gelu"), layers.Dense(embed_dim)])
        self.norm1, self.norm2 = (layers.LayerNormalization(epsilon=1e-6) for _ in range(2))
        self.dropout1, self.dropout2 = layers.Dropout(dropout), layers.Dropout(dropout)

    def call(self, inputs, training=False):
        x = self.norm1(inputs + self.dropout1(self.attention(inputs, inputs, training=training), training=training))
        return self.norm2(x + self.dropout2(self.ffn(x), training=training))

    def get_config(self):
        return {**super().get_config(), **self.cfg}


class LegacyKerasModel:
    def __init__(self, path: Path, y_train: Path):
        if not y_train.is_file():
            raise OSError(f"{y_train} is needed to undo the checkpoint's target scaling (set TRAIN_Y_PATH)")
        y = np.load(y_train)
        self.mean, self.std = float(y.mean()), float(y.std())
        # load_model, not load_weights(skip_mismatch=True): that silently leaves
        # layers at random values whenever the code and the checkpoint disagree.
        self.model = tf.keras.models.load_model(path, compile=False, custom_objects={
            "PositionalEmbedding": PositionalEmbedding, "TransformerEncoder": TransformerEncoder})

    def sequence(self, x: np.ndarray) -> dict[str, np.ndarray]:
        y = self.model.predict_on_batch(np.nan_to_num(x, nan=0.0))
        y = y["vmax"] if isinstance(y, dict) else y[0] if isinstance(y, (list, tuple)) else y
        return {"vmax": np.repeat(np.asarray(y).reshape(-1, 1) * self.std + self.mean, 3, axis=1)}
