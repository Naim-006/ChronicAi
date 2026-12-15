"""
The MCP server, called through the SDK's own client over HTTP.

Only Supabase is a fake. It holds the data of two patients and does not apply Row Level Security,
like it would not for a doctor whom both patients gave consent. So these tests fail if a query
forgets to ask for the signed-in patient only.
"""
import asyncio
import json
import logging
import time
from datetime import datetime, timedelta, timezone

import httpx
import httpx2
import pytest
from jose import jwt
from mcp import Client
from mcp.client.streamable_http import streamable_http_client

from app.config import settings
from app.core import auth
from app.mcp_server.server import create_app, create_server
from app.services.health_trends import build_series

URL = "https://project.supabase.test"
SECRET = "unit-test-secret"
ALICE = "aaaaaaaa-1111-4111-8111-111111111111"
BOB = "bbbbbbbb-2222-4222-8222-222222222222"
MCP_URL = "http://127.0.0.1:8001/mcp"
TOOL_ARGUMENTS = {
    "get_patient_profile": {},
    "get_glucose_readings": {},
    "get_blood_pressure": {},
    "get_medications": {},
    "get_health_trends": {"metric": "glucose"},
    "get_health_summary": {},
    "search_patient_documents": {"query": "kidney function"},
}


def ago(days, hour=8):
    moment = datetime.now(timezone.utc) - timedelta(days=days)
    return moment.replace(hour=hour, minute=0, second=0, microsecond=0).isoformat()


def day(days):
    return ago(days)[:10]


def metric(user, kind, value, days, **extra):
    row = {
        "user_id": user, "metric_type": kind, "document_id": None, "value_primary": value, "value_secondary": None,
        "unit": "mg/dL", "context": None, "reference_low": None, "reference_high": None, "is_abnormal": False,
        "recorded_at": ago(days), "notes": None,
    }
    return {**row, **extra}


def medicine(user, name, status, **extra):
    row = {
        "user_id": user, "name": name, "generic_name": None, "strength": None, "dosage": "1 tablet",
        "frequency": "Once daily", "route": "Oral", "instructions": None, "start_date": day(100), "end_date": None,
        "prescribing_doctor": None, "related_condition": None, "status": status, "created_at": ago(100),
    }
    return {**row, **extra}


def document(user, text, number=1):
    return {
        "id": f"{user[:8]}-dddd-4ddd-8ddd-{number:012d}", "user_id": user, "document_id": f"{user[:8]}-eeee-4eee-8eee-000000000001",
        "chunk_index": number, "chunk_content": text, "metadata": {"category": "lab_report"},
    }


