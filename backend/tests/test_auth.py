"""Token verification, admin gating and patient scoping for the API."""
import asyncio
import time

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jose import jwk, jwt

from app.config import Settings, settings
from app.core import auth
from app.main import app
from app.routers import rag

URL = "https://project.supabase.test"
SECRET = "unit-test-secret"
PATIENT = "11111111-1111-4111-8111-111111111111"
DOCUMENT = "22222222-2222-4222-8222-222222222222"
PARSE = "/api/v1/scheduler/parse-schedule"
BODY = {"frequency_text": "1 tablet BD"}


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", URL)
    monkeypatch.setattr(settings, "SUPABASE_ANON_KEY", "anon-key")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "service-key")
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", SECRET)
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "admin@chronicai.test")
    monkeypatch.setattr(auth, "_jwks", {})
    monkeypatch.setattr(auth, "_jwks_fetched_at", None)


@pytest.fixture
def client():
    return TestClient(app)


def claims(**overrides):
    base = {
        "sub": PATIENT,
        "aud": "authenticated",
        "iss": f"{URL}/auth/v1",
        "exp": int(time.time()) + 600,
        "email": "patient@chronicai.test",
        "role": "authenticated",
    }
    base.update(overrides)
    return {k: v for k, v in base.items() if v is not None}


def bearer(payload=None, key=SECRET, algorithm="HS256", headers=None):
    token = jwt.encode(payload or claims(), key, algorithm=algorithm, headers=headers)
    return {"Authorization": f"Bearer {token}"}


def ec_keypair(kid):
    private = ec.generate_private_key(ec.SECP256R1())
    pem = private.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ).decode()
    public_pem = private.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()
    public = jwk.construct(public_pem, "ES256").to_dict()
    public = {k: v.decode() if isinstance(v, bytes) else v for k, v in public.items()}
    return pem, {**public, "kid": kid}


def test_valid_token_accepted(client):
    assert client.post(PARSE, json=BODY, headers=bearer()).status_code == 200


@pytest.mark.parametrize(
    "headers",
    [
        bearer(key="wrong-secret"),
        bearer(claims(exp=int(time.time()) - 10)),
        bearer(claims(exp=None)),
        bearer(claims(aud="anon")),
        bearer(claims(aud=None)),
        bearer(claims(iss="https://other-project.supabase.test/auth/v1")),
        bearer(claims(sub=None)),
        {"Authorization": "Bearer not-a-jwt"},
        {},
    ],
    ids=["signature", "expired", "no-exp", "audience", "no-aud", "issuer", "no-sub", "garbage", "missing"],
)
def test_bad_tokens_rejected(client, headers):
    assert client.post(PARSE, json=BODY, headers=headers).status_code == 401


def test_forged_token_rejected_when_no_secret_is_set(client, monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "")
    assert client.post(PARSE, json=BODY, headers=bearer(key="anything")).status_code == 401


def test_unconfigured_server_fails_closed(client, monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    assert client.post(PARSE, json=BODY, headers=bearer()).status_code == 503


def test_es256_signing_keys(client, monkeypatch):
    pem, public = ec_keypair("key-1")
    other_pem, _ = ec_keypair("key-1")
    monkeypatch.setattr(auth, "_jwks", {"key-1": public})
    monkeypatch.setattr(auth, "_jwks_fetched_at", time.monotonic())

    def status(key, kid):
        headers = bearer(key=key, algorithm="ES256", headers={"kid": kid})
        return client.post(PARSE, json=BODY, headers=headers).status_code

    assert status(pem, "key-1") == 200
    assert status(other_pem, "key-1") == 401
    assert status(pem, "unknown") == 401


@pytest.mark.parametrize("secret", [SECRET, ""])
def test_public_signing_key_cannot_be_used_as_an_hs256_secret(client, monkeypatch, secret):
    """Algorithm confusion (PYSEC-2026-4298 in python-jose): HS256 signed with the published public key."""
    import base64, hashlib, hmac, json

    _, public = ec_keypair("key-1")
    monkeypatch.setattr(auth, "_jwks", {"key-1": public})
    monkeypatch.setattr(auth, "_jwks_fetched_at", time.monotonic())
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", secret)
    key = serialization.load_pem_public_key(jwk.construct(public, "ES256").to_pem())
    der = key.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    pem = key.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)

    def b64(data: bytes) -> bytes:
        return base64.urlsafe_b64encode(data).rstrip(b"=")

    # Signed by hand: python-jose refuses PEM keys for HS256 when encoding, not every form when decoding.
    for hmac_key in (pem, der, base64.b64encode(der)):
        for header in ({"alg": "HS256", "typ": "JWT", "kid": "key-1"}, {"alg": "HS256", "typ": "JWT"}):
            signing_input = b64(json.dumps(header).encode()) + b"." + b64(json.dumps(claims()).encode())
            signature = b64(hmac.new(hmac_key, signing_input, hashlib.sha256).digest())
            token = (signing_input + b"." + signature).decode()
            response = client.post(PARSE, json=BODY, headers={"Authorization": f"Bearer {token}"})
            assert response.status_code == 401, (header, hmac_key[:20])


