"""Textbook tropical-cyclone quantities. No model output is produced here."""
import math
from typing import Any, Dict, List, Optional

KT_PER_KMH = 1 / 1.852

# (lower bound in kt, full name, short name, colour, severity)
SCALE = [
    (0, "Tropical Depression", "TD", "#6FA8DC", "Low"),
    (34, "Tropical Storm", "TS", "#63C7B8", "Moderate"),
    (64, "Category 1", "CAT 1", "#F3DD8B", "High"),
    (83, "Category 2", "CAT 2", "#F2B65A", "Very High"),
    (96, "Category 3", "CAT 3", "#F08C4A", "Severe (Major)"),
    (113, "Category 4", "CAT 4", "#F0604D", "Extreme (Major)"),
    (137, "Category 5", "CAT 5", "#D9487F", "Catastrophic"),
]


def classify_intensity(vmax: float) -> Dict[str, Any]:
    """Saffir-Simpson class from 1-minute sustained wind, in whole knots as it is shown."""
    knots = math.floor(vmax + 0.5)
    class_id = max(i for i, s in enumerate(SCALE) if knots >= s[0] or i == 0)
    low, name, short, color, severity = SCALE[class_id]
    return {"class_id": class_id, "name": name, "short_name": short, "color": color, "severity": severity}


def pressure_from_wind(vmax: float) -> float:
    """Atkinson & Holliday (1977): Vmax = 6.7 (1010 - p)^0.644. Used only where no pressure was analysed."""
    return round(1010 - (max(vmax, 15) / 6.7) ** (1 / 0.644), 1)


def intensity_trend(delta_24h: Optional[float], delta_6h: Optional[float]) -> Dict[str, Any]:
    """Trend over the last day. Rapid intensification is the standard +30 kt in 24 h."""
    if delta_24h is not None:
        d, window = delta_24h, 24
    elif delta_6h is not None:
        d, window = delta_6h, 6
    else:
        return {"trend": "NEW SYSTEM", "is_ri": False, "delta_vmax": 0.0, "window_hours": 0,
                "description": "First fix: no earlier analysis to compare with."}
    is_ri = window == 24 and d >= 30
    step = 10 if window == 24 else 5
    trend = "RAPID INTENSIFICATION" if is_ri else "INTENSIFYING" if d >= step else "WEAKENING" if d <= -step else "STEADY"
    return {"trend": trend, "is_ri": is_ri, "delta_vmax": round(d, 1), "window_hours": window,
            "description": f"Wind changed by {d:+.0f} kt over the last {window} h."}


def lifecycle_stage(vmax: float, peak_so_far: float, delta: float) -> Dict[str, str]:
    """Stage from what was known at the time: never uses later fixes."""
    if vmax < 34:
        stage = "DISSIPATION" if peak_so_far >= 45 else "GENESIS"
    elif delta >= 10:
        stage = "INTENSIFICATION"
    elif delta <= -10:
        stage = "WEAKENING"
    else:
        stage = "MATURE" if vmax >= 64 else "ORGANIZATION"
    text = {
        "GENESIS": "Below tropical-storm strength and not yet deepening past it.",
        "ORGANIZATION": "Tropical storm with steady winds.",
        "INTENSIFICATION": "Winds up 10 kt or more over the trend window.",
        "MATURE": "Hurricane strength with steady winds.",
        "WEAKENING": "Winds down 10 kt or more over the trend window.",
        "DISSIPATION": "Back below tropical-storm strength after its peak.",
    }
    return {"stage": stage, "description": text[stage]}


def movement(lats: List[float], lons: List[float], hours: float) -> Dict[str, Any]:
    """Great-circle speed and heading between the last two fixes."""
    if len(lats) < 2 or hours <= 0:
        return {"speed_kmh": 0.0, "speed_knots": 0.0, "bearing_degrees": 0.0, "cardinal_direction": "UNKNOWN"}
    la1, la2 = map(math.radians, lats[-2:])
    dlon = math.radians((lons[-1] - lons[-2] + 180) % 360 - 180)
    a = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(dlon / 2) ** 2
    kmh = 2 * 6371.0 * math.asin(math.sqrt(a)) / hours
    bearing = math.degrees(math.atan2(
        math.sin(dlon) * math.cos(la2),
        math.cos(la1) * math.sin(la2) - math.sin(la1) * math.cos(la2) * math.cos(dlon))) % 360
    points = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split()
    return {
        "speed_kmh": round(kmh, 1), "speed_knots": round(kmh * KT_PER_KMH, 1), "bearing_degrees": round(bearing, 1),
        "cardinal_direction": "STATIONARY" if kmh < 1 else points[int((bearing + 11.25) / 22.5) % 16],
    }
