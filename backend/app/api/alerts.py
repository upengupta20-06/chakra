from typing import Any, Dict, List

from fastapi import APIRouter

from app.services.archive import archive

router = APIRouter(prefix="/alerts", tags=["Alerts"])


@router.get("")
def get_alerts() -> Dict[str, Any]:
    """When each archived storm would have crossed a warning threshold, from the best track."""
    alerts: List[Dict[str, Any]] = []

    def add(kind: str, severity: str, title: str, cid: str, n: int, reason: str) -> None:
        g = archive.storm(cid)
        alerts.append({
            "alert_id": f"{kind}-{cid}", "type": kind, "severity": severity, "title": title, "cyclone_id": cid,
            "name": next(c["name"] for c in storms if c["cyclone_id"] == cid), "basin": str(g["data_set"][0]),
            "timestamp": g["time"][n].isoformat(), "current_vmax": float(g["Vmax"][n]), "reason": reason,
        })

    storms = archive.all_summaries()
    for c in storms:
        cid, g = c["cyclone_id"], archive.storm(c["cyclone_id"])
        ri = archive.ri_events(cid)
        if ri:
            n = ri[0]
            p = archive.row_before(g, n, 24)
            add("RAPID_INTENSIFICATION", "CRITICAL", "Rapid intensification", cid, n,
                f"{g['Vmax'][p]:.0f} to {g['Vmax'][n]:.0f} kt in 24 h (threshold +30 kt).")
        major = (g["Vmax"] >= 96).to_numpy()
        if major.any():
            add("MAJOR_CYCLONE", "HIGH", "Reached Category 3", cid, int(major.argmax()), "Sustained wind of 96 kt or more.")
        wide = (g["R35"] >= 200).to_numpy()
        if wide.any():
            n = int(wide.argmax())
            add("LARGE_WIND_FIELD", "MODERATE", "Very large gale field", cid, n,
                f"Mean gale radius {g['R35'][n]:.0f} nm ({g['R35'][n] * 1.852:.0f} km).")
    order = {"CRITICAL": 0, "HIGH": 1, "MODERATE": 2}
    alerts.sort(key=lambda a: a["timestamp"], reverse=True)
    alerts.sort(key=lambda a: order[a["severity"]])
    return {"total": len(alerts), "alerts": alerts,
            "disclaimer": "Replayed from archived best tracks. Not an official warning."}
