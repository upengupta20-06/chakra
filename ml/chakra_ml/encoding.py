"""Compact, self-describing storage for four-channel satellite crops.

Frames are stored as uint8 with the decode parameters written next to them as
HDF5 attributes, so a reader never needs this module to recover physical units.
Code 255 always means "no observation".
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

CHANNELS = ("IR1", "WV", "VIS", "PMW")
MISSING = 255
CROP = 128  # pixels
GRID_DEG = 0.07  # GridSat-B1 grid spacing, ~7.8 km


@dataclass(frozen=True)
class ChannelCodec:
    unit: str
    scale: float
    offset: float
    sqrt: bool = False  # rain rate is heavy-tailed: spend the codes on light rain


CODECS: dict[str, ChannelCodec] = {
    "IR1": ChannelCodec("K", 0.55, 175.0),
    "WV": ChannelCodec("K", 0.45, 175.0),
    "VIS": ChannelCodec("reflectance", 1.0 / 220.0, 0.0),
    "PMW": ChannelCodec("mm/h", 0.03, 0.0, sqrt=True),
}


def encode(frame: np.ndarray) -> np.ndarray:
    """(H, W, 4) physical units with NaN gaps -> uint8."""
    out = np.full(frame.shape, MISSING, np.uint8)
    for i, name in enumerate(CHANNELS):
        c, x = CODECS[name], frame[..., i]
        ok = np.isfinite(x)
        y = np.sqrt(np.clip(x[ok], 0, None)) if c.sqrt else x[ok]
        out[..., i][ok] = np.clip(np.rint((y - c.offset) / c.scale), 0, MISSING - 1)
    return out


def decode(codes: np.ndarray) -> np.ndarray:
    """uint8 (..., 4) -> float32 physical units with NaN gaps."""
    x = codes.astype(np.float32)
    x[codes == MISSING] = np.nan
    for i, name in enumerate(CHANNELS):
        c = CODECS[name]
        x[..., i] = x[..., i] * c.scale + c.offset
        if c.sqrt:
            x[..., i] **= 2
    return x


def write_attrs(dataset) -> None:
    """Attach decode parameters to an HDF5 dataset."""
    dataset.attrs["encoding"] = "chakra-u8-v1"
    dataset.attrs["channels"] = list(CHANNELS)
    dataset.attrs["units"] = [CODECS[c].unit for c in CHANNELS]
    dataset.attrs["scale"] = [CODECS[c].scale for c in CHANNELS]
    dataset.attrs["offset"] = [CODECS[c].offset for c in CHANNELS]
    dataset.attrs["sqrt"] = [CODECS[c].sqrt for c in CHANNELS]
    dataset.attrs["missing"] = MISSING