class FakeSupabase:
    """Answers the part of PostgREST that the server uses, filters included."""

    def __init__(self):
        self.requests = []
        self.session_checks = []
        self.signed_out = set()
        self.auth_outage = False
        self.ignore_user_filter = False
        self.broken = {}
        self.tables = {
            "health_profiles": [
                {
                    "user_id": ALICE, "full_name": "Alice", "date_of_birth": "1980-01-31", "sex": "female",
                    "blood_group": "O+", "height_cm": 160, "weight_kg": 62.5,
                    "allergies": [{"id": "1", "substance": "Penicillin", "severity": "severe"}, "Peanuts", {"id": "2"}],
                    "chronic_conditions": [{"name": "Hypertension", "status": "active", "notes": "private note"}],
                    "preferences": {"gemini_api_key": "PATIENT-SECRET"}, "emergency_contact": {"phone": "PHONE-SECRET"},
                },
                {"user_id": BOB, "full_name": "Bob", "allergies": [], "chronic_conditions": []},
            ],
            "health_metrics": [],
            "medications": [],
            "medication_logs": [],
            "document_embeddings": [document(ALICE, "Alice lab report: creatinine 0.9 mg/dL")],
        }

    def add(self, table, *rows):
        self.tables[table].extend(rows)

    def respond(self, request):
        if request.url.path == "/auth/v1/user":
            return self.session(request)
        if request.url.path.endswith(":embedContent"):  # The MCP server embeds document search queries.
            return httpx.Response(200, json={"embedding": {"values": [0.1] * settings.EMBEDDING_DIMENSIONS}})
        self.requests.append(request)
        path = request.url.path.removeprefix("/rest/v1/")
        if path in self.broken:
            outcome = self.broken[path]
            if isinstance(outcome, Exception):
                raise outcome
            return outcome
        if path == "rpc/log_audit_event":
            return httpx.Response(200, json="cccccccc-3333-4333-8333-333333333333")
        if path == "rpc/match_patient_documents":
            # The real function filters on auth.uid(). A broken one would not.
            caller = jwt.get_unverified_claims(request.headers["authorization"].removeprefix("Bearer "))["sub"]
            count = json.loads(request.content)["match_count"]
            rows = [row for row in self.tables["document_embeddings"] if self.ignore_user_filter or row["user_id"] == caller]
            return httpx.Response(200, json=[
                {key: row[key] for key in ("id", "document_id", "chunk_index", "chunk_content", "metadata")} | {"similarity": 0.8}
                for row in rows[:count]
            ])

        rows = self.tables[path]
        params = request.url.params.multi_items()
        compare = {
            "eq": lambda value, wanted: str(value) == wanted,
            "in": lambda value, wanted: str(value) in wanted.strip("()").split(","),
            "gte": lambda value, wanted: datetime.fromisoformat(value) >= datetime.fromisoformat(wanted),
            "lte": lambda value, wanted: datetime.fromisoformat(value) <= datetime.fromisoformat(wanted),
        }
        for column, condition in params:
            if column == "user_id" and self.ignore_user_filter:
                continue  # Like a database whose Row Level Security is off, queried without the filter.
            if column not in ("select", "order", "limit"):
                operator, wanted = condition.split(".", 1)
                rows = [row for row in rows if compare[operator](row[column], wanted)]
        options = dict(params)
        if "order" in options:
            column, _, direction = options["order"].partition(".")
            rows = sorted(rows, key=lambda row: row[column], reverse=direction == "desc")
        columns = options["select"].split(",")
        rows = [{column: row.get(column) for column in columns} for row in rows[: int(options["limit"])]]
        return httpx.Response(200, json=rows)

    def session(self, request):
        """Supabase's view of the session: it knows about sign-outs that the token cannot show."""
        self.session_checks.append(request)
        if self.auth_outage:
            return httpx.Response(503)
        user = jwt.get_unverified_claims(request.headers["authorization"].removeprefix("Bearer "))["sub"]
        if user in self.signed_out:
            return httpx.Response(403, json={"msg": "Session not found"})
        return httpx.Response(200, json={"id": user, "aud": "authenticated"})

    @property
    def reads(self):
        return [request for request in self.requests if request.method == "GET"]

    @property
    def audit_entries(self):
        return [json.loads(r.content) for r in self.requests if r.url.path.endswith("log_audit_event")]


@pytest.fixture(autouse=True)
def supabase(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", URL)
    monkeypatch.setattr(settings, "SUPABASE_ANON_KEY", "anon-key")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "service-key")
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", SECRET)
    monkeypatch.setattr(settings, "MCP_SERVER_URL", MCP_URL)
    monkeypatch.setattr(auth, "_jwks", {})
    monkeypatch.setattr(auth, "_jwks_fetched_at", None)
    fake = FakeSupabase()
    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(fake.respond), **kw))
    return fake


def token(user=ALICE, **claims):
    payload = {
        "sub": user, "aud": "authenticated", "iss": f"{URL}/auth/v1", "exp": int(time.time()) + 600,
        "role": "authenticated", **claims,
    }
    return jwt.encode(payload, SECRET, algorithm="HS256")


def run(work, user=ALICE):
    """Runs `work(client)` with an MCP client that is signed in as `user`."""

    async def session():
        app = create_app()
        async with app.router.lifespan_context(app):
            return await with_client(app, work, user)

    return asyncio.run(session())


async def with_client(app, work, user):
    headers = {"Authorization": f"Bearer {token(user)}"}
    async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), headers=headers) as http:
        async with Client(streamable_http_client(MCP_URL, http_client=http)) as client:
            return await work(client)


def call(tool, user=ALICE, **arguments):
    return run(lambda client: client.call_tool(tool, arguments), user)


def data(tool, user=ALICE, **arguments):
    result = call(tool, user, **arguments)
    assert not result.is_error, result.content
    return result.structured_content


def numbers(value):
    """Every number in a tool's structured result, at any depth."""
    if isinstance(value, dict):
        return [found for inner in value.values() for found in numbers(inner)]
    if isinstance(value, list):
        return [found for inner in value for found in numbers(inner)]
    return [value] if isinstance(value, (int, float)) and not isinstance(value, bool) else []