def test_guideline_ingest_is_admin_only(client, monkeypatch):
    async def reached(_text):
        raise auth.HTTPException(status_code=418)

    monkeypatch.setattr("app.routers.copilot.generate_gemini_embedding", reached)
    url = "/api/v1/copilot/guidelines/ingest"
    body = {"source_title": "t", "topic": "t", "chunk_content": "c"}
    admin = bearer(claims(email="Admin@ChronicAI.test"))

    assert client.post(url, json=body, headers=bearer()).status_code == 403
    assert client.post(url, json=body, headers=admin).status_code == 418
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "")
    assert client.post(url, json=body, headers=admin).status_code == 403
    assert client.post(url, json=body, headers=bearer(claims(email=None))).status_code == 403


@pytest.fixture
def supabase(monkeypatch):
    """Records outgoing Supabase calls and serves `state` as the reply."""
    state = {"status": 200, "json": [], "requests": []}

    def handler(request):
        state["requests"].append(request)
        return httpx.Response(state["status"], json=state["json"])

    async def embedding(_text):
        return [0.0] * 768

    real = httpx.AsyncClient
    monkeypatch.setattr(rag, "generate_gemini_embedding", embedding)
    monkeypatch.setattr(
        rag.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    )
    return state


def test_search_runs_as_the_patient_not_the_service_role(client, supabase):
    headers = bearer()
    assert client.post("/api/v1/rag/search", json={"query": "q"}, headers=headers).status_code == 200
    sent = supabase["requests"][0].headers
    assert sent["authorization"] == headers["Authorization"]
    assert sent["apikey"] == "anon-key"


def test_search_failure_is_reported(client, supabase):
    supabase["status"] = 500
    assert client.post("/api/v1/rag/search", json={"query": "q"}, headers=bearer()).status_code == 502


def test_cannot_embed_into_a_document_you_do_not_own(client, supabase):
    body = {"document_id": DOCUMENT, "chunks": ["text"]}
    assert client.post("/api/v1/rag/embed-document", json=body, headers=bearer()).status_code == 404
    assert [r.method for r in supabase["requests"]] == ["GET"]


def test_signing_keys_are_fetched_once(monkeypatch):
    calls = []

    def handler(request):
        calls.append(str(request.url))
        return httpx.Response(200, json={"keys": [{"kid": "a", "kty": "EC"}]})

    real = httpx.AsyncClient
    monkeypatch.setattr(
        auth.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    )

    async def run():
        assert (await auth._get_signing_key("a"))["kid"] == "a"
        assert await auth._get_signing_key("missing") is None

    asyncio.run(run())
    assert calls == [f"{URL}/auth/v1/.well-known/jwks.json"]


def test_settings_load_the_documented_env_file(tmp_path, monkeypatch):
    for name in ("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_JWT_SECRET"):
        monkeypatch.delenv(name, raising=False)
    env = tmp_path / ".env"
    env.write_text("NEXT_PUBLIC_SUPABASE_URL=https://x.test\nSUPABASE_JWT_SECRET=s\nUNRELATED=1\n")
    loaded = Settings(_env_file=str(env))
    assert loaded.SUPABASE_URL == "https://x.test"
    assert loaded.SUPABASE_JWT_SECRET == "s"
