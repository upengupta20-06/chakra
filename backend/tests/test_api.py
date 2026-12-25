"""The API on whichever archive and model are configured (the bundled demo by default)."""
import io
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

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


# ---- detection, path, history, live ----
def _png(array) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(np.asarray(array).astype(np.uint8)).save(buf, "PNG")
    return buf.getvalue()


SAMPLES = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples"


@pytest.mark.parametrize("name,expected", [("mocha", True), ("freddy", True), ("open-ocean", False)])
def test_detector_on_sample_scenes(name, expected):
    r = client.post("/api/detect", content=(SAMPLES / f"{name}.jpg").read_bytes()).json()
    assert r["cyclone"] is expected and bool(r["detections"]) is expected
    for d in r["detections"]:
        assert 0 <= d["x"] <= 1 and 0 <= d["y"] <= 1 and d["confidence"] >= 0.5


@pytest.mark.parametrize("body,status", [(b"", 422), (b"not an image", 415), (_png(np.full((200, 200), 90)), 422),
                                         (_png(np.random.default_rng(0).integers(0, 255, (20, 20))), 422)])
def test_bad_uploads_are_explained(body, status):
    r = client.post("/api/detect", content=body)
    assert r.status_code == status and len(r.json()["detail"]) > 15


def test_oversized_upload_is_refused_before_reading():
    assert client.post("/api/detect", content=b"x", headers={"content-length": str(40 * 1024 * 1024)}).status_code == 413


def test_path_starts_at_the_storm_and_verifies(cid):
    h = client.get(f"/api/cyclones/{cid}").json()["history"]
    p = client.post("/api/predict/path", json={"cyclone_id": cid, "at": h[4]["time"]}).json()
    assert [x["lead_h"] for x in p["points"]] == [12, 24, 36, 48, 72]
    radii = [x["radius_km"] for x in p["points"]]
    assert radii == sorted(radii)
    seen = {x["time"] for x in h}
    assert all((x["observed"] is not None) == (x["valid_time"] in seen) for x in p["points"])


def test_history_and_regions():
    storms = client.get("/api/history").json()["storms"]
    assert len(storms) > 1900 and all("track" not in s for s in storms)
    mocha = next(s for s in storms if s["id"] == "IO012023")
    assert "Myanmar" in mocha["areas"] and mocha["peak_vmax"] == 145
    assert len(client.get("/api/history/IO012023").json()["track"]) == 25
    assert client.get("/api/history/NOPE").status_code == 404
    r = client.get("/api/regions", params={"at": "2023-05-13T00:00:00"}).json()
    assert r["alerts"][0]["basin"] == "NIO" and r["alerts"][0]["level"] == "RED" and len(r["alerts"]) == 6
    assert client.get("/api/regions").status_code == 422
    assert client.get("/api/regions", params={"at": "soon"}).status_code == 422


def test_a_storm_with_a_gap_is_placed_by_time():
    """Freddy (2023) lost and regained tropical status, so its fixes are not evenly spaced."""
    r = client.get("/api/regions", params={"at": "2023-02-19T00:00:00"}).json()
    freddy = next(s for s in r["active"] if s["label"] == "Freddy")
    assert (freddy["lat"], freddy["lon"]) == pytest.approx((-16.6, 66.9), abs=0.6)


def test_scans_of_impossible_times_are_refused():
    assert client.post("/api/live/scan", params={"at": "1999-01-01"}).status_code == 422
    assert client.post("/api/live/scan", params={"at": "someday"}).status_code == 422


def test_cloud_layer_is_a_transparent_png(cid):
    r = client.get(f"/api/cyclones/{cid}/cloud.png")
    im = Image.open(io.BytesIO(r.content))
    assert im.mode == "RGBA" and im.getpixel((0, 0))[3] == 0


def test_thumbnail_is_a_square_jpeg(cid):
    r = client.get(f"/api/cyclones/{cid}/thumb.jpg")
    assert r.headers["content-type"] == "image/jpeg"
    assert Image.open(io.BytesIO(r.content)).size == (168, 168)
    assert client.get("/api/cyclones/XX000000/thumb.jpg").status_code == 404


def test_live_serves_the_last_scan_without_the_network():
    live = client.get("/api/live").json()
    assert live["scan"] and len(live["scan"]["alerts"]) == 6
    assert live["scan"]["is_live"] == (live["scan"]["age_minutes"] < 180)
    assert client.get("/api/live/mosaic.jpg").headers["content-type"] == "image/jpeg"