def error(tool, **arguments):
    result = call(tool, **arguments)
    assert result.is_error
    return result.content[0].text


def post(headers, method="tools/list", params=None):
    async def send():
        app = create_app()
        async with app.router.lifespan_context(app):
            async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), headers=headers) as http:
                body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
                return await http.post(MCP_URL, json=body, headers={"Accept": "application/json, text/event-stream"})

    return asyncio.run(send())


# --- The server ---

def test_exactly_the_six_read_only_tools_are_offered():
    tools = run(lambda client: client.list_tools()).tools
    assert {tool.name for tool in tools} == set(TOOL_ARGUMENTS)
    for tool in tools:
        assert tool.annotations.read_only_hint and not tool.annotations.destructive_hint
        assert tool.description and tool.output_schema
        assert tool.input_schema["additionalProperties"] is False
        assert not any("patient" in name or "user" in name for name in tool.input_schema["properties"])


def test_server_does_not_start_without_supabase(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    with pytest.raises(RuntimeError, match="SUPABASE_URL"):
        create_server()


# --- Authentication and authorization ---

@pytest.mark.parametrize(
    "header",
    [
        None,
        "Bearer not-a-token",
        f"Bearer {jwt.encode({'sub': ALICE, 'aud': 'authenticated'}, 'other-secret', algorithm='HS256')}",
        "expired",
        "wrong audience",
    ],
)
def test_callers_without_a_valid_token_are_refused(supabase, header):
    if header == "expired":
        header = f"Bearer {token(exp=int(time.time()) - 10)}"
    elif header == "wrong audience":
        header = f"Bearer {token(aud='something-else')}"
    response = post({"Authorization": header} if header else {})
    assert response.status_code == 401
    assert "resource_metadata" in response.headers["www-authenticate"]
    assert supabase.requests == []


def test_requests_for_another_host_are_refused():
    assert post({"Authorization": f"Bearer {token()}", "Host": "evil.test"}).status_code == 421


@pytest.mark.parametrize("tool, arguments", TOOL_ARGUMENTS.items())
def test_every_tool_reads_only_the_signed_in_patient_as_that_patient(supabase, tool, arguments):
    supabase.add("health_metrics", metric(BOB, "glucose", 999, 1), metric(BOB, "blood_pressure", 999, 1))
    supabase.add("medications", medicine(BOB, "Bob's medicine", "active"))
    supabase.add("medication_logs", {"user_id": BOB, "status": "taken", "scheduled_time": ago(1)})

    structured = data(tool, **arguments)
    result = json.dumps(structured)

    # Bob's readings are numbers. Compare numbers: the text also holds timestamps from the real clock,
    # whose microseconds can contain "999".
    assert "Bob" not in result and 999 not in numbers(structured) and "taken" not in result
    assert supabase.reads
    for request in supabase.reads:
        assert request.url.params.get_list("user_id") == [f"eq.{ALICE}"]
    for request in supabase.requests:
        assert request.headers["apikey"] == "anon-key"
        sent = jwt.get_unverified_claims(request.headers["authorization"].removeprefix("Bearer "))
        assert sent["sub"] == ALICE


@pytest.mark.parametrize("tool, arguments", TOOL_ARGUMENTS.items())
@pytest.mark.parametrize("name", ["patient_id", "user_id"])
def test_a_patient_id_from_the_model_is_refused(supabase, tool, arguments, name):
    message = error(tool, **arguments, **{name: BOB})
    assert name in message
    assert supabase.requests == []


def test_simultaneous_patients_are_not_mixed_up():
    async def name(client):
        result = await client.call_tool("get_patient_profile", {})
        return result.structured_content["profile"]["full_name"]

    async def everyone():
        app = create_app()
        async with app.router.lifespan_context(app):
            return await asyncio.gather(*(with_client(app, name, user) for user in [ALICE, BOB] * 10))

    assert asyncio.run(everyone()) == ["Alice", "Bob"] * 10


@pytest.mark.parametrize("tool, arguments", TOOL_ARGUMENTS.items())
def test_only_the_audit_log_is_written_and_without_health_data(supabase, tool, arguments):
    data(tool, **arguments)
    # match_patient_documents only reads; PostgREST takes its vector argument in a POST body.
    reading_functions = {"/rest/v1/rpc/match_patient_documents"}
    assert [
        request.url.path for request in supabase.requests
        if request.method != "GET" and request.url.path not in reading_functions
    ] == ["/rest/v1/rpc/log_audit_event"]
    (entry,) = supabase.audit_entries
    assert entry["p_action"] == "read" and entry["p_details"] == {"via": "mcp", "tool": tool}


def test_patient_still_gets_an_answer_if_the_audit_log_is_down(supabase, caplog):
    supabase.broken["rpc/log_audit_event"] = httpx.Response(500)
    assert data("get_patient_profile")["found"]
    assert "audit log entry for get_patient_profile could not be written" in caplog.text


# --- Failures ---

@pytest.mark.parametrize(
    "tool, table",
    [
        ("get_patient_profile", "health_profiles"),
        ("get_glucose_readings", "health_metrics"),
        ("get_blood_pressure", "health_metrics"),
        ("get_medications", "medications"),
        ("get_health_trends", "health_metrics"),
    ],
)
@pytest.mark.parametrize(
    "outcome", [httpx.Response(500, text="SECRET DETAIL"), httpx.ConnectError("SECRET DETAIL"), httpx.Response(200, text="x")]
)
def test_a_failure_is_not_reported_as_no_data(supabase, caplog, tool, table, outcome):
    supabase.broken[table] = outcome
    message = error(tool, **TOOL_ARGUMENTS[tool])
    assert "temporarily unavailable" in message and "not mean that there is no data" in message
    assert "SECRET DETAIL" not in message + caplog.text
    assert supabase.audit_entries == []


def test_rows_in_an_unexpected_format_do_not_leak(supabase, caplog):
    supabase.add("medications", medicine(ALICE, "SECRET MEDICINE", "active", dosage=None))
    message = error("get_medications")
    assert "could not be read" in message
    assert "SECRET MEDICINE" not in message + caplog.text


def test_logs_contain_neither_ids_nor_health_data(supabase, caplog):
    caplog.set_level(logging.INFO)
    supabase.add("health_metrics", metric(ALICE, "glucose", 123.4, 1))
    data("get_glucose_readings")
    assert "get_glucose_readings succeeded" in caplog.text
    assert ALICE not in caplog.text and "123.4" not in caplog.text


# --- get_patient_profile ---

def test_profile(supabase):
    result = data("get_patient_profile")
    profile = result["profile"]
    today = datetime.now(timezone.utc).date()
    assert result["found"] and profile["full_name"] == "Alice" and profile["weight_kg"] == 62.5
    assert profile["age_years"] == today.year - 1980 - ((today.month, today.day) < (1, 31))
    assert [item["substance"] for item in profile["allergies"]] == ["Penicillin", "Peanuts"]
    assert "date_of_birth" not in profile and "1980" not in json.dumps(result)
    assert profile["chronic_conditions"] == [{"name": "Hypertension", "status": "active", "diagnosed_date": None}]


def test_profile_never_asks_for_the_api_key_or_emergency_contact(supabase):
    result = json.dumps(data("get_patient_profile"))
    assert "SECRET" not in result
    columns = supabase.reads[0].url.params["select"]
    assert "preferences" not in columns and "emergency_contact" not in columns and "*" not in columns


def test_profile_that_does_not_exist(supabase):
    supabase.tables["health_profiles"] = []
    assert data("get_patient_profile") == {"found": False, "profile": None}


# --- get_glucose_readings ---

def test_glucose_readings(supabase):
    supabase.add(
        "health_metrics",
        metric(ALICE, "glucose", 110, 3, context="fasting"),
        metric(ALICE, "glucose", 210, 2, document_id="d", is_abnormal=True, notes="Glucose (Ref: 70-99)"),
        metric(ALICE, "glucose", 95, 1, notes="Blood sugar (Ref: 70-99)"),
        metric(ALICE, "hba1c", 7, 1, unit="%"),
    )
    result = data("get_glucose_readings")
    assert [item["value"] for item in result["readings"]] == [95, 210, 110]
    assert [item["source"] for item in result["readings"]] == ["document", "document", "manual"]
    # Nobody assessed the reading that was typed in, so it must not look normal.
    assert [item["flagged_abnormal"] for item in result["readings"]] == [False, True, None]
    assert result["has_more"] is False


def test_glucose_filters(supabase):
    supabase.add("health_metrics", *(metric(ALICE, "glucose", n, n, context="fasting") for n in range(1, 8)))
    supabase.add("health_metrics", metric(ALICE, "glucose", 50, 3, context="bedtime"))

    period = data("get_glucose_readings", start_date=day(4), end_date=day(2), context="fasting")
    assert [item["value"] for item in period["readings"]] == [2, 3, 4]

    newest = data("get_glucose_readings", limit=2)
    assert [item["value"] for item in newest["readings"]] == [1, 2] and newest["has_more"] is True


def test_no_glucose_readings():
    assert data("get_glucose_readings") == {"readings": [], "has_more": False}


@pytest.mark.parametrize(
    "arguments, problem",
    [
        ({"limit": 0}, "limit"),
        ({"limit": 101}, "limit"),
        ({"context": "after lunch"}, "context"),
        ({"start_date": "yesterday"}, "start_date"),
        ({"start_date": "2026-02-02", "end_date": "2026-02-01"}, "start_date must not be after end_date"),
    ],
)
@pytest.mark.parametrize("tool", ["get_glucose_readings", "get_blood_pressure"])
def test_invalid_reading_arguments(supabase, tool, arguments, problem):
    assert problem in error(tool, **arguments)
    assert supabase.requests == []


# --- get_blood_pressure ---

def test_blood_pressure_marks_incomplete_readings(supabase):
    supabase.add(
        "health_metrics",
        metric(ALICE, "blood_pressure", 190, 1, value_secondary=110, unit="mmHg"),
        metric(ALICE, "blood_pressure", 152, 2, unit="mmHg", notes="Blood Pressure (Ref: <120/80)"),
        metric(ALICE, "blood_pressure", 94, 3, unit="mmHg", notes="Diastolic Blood Pressure (Ref: <80)"),
    )
    readings = data("get_blood_pressure")["readings"]
    assert [(r["systolic"], r["diastolic"], r["complete"]) for r in readings] == [
        (190, 110, True), (152, None, False), (None, 94, False),
    ]
    assert readings[0]["flagged_abnormal"] is None


def test_blood_pressure_filters(supabase):
    supabase.add("health_metrics", *(metric(ALICE, "blood_pressure", 100 + n, n, unit="mmHg") for n in range(1, 5)))
    result = data("get_blood_pressure", start_date=day(3), limit=2)
    assert [item["systolic"] for item in result["readings"]] == [101, 102] and result["has_more"] is True


# --- get_medications ---

def test_medications_keep_unconfirmed_prescriptions_apart(supabase):
    supabase.add(
        "medications",
        medicine(ALICE, "Amlodipine", "active"),
        medicine(ALICE, "Amoxicillin", "active", end_date=day(5)),
        medicine(ALICE, "Metformin", "needs_confirmation"),
        medicine(ALICE, "Old", "completed"),
    )
    result = data("get_medications")
    assert {item["name"]: item["past_end_date"] for item in result["medications"]} == {
        "Amlodipine": False, "Amoxicillin": True,
    }
    assert [item["name"] for item in result["awaiting_confirmation"]] == ["Metformin"]

    assert [item["name"] for item in data("get_medications", status="completed")["medications"]] == ["Old"]
    everything = data("get_medications", status="all")
    assert len(everything["medications"]) == 3 and len(everything["awaiting_confirmation"]) == 1


def test_invalid_medication_status(supabase):
    assert "status" in error("get_medications", status="stopped")
    assert supabase.requests == []


# --- get_health_trends ---

def test_trend(supabase):
    supabase.add("health_metrics", *(metric(ALICE, "weight", 80 - n, 30 - n, unit="kg") for n in range(0, 10, 2)))
    supabase.add("health_metrics", metric(ALICE, "weight", 200, 100, unit="kg"))
    result = data("get_health_trends", metric="weight", days=60)
    (series,) = result["series"]
    assert (series["count"], series["first"]["value"], series["latest"]["value"]) == (5, 80, 72)
    assert (series["average"], series["minimum"], series["maximum"], series["change"]) == (76, 72, 80, -8)
    assert series["direction"] == "falling" and result["complete"] is True


def test_trend_without_readings():
    assert data("get_health_trends", metric="spo2")["series"] == []


@pytest.mark.parametrize("arguments", [{}, {"metric": "mood"}, {"metric": "glucose", "days": 366}])
def test_invalid_trend_arguments(supabase, arguments):
    assert error("get_health_trends", **arguments)
    assert supabase.requests == []


@pytest.mark.parametrize(
    "values, direction",
    [
        ([100, 120], "not_enough_data"),
        ([100, 101, 99, 100], "stable"),
        ([100, 110, 120], "rising"),
        ([120, 110, 100], "falling"),
        ([100, 100, 100, 100, 100, 100, 100, 112], "rising"),
        ([130, 100, 100, 100, 100, 100, 100, 130], "stable"),
    ],
)
def test_direction(values, direction):
    rows = [metric(ALICE, "glucose", value, len(values) - n) for n, value in enumerate(values)]
    assert build_series("glucose", rows)[0].direction == direction


def test_readings_at_one_moment_have_no_direction():
    assert build_series("glucose", [metric(ALICE, "glucose", v, 1) for v in (90, 100, 110)])[0].direction == "not_enough_data"


def test_only_comparable_readings_share_a_series():
    rows = [
        metric(ALICE, "glucose", 100, 1, context="fasting"),
        metric(ALICE, "glucose", 110, 2, context="fasting", unit="MG/DL"),
        metric(ALICE, "glucose", 180, 2, context="postprandial"),
        metric(ALICE, "glucose", 5.5, 3, context="fasting", unit="mmol/L"),
        metric(ALICE, "glucose", 15, 3, notes="Urine Glucose (Ref: 0-15)"),
    ]
    series = {(item.unit.lower(), item.context): item.count for item in build_series("glucose", rows)}
    assert series == {("mg/dl", "fasting"): 2, ("mg/dl", "postprandial"): 1, ("mmol/l", "fasting"): 1}


def test_blood_pressure_has_a_series_for_each_value():
    rows = [metric(ALICE, "blood_pressure", 120 + n, n, value_secondary=80, unit="mmHg") for n in (1, 2)]
    rows.append(metric(ALICE, "blood_pressure", 130, 3, unit="mmHg"))
    assert {item.measurement: item.count for item in build_series("blood_pressure", rows)} == {
        "systolic": 3, "diastolic": 2,
    }


# --- get_health_summary ---

def test_summary(supabase):
    supabase.add(
        "health_metrics",
        *(metric(ALICE, "glucose", 100, n) for n in (1, 2, 3)),
        metric(ALICE, "blood_pressure", 150, 1, value_secondary=95, unit="mmHg"),
        metric(ALICE, "hba1c", 6.9, 80, unit="%"),
    )
    supabase.add("medications", medicine(ALICE, "Amlodipine", "active"))
    supabase.add(
        "medication_logs",
        *({"user_id": ALICE, "status": "taken", "scheduled_time": ago(days)} for days in (1, 2, 50)),
    )
    result = data("get_health_summary")

    assert result["profile"]["full_name"] == "Alice"
    latest = {item["metric"]: item for item in result["latest_readings"]}
    assert latest["glucose"]["value"] == 100
    assert (latest["blood_pressure"]["systolic"], latest["blood_pressure"]["diastolic"]) == (150, 95)
    assert latest["hba1c"]["value"] == 6.9  # Older than the period, but still the newest one.
    assert {item["measurement"] for item in result["trends"]} == {"glucose", "systolic", "diastolic"}
    assert result["medications"]["medications"][0]["name"] == "Amlodipine"
    assert result["doses_logged"] == {"taken": 2}
    assert result["missing_data"] == ["weight", "heart_rate", "spo2", "temperature"]
    assert result["unavailable_sections"] == []


def test_summary_of_a_new_patient_lists_what_is_missing(supabase):
    supabase.tables["health_profiles"] = []
    result = data("get_health_summary")
    assert "profile" in result["missing_data"] and "active medications" in result["missing_data"]
    assert result["unavailable_sections"] == []


def test_summary_names_the_parts_that_failed(supabase):
    supabase.broken["medications"] = httpx.Response(500)
    result = data("get_health_summary")
    assert result["unavailable_sections"] == ["medications"]
    assert result["medications"] is None and "active medications" not in result["missing_data"]
    assert result["profile"]["full_name"] == "Alice"


def test_summary_fails_if_nothing_could_be_loaded(supabase):
    for table in supabase.tables:
        supabase.broken[table] = httpx.Response(503)
    assert "temporarily unavailable" in error("get_health_summary")


def test_invalid_summary_arguments(supabase):
    assert "days" in error("get_health_summary", days=0)
    assert supabase.requests == []
