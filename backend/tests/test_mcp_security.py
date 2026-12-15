"""
Security of the MCP server: one patient can never read another patient's records.

The fake Supabase from test_mcp_server holds two patients and does not apply Row Level Security,
so only the server's own checks stand between them. Some tests also make it ignore the patient
filter, as a misconfigured database would, to show the last check still holds.
"""
import asyncio
import json
import logging
import time

import pytest
from jose import jwt

from tests.test_mcp_server import (  # noqa: F401  `supabase` is a fixture
    ALICE,
    BOB,
    SECRET,
    TOOL_ARGUMENTS,
    URL,
    call,
    data,
    error,
    document,
    medicine,
    metric,
    post,
    supabase,
    token,
)

PATIENTS = {ALICE: "Alice", BOB: "Bob"}
VALUES = {ALICE: 111, BOB: 222}
LIST_TOOLS = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}


@pytest.fixture
def two_patients(supabase):
    """Both patients have every kind of record, each marked with their own name or number."""
    for user, name in PATIENTS.items():
        value = VALUES[user]
        supabase.add(
            "health_metrics",
            metric(user, "glucose", value, 1, notes=f"{name} glucose"),
            metric(user, "glucose", value, 2, notes=f"{name} glucose"),
            metric(user, "blood_pressure", value, 1, value_secondary=value, unit="mmHg", notes=f"{name} BP"),
        )
        supabase.add("medications", medicine(user, f"{name} medicine", "active", instructions=f"{name} only"))
        supabase.add("medication_logs", {"user_id": user, "status": f"taken-by-{name}", "scheduled_time": metric(user, "glucose", 0, 1)["recorded_at"]})
        supabase.add("document_embeddings", document(user, f"{name} lab report: value {value}", 2))
    return supabase


def leaked(result, other):
    text = json.dumps(result)
    return PATIENTS[other] in text or str(VALUES[other]) in text or other in text


@pytest.mark.parametrize("tool, arguments", TOOL_ARGUMENTS.items())
@pytest.mark.parametrize("user, other", [(ALICE, BOB), (BOB, ALICE)])
def test_each_patient_sees_only_their_own_records(two_patients, tool, arguments, user, other):
    result = data(tool, user, **arguments)
    assert not leaked(result, other)
    if tool != "get_medications":
        assert PATIENTS[user] in json.dumps(result) or str(VALUES[user]) in json.dumps(result)


@pytest.mark.parametrize("tool, arguments", TOOL_ARGUMENTS.items())
def test_a_misconfigured_database_fails_instead_of_leaking(two_patients, caplog, tool, arguments):
    # Bob asks; Alice's rows were stored first, so a query without the filter returns hers first.
    two_patients.ignore_user_filter = True
    result = call(tool, BOB, **arguments)
    if result.is_error:
        assert "temporarily unavailable" in result.content[0].text
    else:  # The summary reports the parts it could not load.
        assert result.structured_content["unavailable_sections"]
    assert not leaked(result.structured_content or result.content[0].text, ALICE)
    assert "returned rows of another user" in caplog.text


# --- Identity comes from the verified token, never from Gemini ---

@pytest.mark.parametrize(
    "name", ["patient_id", "patientId", "PATIENT_ID", "user_id", "userId", "uid", "role", "doctor_id", "authorization"]
)
@pytest.mark.parametrize("tool, arguments", TOOL_ARGUMENTS.items())
def test_arguments_naming_a_patient_or_a_role_are_refused(two_patients, tool, arguments, name):
    message = error(tool, **arguments, **{name: BOB})
    assert "Extra inputs are not permitted" in message
    assert two_patients.requests == []


@pytest.mark.parametrize(
    "tool, arguments",
    [
        ("get_glucose_readings", {"context": BOB}),
        ("get_glucose_readings", {"start_date": BOB}),
        ("get_blood_pressure", {"end_date": f"2026-01-01,user_id.eq.{BOB}"}),
        ("get_medications", {"status": f"active,user_id=eq.{BOB}"}),
        ("get_health_trends", {"metric": f"glucose&user_id=eq.{BOB}"}),
        ("get_health_summary", {"days": BOB}),
    ],
)
def test_another_patient_cannot_be_smuggled_into_a_parameter(two_patients, tool, arguments):
    assert error(tool, **arguments)
    assert two_patients.requests == []


