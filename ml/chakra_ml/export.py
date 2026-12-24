"""Keras -> ONNX, checked numerically against the original."""
from __future__ import annotations

from pathlib import Path

import keras
import numpy as np
import onnxruntime as ort
import tensorflow as tf
import tf2onnx


def export(model: keras.Model, path: Path, example: dict[str, np.ndarray], tol: float = 0.05) -> None:
    names = [t.name.split(":")[0] for t in model.inputs]
    keys = sorted(model.output) if isinstance(model.output, dict) else None

    @tf.function(input_signature=[[tf.TensorSpec((None, *t.shape[1:]), tf.float32, name=n)
                                   for t, n in zip(model.inputs, names)]])
    def call(xs):
        y = model(xs if len(xs) > 1 else xs[0], training=False)
        return {k: tf.identity(y[k], name=k) for k in keys}

    path.parent.mkdir(parents=True, exist_ok=True)
    spec = call.input_signature[0]
    tf2onnx.convert.from_function(call, input_signature=[spec], opset=17, output_path=str(path))

    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    got = {i.name for i in sess.get_inputs()}
    if got != set(names):
        raise RuntimeError(f"{path.name}: exported inputs {sorted(got)} != {sorted(names)}")
    feed = {n: example[n] for n in names}
    xs = [example[n] for n in names]
    ref = model.predict_on_batch(xs if len(xs) > 1 else xs[0])
    for o, got in zip(sess.get_outputs(), sess.run(None, feed)):
        gap = float(np.abs(got - ref[o.name.split(":")[0]]).max())
        print(f"  {path.name}:{o.name} max |onnx - keras| = {gap:.4g}")
        if not gap < tol:
            raise RuntimeError(f"{path.name}: {o.name} differs from the Keras model by {gap}")
