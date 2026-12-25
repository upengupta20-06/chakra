"""One record per storm since 2005, for the historical pages.

python -m chakra_ml.history --tracks ../data/full/ibtracs.csv \\
    --countries ../frontend/node_modules/world-atlas/countries-50m.json --out ../data/history.json
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import shapely

from .tracks import load_tracks

CELL = 0.1  # degrees
NEAR_KM = 110  # "affected": the centre passed this close at tropical-storm strength


def countries(topo: dict):
    """Decode world-atlas TopoJSON into (name, polygon) pairs."""
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = [np.cumsum(np.array(a), 0) * [sx, sy] + [tx, ty] for a in topo["arcs"]]

    def ring(ids):
        return np.concatenate([(arcs[i] if i >= 0 else arcs[~i][::-1])[k > 0 :] for k, i in enumerate(ids)])

    for g in topo["objects"]["countries"]["geometries"]:
        for poly in g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]:
            pts = ring(poly[0])
            if np.ptp(pts[:, 0]) < 180:  # skip rings that wrap the date line; their countries have other parts
                yield g["properties"]["name"], shapely.make_valid(shapely.Polygon(pts))


def land_points(topo: dict):
    """A 0.1 degree lattice of land points, plus one point for every island too small to catch one."""
    names, polys = zip(*countries(topo))
    lon, lat = np.meshgrid(np.arange(-180, 180, CELL), np.arange(-50, 52, CELL))
    lon, lat = lon.ravel(), lat.ravel()
    pt, pg = shapely.STRtree(polys).query(shapely.points(lon, lat), predicate="intersects")
    centre = np.array([[p.representative_point().x, p.representative_point().y] for p in polys])
    return (np.concatenate([lat[pt], centre[:, 1]]), np.concatenate([lon[pt], centre[:, 0]]),
            np.array(names)[np.concatenate([pg, np.arange(len(polys))])])


def island(name: str, lon: float) -> str:
    """Name distant parts of France and the Netherlands for what they are."""
    if name == "France" and (lon < -20 or lon > 40):
        return "French Antilles or Guiana" if lon < 0 else "Réunion or Mayotte"
    return "Caribbean Netherlands" if name == "Netherlands" and lon < -20 else name


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--tracks", type=Path, required=True)
    ap.add_argument("--countries", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()

    la, lo, who = land_points(json.loads(args.countries.read_text()))
    order = np.argsort(la)
    la, lo, who = la[order], lo[order], who[order]
    storms = []
    for cid, g in load_tracks(args.tracks, 2005, 2025).groupby("ID", sort=False):
        g = g.reset_index(drop=True)
        hours = (g["time"] - g["time"][0]).dt.total_seconds().to_numpy() / 3600
        v = g["Vmax"].to_numpy(float)
        lon = np.degrees(np.unwrap(np.radians(g["lon"].to_numpy(float))))
        fine = np.arange(0, hours[-1] + 1)
        seen: dict[str, float] = {}
        for y, x, w in zip(*(np.interp(fine, hours, a) for a in (g["latitude"].to_numpy(float), lon, v))):
            if w < 34:
                continue
            a, b = np.searchsorted(la, [y - 1, y + 1])
            d = np.hypot((la[a:b] - y) * 111.2, ((lo[a:b] - x + 180) % 360 - 180) * 111.2 * np.cos(np.radians(y)))
            for name in {island(str(n), x) for n in set(who[a:b][d < NEAR_KM])}:
                seen[name] = max(seen.get(name, 0), w)
        day = v[(hours >= 24)] - np.interp(hours[hours >= 24] - 24, hours, v) if hours[-1] >= 24 else np.array([0])
        name = g["NAME"].iloc[-1]
        storms.append({
            "id": cid, "name": None if name.lower() in ("unnamed", "not_named", "") else name, "season": int(g["season"][0]),
            "basin": g["data_set"][0], "start": g["time"].iloc[0].isoformat(), "end": g["time"].iloc[-1].isoformat(),
            "days": round(float(hours[-1]) / 24, 1), "peak_vmax": float(v.max()),
            "min_mslp": None if g["MSLP"].isna().all() else float(g["MSLP"].min()),
            "formed": [round(float(g["latitude"][0]), 1), round(float(g["lon"][0]), 1)], "rapid": bool(day.max() >= 30),
            "areas": sorted(seen, key=lambda k: -seen[k]),
            # latitude, longitude, wind, hours since start. The hours matter: storms can lose tropical status and regain it
            "track": [[round(float(a), 1), round(float(b), 1), int(c), int(h)]
                      for a, b, c, h in zip(g["latitude"], g["lon"], v, hours)],
        })
    args.out.write_text(json.dumps({"source": "IBTrACS v04r01, NHC and JTWC winds", "near_km": NEAR_KM, "storms": storms},
                                   separators=(",", ":")))
    print(len(storms), "storms,", args.out.stat().st_size // 1024, "KB")
    for s in storms:
        if (s["name"], s["season"]) in {("Mocha", 2023), ("Amphan", 2020), ("Haiyan", 2013), ("Irma", 2017), ("Freddy", 2023)}:
            print(s["name"], s["peak_vmax"], s["days"], s["areas"])


if __name__ == "__main__":
    main()
