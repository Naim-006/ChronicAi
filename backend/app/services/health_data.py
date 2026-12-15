"""
Reads a patient's own health data from the existing Supabase tables.

Every request runs with the patient's token, so Row Level Security applies, and is also filtered
by their id. The filter matters: a doctor's token can read every patient who gave them consent.
The service role key is never used here, and nothing is written except the audit log entry.

The queries match src/lib/supabase/services (metrics.ts, medications.ts, profile.ts), except that
a failed request raises HealthDataError instead of looking like "no data".
"""
import asyncio
import logging
import ssl
import uuid
from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache
from typing import Any, Dict, List, Optional, Sequence, Tuple, get_args

import httpx
from fastapi import HTTPException

from app.config import settings
from app.core.auth import CurrentUser, user_headers
from app.schemas.health import (
    Allergy,
    BloodPressureReading,
    BloodPressureResult,
    Condition,
    DocumentMatch,
    DocumentSearchResult,
    GlucoseReading,
    GlucoseReadingsResult,
    HealthSummaryResult,
    HealthTrendsResult,
    LatestReading,
    Medication,
    MedicationsResult,
    PatientProfile,
    PatientProfileResult,
    TrendMetric,
)
from app.services.gemini_embedding import generate_gemini_embedding
from app.services.health_trends import build_series, number, split_blood_pressure, timestamp

logger = logging.getLogger(__name__)

# Supabase returns at most 1000 rows for a request by default.
MAX_ROWS = 1000
METRICS = get_args(TrendMetric)

# Deliberately without `preferences` (it can hold the user's Gemini API key), emergency contact and avatar.
PROFILE_COLUMNS = "full_name,date_of_birth,sex,blood_group,height_cm,weight_kg,allergies,chronic_conditions"
METRIC_COLUMNS = (
    "metric_type,document_id,value_primary,value_secondary,unit,context,reference_low,reference_high,"
    "is_abnormal,recorded_at,notes"
)
MEDICATION_COLUMNS = (
    "name,generic_name,strength,dosage,frequency,route,instructions,start_date,end_date,"
    "prescribing_doctor,related_condition,status"
)

Row = Dict[str, Any]
Filters = List[Tuple[str, str]]


class HealthDataError(Exception):
    """The data could not be loaded. The message is safe to show."""


async def get_profile(user: CurrentUser) -> PatientProfileResult:
    rows = await _select(user, "health_profiles", PROFILE_COLUMNS, [], limit=1)
    if not rows:
        return PatientProfileResult(found=False)
    row = rows[0]
    birth = date.fromisoformat(row["date_of_birth"]) if row.get("date_of_birth") else None
    profile = PatientProfile(
        full_name=row["full_name"],
        age_years=_age(birth) if birth else None,
        sex=row.get("sex"),
        blood_group=row.get("blood_group"),
        height_cm=row.get("height_cm"),
        weight_kg=row.get("weight_kg"),
        allergies=[Allergy.model_validate(item) for item in _entries(row.get("allergies"), "substance")],
        chronic_conditions=[
            Condition.model_validate(item) for item in _entries(row.get("chronic_conditions"), "name")
        ],
    )
    return PatientProfileResult(found=True, profile=profile)


async def get_glucose(
    user: CurrentUser, start: Optional[date], end: Optional[date], context: Optional[str], limit: int
) -> GlucoseReadingsResult:
    filters = _between(start, end)
    if context:
        filters.append(("context", f"eq.{context}"))
    rows = await _metric_rows(user, ["glucose"], filters, limit + 1)
    readings = [
        GlucoseReading(**_reading_fields(row), value=row["value_primary"], context=row.get("context"))
        for row in rows[:limit]
    ]
    return GlucoseReadingsResult(readings=readings, has_more=len(rows) > limit)


async def get_blood_pressure(
    user: CurrentUser, start: Optional[date], end: Optional[date], limit: int
) -> BloodPressureResult:
    rows = await _metric_rows(user, ["blood_pressure"], _between(start, end), limit + 1)
    readings = []
    for row in rows[:limit]:
        systolic, diastolic = split_blood_pressure(row)
        readings.append(
            BloodPressureReading(
                **_reading_fields(row),
                systolic=systolic,
                diastolic=diastolic,
                complete=systolic is not None and diastolic is not None,
            )
        )
    return BloodPressureResult(readings=readings, has_more=len(rows) > limit)


async def get_medications(user: CurrentUser, status: str) -> MedicationsResult:
    """Medicines with `status`, or "all". Unconfirmed prescriptions are always listed, and always apart."""
    filters: Filters = [("order", "created_at.desc")]
    if status != "all":
        wanted = dict.fromkeys((status, "needs_confirmation"))
        filters.append(("status", f"in.({','.join(wanted)})"))
    rows = await _select(user, "medications", MEDICATION_COLUMNS, filters)
    today = _now().date().isoformat()
    medications = [
        Medication(**row, past_end_date=bool(row.get("end_date") and row["end_date"] < today)) for row in rows
    ]
    return MedicationsResult(
        medications=[item for item in medications if item.status != "needs_confirmation"],
        awaiting_confirmation=[item for item in medications if item.status == "needs_confirmation"],
    )


