"""The API on whichever archive and model are configured (the bundled demo by default)."""
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.archive import archive
from app.services.model_service import model_service

client = TestClient(app)
STORMS = [c["cyclone_id"] for c in client.get("/api/cyclones?limit=500").json()["cyclones"]]


@pytest.fixture(scope="module")
def cid():
    return STORMS[0]


def test_something_is_loaded():
    s = client.get("/api/status").json()
    assert s["model"] and s["storms"] == len(STORMS) > 0 and s["imagery"]


@pytest.mark.parametrize("cid", STORMS)
def test_every_storm_opens_at_its_peak(cid):
    d = client.get(f"/api/cyclones/{cid}").json()
    assert d["current_vmax"] == d["peak_vmax"] and d["current_time"] == d["peak_time"]
    sat = client.get(f"/api/cyclones/{cid}/satellite").json()
    assert sat["frames"][-1]["timestep_label"] == "CURRENT"
    assert sat["frames"][-1]["channels"]["IR1"]["has_data"]
    assert client.get(f"/api/cyclones/{cid}/structure").json()["measured"]["available"]


def test_state_never_uses_later_fixes(cid):
    """Trend, stage and movement at time t must survive deleting everything after t."""
    g = archive.storms[cid]
    n = len(g) // 2
    full = archive.state(cid, n)
    archive.storms[cid] = g.iloc[: n + 1].reset_index(drop=True)
    try:
        assert archive.state(cid, n) == full
    finally:
        archive.storms[cid] = g


def test_missing_history_stays_missing(cid):
    x = archive.sequence(cid, 0, model_service.step_hours)
    assert np.isnan(x[:3]).all() and np.isfinite(x[3, ..., 0]).any()


def test_time_lookup(cid):
    h = client.get(f"/api/cyclones/{cid}").json()["history"]
    got = client.get(f"/api/cyclones/{cid}", params={"at": h[3]["time"][:-5] + "59:00"}).json()
    assert got["fix_index"] == 3  # rounds down, never forward
    assert client.get(f"/api/cyclones/{cid}", params={"at": h[3]["time"] + "Z"}).json()["fix_index"] == 3
    assert client.get(f"/api/cyclones/{cid}", params={"at": "1990-01-01"}).status_code == 404
    assert client.get(f"/api/cyclones/{cid}", params={"at": "yesterday-ish"}).status_code == 422
    assert client.get("/api/cyclones/NOPE").status_code == 404


def test_intensity_and_outage(cid):
    full = client.post("/api/predict/intensity", json={"cyclone_id": cid}).json()
    lo, hi = full["estimated_range"]
    assert lo <= full["ai_vmax"] <= hi
    ir = client.post("/api/predict/intensity", json={"cyclone_id": cid, "active_channels": ["IR1"]}).json()
    assert ir["active_channels_count"] == 1 and ir["ai_vmax"] != full["ai_vmax"]
    assert client.post("/api/predict/intensity", json={"cyclone_id": cid, "active_channels": []}).status_code == 422
    assert client.post("/api/predict/intensity", json={"cyclone_id": cid, "active_channels": ["XRAY"]}).status_code == 422


def test_forecast_is_ordered_and_verifies(cid):
    h = client.get(f"/api/cyclones/{cid}").json()["history"]
    n = min(4, len(h) - 5)
    f = client.post("/api/predict/forecast", json={"cyclone_id": cid, "at": h[n]["time"]}).json()
    assert [x["lead_h"] for x in f["leads"]] == [6, 12, 18, 24]
    assert all(x["low"] <= x["vmax"] <= x["high"] for x in f["leads"])
    seen = {p["time"]: p["vmax"] for p in h}
    assert all(x["observed"] == seen.get(x["valid_time"]) for x in f["leads"])
    assert 0 <= f["ri"]["probability"] <= 1


def test_timeline_matches_single_predictions(cid):
    t = client.get(f"/api/cyclones/{cid}/timeline").json()
    p = t["points"][len(t["points"]) // 2]
    one = client.post("/api/predict/intensity", json={"cyclone_id": cid, "at": p["time"]}).json()
    assert p["ai"] == pytest.approx(one["ai_vmax"], abs=0.2)
    assert [p["low"], p["high"]] == pytest.approx(one["estimated_range"], abs=0.2)


def test_explanation_adds_up(cid):
    e = client.post("/api/explain", json={"cyclone_id": cid}).json()
    assert e["baseline_vmax"] + sum(s["effect_kt"] for s in e["sensors"]) == pytest.approx(e["ai_vmax"], abs=0.4)
    assert np.shape(e["occlusion_grid_kt"]) == (8, 8)
    for s in e["sensors"]:
        assert s["observed"] or s["effect_kt"] == 0  # an absent sensor cannot contribute


def test_analogs_come_from_the_past(cid):
    r = client.post("/api/similar", json={"cyclone_id": cid, "limit": 5}).json()
    ids = [m["cyclone_id"] for m in r["matches"]]
    assert len(ids) == len(set(ids)) == 5 and cid not in ids
    assert all(m["year"] <= 2021 for m in r["matches"])
    assert [m["similarity"] for m in r["matches"]] == sorted((m["similarity"] for m in r["matches"]), reverse=True)


def test_alerts_and_performance():
    a = client.get("/api/alerts").json()
    assert a["total"] == len(a["alerts"])
    m = client.get("/api/performance").json()
    assert m["test_seasons"][0] >= 2022 and len(m["sensor_subsets"]) == 15
