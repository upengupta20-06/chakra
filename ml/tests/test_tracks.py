"""Label construction from an IBTrACS-shaped CSV."""
import numpy as np
import pandas as pd
import pytest

from chakra_ml.tracks import _USE, load_tracks, sequence_index, split_of


@pytest.fixture
def tracks(tmp_path):
    def row(sid, atcf, basin, time, lat, lon, wind, status="TS", track="main", r34=("", "", "", "")):
        base = {"SID": sid, "SEASON": time[:4], "BASIN": basin, "NAME": "TESTY", "ISO_TIME": time, "NATURE": "TS",
                "TRACK_TYPE": track, "USA_ATCF_ID": atcf, "USA_LAT": lat, "USA_LON": lon, "USA_STATUS": status,
                "USA_WIND": wind, "USA_PRES": 1000, "USA_RMW": 30}
        return base | dict(zip(["USA_R34_NE", "USA_R34_SE", "USA_R34_SW", "USA_R34_NW"], r34))

    rows = [
        row("A", "AL012020", "NA", "2020-08-01 00:00:00", 15, -60, 35, r34=(60, 40, 0, 20)),
        row("A", "AL012020", "NA", "2020-08-01 03:00:00", 15, -60.5, 37),  # interpolated: dropped
        row("A", "AL012020", "NA", "2020-08-01 06:00:00", 15, -61, 40),
        row("A", "AL012020", "NA", "2020-08-01 18:00:00", 16, -62, 50),
        row("A", "AL012020", "EP", "2020-08-02 00:00:00", 16, -63, 55),
        row("A", "AL012020", "EP", "2020-08-02 06:00:00", 45, -40, 55, status="EX"),  # extratropical: dropped
        row("B", "WP022020", "WP", "2020-09-01 00:00:00", 10, 185, 45),
        row("B", "WP022020", "WP", "2020-09-01 06:00:00", 10, 184, 45, track="spur"),
    ]
    csv = tmp_path / "ib.csv"
    df = pd.DataFrame(rows)[_USE]
    units = pd.DataFrame([{c: " " for c in _USE}])  # IBTrACS has a units line under the header
    pd.concat([units, df]).to_csv(csv, index=False)
    return load_tracks(csv, 2020, 2020)


def test_keeps_only_real_tropical_fixes(tracks):
    assert tracks.groupby("ID").size().to_dict() == {"AL012020": 4, "WP022020": 1}
    assert set(tracks["time"].dt.hour) <= {0, 6, 12, 18}


def test_basin_na_is_the_atlantic_and_storms_keep_one_basin(tracks):
    assert set(tracks.loc[tracks["ID"] == "AL012020", "data_set"]) == {"ATLN"}


def test_longitude_wraps_and_gale_radius_averages_quadrants(tracks):
    assert tracks.loc[tracks["ID"] == "WP022020", "lon"].item() == -175
    a = tracks[tracks["ID"] == "AL012020"]["R35"].tolist()
    assert a[0] == 30 and np.isnan(a[1])


def test_sequences_flag_gaps_instead_of_borrowing(tracks):
    idx = sequence_index(tracks, 4, 6)
    a = tracks.index[tracks["ID"] == "AL012020"]
    assert idx[a[0]].tolist() == [-1, -1, -1, a[0]]
    assert idx[a[2]].tolist() == [a[0], a[1], -1, a[2]]  # 12 UTC was never analysed
    b = tracks.index[tracks["ID"] == "WP022020"][0]
    assert idx[b].tolist() == [-1, -1, -1, b]


def test_split_is_by_season():
    s = pd.Series([2005, 2019, 2020, 2021, 2022, 2024])
    assert split_of(s).tolist() == ["train", "train", "val", "val", "test", "test"]