async def get_trends(user: CurrentUser, metric: TrendMetric, days: int) -> HealthTrendsResult:
    end = _now()
    start = end - timedelta(days=days)
    rows = await _metric_rows(user, [metric], _since(start), MAX_ROWS)
    return HealthTrendsResult(
        metric=metric,
        period_start=start,
        period_end=end,
        series=build_series(metric, rows),
        complete=len(rows) < MAX_ROWS,
    )


async def get_summary(user: CurrentUser, days: int) -> HealthSummaryResult:
    """Facts only, from the same queries as above. A part that fails is named, not left out silently."""
    since = _now() - timedelta(days=days)
    parts = {
        "profile": get_profile(user),
        "latest_readings": _latest_readings(user),
        "trends": _metric_rows(user, METRICS, _since(since), MAX_ROWS),
        "medications": get_medications(user, "active"),
        "doses_logged": _doses_logged(user, since),
    }
    results = dict(zip(parts, await asyncio.gather(*parts.values(), return_exceptions=True)))
    errors = {name: result for name, result in results.items() if isinstance(result, BaseException)}
    for error in errors.values():
        if not isinstance(error, HealthDataError) or len(errors) == len(parts):
            raise error
    loaded = {name: result for name, result in results.items() if name not in errors}

    missing = []
    if "profile" in loaded and not loaded["profile"].found:
        missing.append("profile")
    if "latest_readings" in loaded:
        recorded = {item.metric for item in loaded["latest_readings"]}
        missing += [metric for metric in METRICS if metric not in recorded]
    if "medications" in loaded and not loaded["medications"].medications:
        missing.append("active medications")
    if "doses_logged" in loaded and not loaded["doses_logged"]:
        missing.append("logged doses in this period")

    rows = loaded.get("trends", [])
    return HealthSummaryResult(
        period_days=days,
        profile=loaded["profile"].profile if "profile" in loaded else None,
        latest_readings=loaded.get("latest_readings", []),
        trends=[
            series
            for metric in METRICS
            for series in build_series(metric, [row for row in rows if row["metric_type"] == metric])
        ],
        trends_complete=len(rows) < MAX_ROWS,
        medications=loaded.get("medications"),
        doses_logged=loaded.get("doses_logged"),
        missing_data=missing,
        unavailable_sections=list(errors),
    )


# Same as the copilot's search before it moved here: uploaded scans match loosely.
DOCUMENT_MATCH_THRESHOLD = 0.35


async def search_documents(user: CurrentUser, query: str, limit: int) -> DocumentSearchResult:
    """
    Passages of the patient's own uploaded documents that are closest to `query`. The database
    function filters on the caller's token (auth.uid()); each match is then confirmed to be theirs.
    """
    if not is_user_id(user.id):
        raise HealthDataError("The patient could not be identified.")
    try:
        vector = await generate_gemini_embedding(query)
    except HTTPException:
        logger.error("Could not embed a document search query")
        raise HealthDataError("Document search is temporarily unavailable.") from None
    found = await _request(
        user,
        "POST",
        "rpc/match_patient_documents",
        json={"query_embedding": vector, "match_threshold": DOCUMENT_MATCH_THRESHOLD, "match_count": limit},
    )
    if not isinstance(found, list):
        raise HealthDataError("The health records are temporarily unavailable.")
    if not found:
        return DocumentSearchResult(matches=[])
    ids = [str(row.get("id")) for row in found]
    if not all(is_user_id(value) for value in ids):
        logger.error("Document search returned rows without a valid id")
        raise HealthDataError("The health records are temporarily unavailable.")
    owned = {row["id"] for row in await _select(user, "document_embeddings", "id", [("id", f"in.({','.join(ids)})")], len(ids))}
    return DocumentSearchResult(
        matches=[
            DocumentMatch(
                document_id=str(row["document_id"]) if row.get("document_id") else None,
                category=(row.get("metadata") or {}).get("category") if isinstance(row.get("metadata"), dict) else None,
                text=str(row.get("chunk_content") or ""),
                similarity=round(float(row.get("similarity") or 0), 3),
            )
            for row in found
            if str(row.get("id")) in owned
        ]
    )


async def record_access(user: CurrentUser, resource_type: str, tool: str) -> None:
    """Adds the read to the patient's audit log. They may always read their own data, so a failure only warns."""
    body = {"p_action": "read", "p_resource_type": resource_type, "p_details": {"via": "mcp", "tool": tool}}
    try:
        await _request(user, "POST", "rpc/log_audit_event", json=body)
    except HealthDataError:
        logger.error("The audit log entry for %s could not be written", tool)