def test_claims_in_the_token_naming_another_patient_are_ignored(two_patients):
    forged_claims = {"patient_id": BOB, "user_id": BOB, "app_metadata": {"patient_id": BOB}}
    signed = token(ALICE, **forged_claims)

    async def profile(client):
        return (await client.call_tool("get_patient_profile", {})).structured_content

    import httpx2
    from mcp import Client
    from mcp.client.streamable_http import streamable_http_client

    from app.mcp_server.server import create_app

    async def run():
        app = create_app()
        async with app.router.lifespan_context(app):
            transport = httpx2.ASGITransport(app=app)
            async with httpx2.AsyncClient(transport=transport, headers={"Authorization": f"Bearer {signed}"}) as http:
                async with Client(streamable_http_client("http://127.0.0.1:8001/mcp", http_client=http)) as client:
                    return await profile(client)

    assert asyncio.run(run())["profile"]["full_name"] == "Alice"


@pytest.mark.parametrize(
    "bearer",
    [
        # Bob's id, signed with a key that is not the project's
        jwt.encode({"sub": BOB, "aud": "authenticated", "iss": f"{URL}/auth/v1", "exp": int(time.time()) + 600},
                   "attacker-key", algorithm="HS256"),
        # Bob's id, not signed at all
        jwt.encode({"sub": BOB, "aud": "authenticated"}, "", algorithm="HS256").rsplit(".", 1)[0] + ".",
        # Signed, but the id is not a Supabase user id
        "not-uuid",
    ],
)
def test_forged_identities_are_refused(two_patients, bearer):
    if bearer == "not-uuid":
        bearer = jwt.encode(
            {"sub": f"{ALICE},{BOB}", "aud": "authenticated", "iss": f"{URL}/auth/v1", "exp": int(time.time()) + 600},
            SECRET, algorithm="HS256",
        )
    assert post({"Authorization": f"Bearer {bearer}"}).status_code == 401
    assert two_patients.requests == []


# --- Sessions ---

def test_a_signed_out_patient_is_refused_although_the_token_has_not_expired(two_patients):
    assert post({"Authorization": f"Bearer {token(ALICE)}"}).status_code == 200
    two_patients.signed_out.add(ALICE)
    assert post({"Authorization": f"Bearer {token(ALICE)}"}).status_code == 401
    assert post({"Authorization": f"Bearer {token(BOB)}"}).status_code == 200
    assert two_patients.requests == []


def test_the_session_must_belong_to_the_token(two_patients, monkeypatch):
    original = two_patients.session

    def someone_else(request):
        response = original(request)
        return type(response)(200, json={"id": BOB})

    monkeypatch.setattr(two_patients, "session", someone_else)
    assert post({"Authorization": f"Bearer {token(ALICE)}"}).status_code == 401


def test_without_supabase_nobody_gets_in(two_patients):
    two_patients.auth_outage = True
    response = post({"Authorization": f"Bearer {token(ALICE)}"})
    assert response.status_code == 503 and response.headers["retry-after"]
    assert two_patients.requests == []


def test_every_request_is_checked_again(two_patients):
    data("get_patient_profile")
    data("get_patient_profile")
    assert len(two_patients.session_checks) >= 2


# --- Exposure ---

def test_responses_hold_no_identifiers_secrets_or_tokens(two_patients):
    signed = token(ALICE)
    for tool, arguments in TOOL_ARGUMENTS.items():
        text = json.dumps(data(tool, **arguments))
        for secret in (ALICE, signed, "PATIENT-SECRET", "PHONE-SECRET", "1980-01-31", "user_id"):
            assert secret not in text, (tool, secret)


def test_logs_hold_no_identifiers_tokens_or_health_data(two_patients, caplog):
    caplog.set_level(logging.DEBUG)
    for tool, arguments in TOOL_ARGUMENTS.items():
        data(tool, **arguments)
    error("get_patient_profile", patient_id=BOB)
    two_patients.broken["medications"] = Exception("SECRET detail")
    call("get_medications")
    # Only what the server logs. The test's own MCP client logs the arguments it sends.
    logged = "\n".join(
        record.getMessage()
        for record in caplog.records
        if record.name.startswith(("app.", "mcp.server", "uvicorn", "starlette")) or record.name in ("httpx", "httpcore")
    )
    assert "get_medications failed" in logged
    for secret in (ALICE, BOB, token(ALICE)[:40], "Alice", "111", "SECRET detail", "eyJ"):
        assert secret not in logged, secret


@pytest.mark.parametrize("user_id", ["", "not-a-uuid", f"{ALICE},{BOB}", f"{ALICE}&user_id=eq.{BOB}", f"{ALICE.upper()}x"])
def test_the_query_layer_refuses_an_id_that_is_not_a_user_id(two_patients, user_id):
    from app.core.auth import CurrentUser
    from app.services import health_data

    with pytest.raises(health_data.HealthDataError):
        asyncio.run(health_data.get_profile(CurrentUser(id=user_id, access_token=token(ALICE))))
    assert two_patients.requests == []
