"""Pure functions: no model or archive needed."""
from itertools import combinations

import numpy as np
import pytest

from app.services.detection_service import pattern
from app.services.explain_service import shapley
from app.services.history_service import basin_of, region_alerts
from app.services.structure_service import RADIUS_KM, measure
from app.utils.meteorological import classify_intensity, intensity_trend, movement, pressure_from_wind
from chakra_ml.detect import merge
from chakra_ml.encoding import MISSING, decode, encode
from chakra_ml.live import Mosaic
from chakra_ml.serving import FORECAST_FEATURES, conformal_margin, displace, path_features, sensor_key, track_features


@pytest.mark.parametrize("v,short", [(0, "TD"), (33.4, "TD"), (34, "TS"), (63.4, "TS"), (64, "CAT 1"), (82.4, "CAT 1"),
                                     (83, "CAT 2"), (96, "CAT 3"), (113, "CAT 4"), (137, "CAT 5"), (190, "CAT 5")])
def test_scale_boundaries(v, short):
    assert classify_intensity(v)["short_name"] == short


def test_class_agrees_with_the_whole_knots_on_screen():
    """63.6 is shown as 64 kt, so it must not be called a tropical storm."""
    assert classify_intensity(63.6)["short_name"] == classify_intensity(64)["short_name"]
    assert classify_intensity(112.5)["short_name"] == classify_intensity(113)["short_name"]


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


# ---- path, regions, uploads ----
def test_path_features_and_displacement_mirror_across_the_equator():
    north = path_features([10, 10.5, 11, 11.5], [80, 80.2, 80.4, 80.6], 60, "NIO", 120)
    south = path_features([-10, -10.5, -11, -11.5], [80, 80.2, 80.4, 80.6], 60, "NIO", (120 + 183) % 365)
    assert north[:9] == pytest.approx(south[:9], abs=0.5)  # motion is east and poleward in both
    la, lo = displace(-20.0, 179.5, np.array([200.0]), np.array([300.0]))
    assert la[0] < -20 and lo[0] > 180  # poleward is south, and the path stays continuous past the date line


def test_missing_history_holds_the_newest_known_motion():
    f = path_features([np.nan, np.nan, 11, 11.5], [np.nan, np.nan, 80.4, 80.6], 60, "NIO", 120)
    assert f[2] == 1 and f[5] == 0 and f[8] == 0  # known, held, held
    assert f[3:5] == pytest.approx(f[0:2])


@pytest.mark.parametrize("lat,lon,basin", [
    (16, 88, "NIO"), (18, 65, "NIO"), (15, 135, "WPAC"), (25, -90, "ATLN"), (16, -99, "EPAC"),
    (15, -75, "ATLN"), (20, -160, "EPAC"), (-15, 60, "SIO"), (-18, 170, "SPAC"), (-15, -160, "SPAC"),
])
def test_basins(lat, lon, basin):
    assert basin_of(lat, lon) == basin


def test_alert_levels_follow_the_strongest_system():
    rows = region_alerts([{"basin": "NIO", "vmax": 40, "label": "a"}, {"basin": "NIO", "vmax": 90, "label": "b"},
                          {"basin": "ATLN", "vmax": 25, "label": "c"}], "2023-05-13T00:00:00", "test")
    assert [r["level"] for r in rows] == ["RED", "YELLOW", "GREEN", "GREEN", "GREEN", "GREEN"]
    assert rows[0]["label"] == "b" and rows[0]["systems"] == 2


def test_merge_marks_down_a_storm_seen_at_one_scale():
    d = {"x": 50.0, "y": 50.0, "half": 20.0}
    both = merge([{**d, "score": 0.9, "side": 128}, {**d, "x": 53.0, "score": 0.7, "side": 192}], 2)
    one = merge([{**d, "score": 0.9, "side": 128}], 2)
    assert len(both) == 1 and both[0]["score"] == pytest.approx(0.8) and one[0]["score"] == pytest.approx(0.45)


def test_pattern_sees_an_eye():
    yy, xx = np.mgrid[:200, :200] - 100
    r = np.hypot(xx, yy)
    storm = np.where(r < 70, 230.0, 30.0)
    assert not pattern(storm, 100, 100, 80)["eye"]
    storm[r < 9] = 40
    p = pattern(storm, 100, 100, 80)
    assert p["eye"] and p["eye_contrast"] > 0.5


def test_live_counts_convert_to_temperature():
    k = Mosaic.kelvin(np.array([0, 100, 176, 177, 255], np.uint8))
    assert k == pytest.approx([330, 280, 242, 241, 163])