async def _latest_readings(user: CurrentUser) -> List[LatestReading]:
    newest = await asyncio.gather(*(_metric_rows(user, [metric], [], 1) for metric in METRICS))
    readings = []
    for metric, rows in zip(METRICS, newest):
        for row in rows:
            reading = LatestReading(metric=metric, unit=row["unit"], recorded_at=timestamp(row))
            if metric == "blood_pressure":
                reading.systolic, reading.diastolic = split_blood_pressure(row)
            else:
                reading.value = number(row["value_primary"])
            readings.append(reading)
    return readings


async def _doses_logged(user: CurrentUser, since: datetime) -> Dict[str, int]:
    filters = [("scheduled_time", f"gte.{since.isoformat()}"), ("order", "scheduled_time.desc")]
    return dict(Counter(row["status"] for row in await _select(user, "medication_logs", "status", filters)))


async def _metric_rows(user: CurrentUser, metrics: Sequence[str], filters: Filters, limit: int) -> List[Row]:
    filters = [("metric_type", f"in.({','.join(metrics)})"), ("order", "recorded_at.desc"), *filters]
    return await _select(user, "health_metrics", METRIC_COLUMNS, filters, limit)


async def _select(user: CurrentUser, table: str, columns: str, filters: Filters, limit: int = MAX_ROWS) -> List[Row]:
    """
    The caller's own rows. Row Level Security and the user_id filter already ensure that, and
    each row is checked once more, so that a policy or query mistake fails instead of leaking.
    """
    if not is_user_id(user.id):
        raise HealthDataError("The patient could not be identified.")
    params = [("select", f"user_id,{columns}"), ("user_id", f"eq.{user.id}"), *filters, ("limit", str(limit))]
    rows = await _request(user, "GET", table, params=params)
    if any(row.pop("user_id", None) != user.id for row in rows):
        logger.critical("Supabase returned rows of another user from %s. Check its Row Level Security.", table)
        raise HealthDataError("The health records are temporarily unavailable.")
    return rows


def is_user_id(value: Any) -> bool:
    """Supabase user ids are UUIDs. Checked before an id goes into a query."""
    try:
        return isinstance(value, str) and str(uuid.UUID(value)) == value.lower()
    except ValueError:
        return False


def supabase_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=15.0, verify=_certificates())


async def _request(user: CurrentUser, method: str, path: str, **kwargs: Any) -> Any:
    unavailable = "The health records are temporarily unavailable."
    url = f"{settings.SUPABASE_URL.rstrip('/')}/rest/v1/{path}"
    try:
        async with supabase_client() as client:
            response = await client.request(method, url, headers=user_headers(user), **kwargs)
        if response.is_success:
            return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.error("Supabase request to %s failed: %s", path, type(exc).__name__)
        raise HealthDataError(unavailable) from exc
    # The body can quote row values, so only the status is logged.
    logger.error("Supabase request to %s returned status %d", path, response.status_code)
    raise HealthDataError(unavailable)


@lru_cache(maxsize=1)
def _certificates() -> ssl.SSLContext:
    """Loading these takes a noticeable time, and a summary makes a dozen requests."""
    return httpx.create_ssl_context()


def _reading_fields(row: Row) -> Dict[str, Any]:
    # A deleted document leaves document_id empty, but the app writes "(Ref: ...)" only for scanned results.
    scanned = bool(row.get("document_id")) or "(Ref:" in (row.get("notes") or "")
    return {
        "unit": row["unit"],
        "recorded_at": row["recorded_at"],
        "source": "document" if scanned else "manual",
        # False is the column's default and typed-in readings never set it, so there it means nothing.
        "flagged_abnormal": True if row.get("is_abnormal") else (False if scanned else None),
        "reference_low": row.get("reference_low"),
        "reference_high": row.get("reference_high"),
        "notes": row.get("notes"),
    }


def _entries(value: Any, key: str) -> List[Row]:
    """Items of a JSON list column. The app stores objects, but handles plain strings too."""
    items = [{key: item} if isinstance(item, str) else item for item in value or []]
    return [item for item in items if isinstance(item, dict) and item.get(key)]


def _between(start: Optional[date], end: Optional[date]) -> Filters:
    """Whole days in UTC, both included."""
    filters = _since(datetime.combine(start, time.min, timezone.utc)) if start else []
    if end:
        last_moment = datetime.combine(end, time.max, timezone.utc)
        filters.append(("recorded_at", f"lte.{last_moment.isoformat()}"))
    return filters


def _since(moment: datetime) -> Filters:
    return [("recorded_at", f"gte.{moment.isoformat()}")]


def _age(birth: date) -> int:
    today = _now().date()
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))


def _now() -> datetime:
    return datetime.now(timezone.utc)
