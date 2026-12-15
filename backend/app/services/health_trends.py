"""Trend calculations on rows of the health_metrics table. No input or output."""
from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.health import Direction, TrendPoint, TrendSeries

MIN_READINGS = 3

# How far the fitted line may move, in percent of the average, and still count as stable.
# These only separate movement from noise. They are not clinical limits.
STABLE_WITHIN_PERCENT = {"weight": 2.0, "spo2": 2.0, "temperature": 1.5}
DEFAULT_STABLE_WITHIN_PERCENT = 5.0


def number(value: Any) -> Optional[float]:
    return None if value is None else float(value)


def timestamp(row: Dict[str, Any]) -> datetime:
    return datetime.fromisoformat(row["recorded_at"])


def split_blood_pressure(row: Dict[str, Any]) -> Tuple[Optional[float], Optional[float]]:
    """
    Systolic and diastolic of a row. Readings from scanned reports hold one number, which is the
    diastolic value when the report listed the two separately. Only the test name in `notes` tells.
    """
    primary, secondary = number(row["value_primary"]), number(row.get("value_secondary"))
    notes = (row.get("notes") or "").lower()
    if secondary is None and "diastolic" in notes and "systolic" not in notes:
        return None, primary
    return primary, secondary


def build_series(metric: str, rows: List[Dict[str, Any]]) -> List[TrendSeries]:
    """One series for each set of comparable readings of `metric`, the longest first."""
    groups: Dict[Tuple[str, str, Optional[str]], List[TrendPoint]] = defaultdict(list)
    units: Dict[str, str] = {}
    for row in rows:
        unit = (row.get("unit") or "").strip()
        units.setdefault(unit.lower(), unit)
        if metric == "blood_pressure":
            values = dict(zip(("systolic", "diastolic"), split_blood_pressure(row)))
        elif metric == "glucose" and "urin" in (row.get("notes") or "").lower():
            continue  # Not comparable with blood glucose.
        else:
            values = {metric: number(row["value_primary"])}
        context = row.get("context") if metric == "glucose" else None
        for measurement, value in values.items():
            if value is not None:
                point = TrendPoint(value=value, recorded_at=timestamp(row))
                groups[(measurement, unit.lower(), context)].append(point)

    stable_within = STABLE_WITHIN_PERCENT.get(metric, DEFAULT_STABLE_WITHIN_PERCENT)
    series = [
        _series(measurement, units[unit], context, points, stable_within)
        for (measurement, unit, context), points in groups.items()
    ]
    return sorted(series, key=lambda item: item.count, reverse=True)


def _series(
    measurement: str, unit: str, context: Optional[str], points: List[TrendPoint], stable_within: float
) -> TrendSeries:
    points = sorted(points, key=lambda point: point.recorded_at)
    values = [point.value for point in points]
    return TrendSeries(
        measurement=measurement,
        unit=unit,
        context=context,
        count=len(points),
        first=points[0],
        latest=points[-1],
        average=round(sum(values) / len(values), 2),
        minimum=min(values),
        maximum=max(values),
        change=round(values[-1] - values[0], 2),
        direction=_direction(points, stable_within),
        stable_within_percent=stable_within,
    )


def _direction(points: List[TrendPoint], stable_within: float) -> Direction:
    """Direction of the least-squares line, so that one unusual reading at either end does not decide it."""
    start = points[0].recorded_at
    times = [(point.recorded_at - start).total_seconds() for point in points]
    values = [point.value for point in points]
    mean_time, mean_value = sum(times) / len(times), sum(values) / len(values)
    spread = sum((time - mean_time) ** 2 for time in times)
    if len(points) < MIN_READINGS or not spread or not mean_value:
        return "not_enough_data"
    slope = sum((t - mean_time) * (v - mean_value) for t, v in zip(times, values)) / spread
    percent = slope * times[-1] / mean_value * 100
    if abs(percent) <= stable_within:
        return "stable"
    return "rising" if percent > 0 else "falling"
