"""Pure functions: no model or archive needed."""
from itertools import combinations

import numpy as np
import pytest

from app.services.explain_service import shapley
from app.services.structure_service import RADIUS_KM, measure
from app.utils.meteorological import classify_intensity, intensity_trend, movement, pressure_from_wind
from chakra_ml.encoding import MISSING, decode, encode
from chakra_ml.serving import FORECAST_FEATURES, conformal_margin, sensor_key, track_features


@pytest.mark.parametrize("v,short", [(0, "TD"), (33.9, "TD"), (34, "TS"), (63.9, "TS"), (64, "CAT 1"), (82.9, "CAT 1"),
                                     (83, "CAT 2"), (96, "CAT 3"), (113, "CAT 4"), (137, "CAT 5"), (190, "CAT 5")])
def test_scale_boundaries(v, short):
    assert classify_intensity(v)["short_name"] == short


def test_rapid_intensification_needs_a_full_day():
    assert intensity_trend(30, 10)["is_ri"]
    assert not intensity_trend(29, 20)["is_ri"]
    assert not intensity_trend(None, 35)["is_ri"]


@pytest.mark.parametrize("v,p", [(35, 997), (65, 976), (100, 943), (140, 898)])
def test_wind_pressure_matches_published_table(v, p):
    assert pressure_from_wind(v) == pytest.approx(p, abs=1.5)


def test_movement_crosses_the_date_line():
    m = movement([10, 10], [179.5, -179.5], 6)
    assert m["cardinal_direction"] == "E"
    assert m["speed_kmh"] == pytest.approx(18.3, abs=0.3)


def test_encoding_round_trip_keeps_gaps():
    rng = np.random.default_rng(0)
    x = np.stack([rng.uniform(185, 305, (8, 8)), rng.uniform(185, 275, (8, 8)), rng.uniform(0, 1, (8, 8)),
                  rng.uniform(0, 40, (8, 8))], -1).astype(np.float32)
    x[2, 3, 1] = np.nan
    code = encode(x)
    y = decode(code)
    assert code[2, 3, 1] == MISSING and np.isnan(y[2, 3, 1]) and np.isnan(y).sum() == 1
    assert np.nanmax(np.abs(y - x), axis=(0, 1)) == pytest.approx([0.28, 0.23, 0.003, 0.2], abs=0.02)


def test_shapley_splits_the_whole_effect():
    rng = np.random.default_rng(1)
    v = {frozenset(c): rng.normal() for k in range(5) for c in combinations(range(4), k)}
    assert shapley(v).sum() == pytest.approx(v[frozenset(range(4))] - v[frozenset()])
    # An additive game returns each player's own weight
    w = [3.0, -1.0, 0.0, 5.0]
    assert shapley({s: sum(w[i] for i in s) for s in v}) == pytest.approx(w)


def test_conformal_margin_reaches_coverage():
    rng = np.random.default_rng(2)
    y = rng.normal(0, 10, 4000)
    q = np.tile([-5.0, 0.0, 5.0], (4000, 1))  # far too narrow
    m = conformal_margin(q[:2000], y[:2000])
    assert np.mean(np.abs(y[2000:]) <= 5 + m) == pytest.approx(0.9, abs=0.02)


def test_track_features_without_history_mean_persistence():
    f = dict(zip(FORECAST_FEATURES, track_features([np.nan] * 3 + [50], [np.nan] * 4, [np.nan] * 3 + [15],
                                                   [np.nan] * 3 + [88], "NIO", 130)))
    assert f["dv6"] == f["dv12"] == f["dv18"] == f["speed_east"] == 0
    assert f["is_nio"] == 1 and np.isfinite(list(f.values())).all()


def test_sensor_key_order_is_canonical():
    assert sensor_key(["PMW", "IR1"]) == "IR1+PMW"


def _storm(eye: bool) -> np.ndarray:
    ir = np.where(RADIUS_KM < 180, 200.0, 285.0)
    if eye:
        ir[RADIUS_KM < 25] = 285.0
    return np.dstack([ir, ir, ir / 300, np.where(RADIUS_KM < 100, 8.0, 0.0)]).astype(np.float32)


def test_eye_detection():
    assert measure(_storm(True))["has_eye"]
    s = measure(_storm(False))
    assert not s["has_eye"] and s["coldest_ring_c"] == pytest.approx(-73.2, abs=0.5)
    assert not measure(None)["available"]
