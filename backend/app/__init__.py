"""Chakra API. Inference code is shared with the training package in ml/."""
import sys
from pathlib import Path

_ML = str(Path(__file__).resolve().parents[2] / "ml")
if _ML not in sys.path:
    sys.path.insert(0, _ML)
