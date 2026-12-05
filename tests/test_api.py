"""API contract and security regression tests.

Every provider is mocked. No request leaves the machine.
"""

from __future__ import annotations

import asyncio
import os

import pytest
from fastapi.testclient import TestClient

from multimind import providers, routers
from multimind.config import MODELS
from multimind.routers import create_enhance_app, create_index_app, create_model_app
from multimind.security import SlidingWindowLimiter


@pytest.fixture()
def client():
    return TestClient(create_model_app("gemini"))


def _chat_payload(**overrides):
    payload = {
        "prompt": "Explain vector databases.",
        "conversationHistory": [],
    }
    payload.update(overrides)
    return payload


def test_health_reports_configuration_without_secrets(client):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is True
    assert body["model"] == "Gemini"
    assert body["provider"] == "Google"
    assert "key" not in str(body).lower()


def test_chat_returns_contract(client, monkeypatch):
    async def fake_call_model(config, prompt, history=None, instructions=None):
        assert config.key == "gemini"
        assert prompt == "Explain vector databases."
        assert history == [{"role": "user", "content": "Earlier question"}]
        return "A vector database stores embeddings."

    monkeypatch.setattr(routers, "call_model", fake_call_model)

    response = client.post(
        "/chat",
        json=_chat_payload(
            conversationHistory=[{"role": "user", "content": "Earlier question"}]
        ),
    )
    assert response.status_code == 200
    assert response.json() == {
        "response": "A vector database stores embeddings.",
        "model": "Gemini",
        "provider": "Google",
    }


def test_root_route_also_accepts_chat(client, monkeypatch):
    async def fake_call_model(config, prompt, history=None, instructions=None):
        return "ok"

    monkeypatch.setattr(routers, "call_model", fake_call_model)
    response = client.post("/", json=_chat_payload())
    assert response.status_code == 200
    assert response.json()["response"] == "ok"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"prompt": ""},
        {"prompt": "   "},
        {"prompt": "x" * 8001},
        {"prompt": "ok", "conversationHistory": "not-a-list"},
        {"prompt": "ok", "conversationHistory": [{"role": "system", "content": "x"}]},
        {"prompt": "ok", "conversationHistory": [{"role": "user", "content": ""}]},
        {"prompt": "ok", "conversationHistory": [{"role": "user", "content": "x" * 8001}]},
    ],
)
def test_chat_rejects_invalid_payloads(client, payload):
    response = client.post("/chat", json=payload)
    assert response.status_code == 422


def test_chat_rejects_oversized_history(client):
    history = [{"role": "user", "content": "x" * 7000} for _ in range(4)]
    response = client.post("/chat", json=_chat_payload(conversationHistory=history))
    assert response.status_code == 422


def test_unconfigured_model_returns_503(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    test_client = TestClient(create_model_app("gemini"))
    response = test_client.post("/chat", json=_chat_payload())
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"].lower()


def test_provider_failure_is_sanitized(client, monkeypatch):
    async def failing_call_model(config, prompt, history=None, instructions=None):
        raise providers.ProviderFailure(
            "Gemini could not complete the request. "
            "Please try again or choose another model."
        )

    monkeypatch.setattr(routers, "call_model", failing_call_model)
    response = client.post("/chat", json=_chat_payload())
    assert response.status_code == 502
    detail = response.json()["detail"]
    assert "test-key-not-real" not in detail
    assert "Traceback" not in detail
    assert "could not complete" in detail


def test_provider_timeout_maps_to_504(client, monkeypatch):
    async def timing_out(config, prompt, history=None, instructions=None):
        raise providers.ProviderTimeout("Gemini took too long to respond.")

    monkeypatch.setattr(routers, "call_model", timing_out)
    response = client.post("/chat", json=_chat_payload())
    assert response.status_code == 504


def test_provider_error_detail_does_not_leak_upstream_message(monkeypatch):
    """The real adapter must map SDK exceptions to a generic public message."""

    class FailingClient:
        def __init__(self, *args, **kwargs):
            self.chat = self
            self.completions = self

        async def create(self, *args, **kwargs):
            raise RuntimeError("upstream said: invalid api key sk-example-secret")

        async def close(self):
            return None

    monkeypatch.setattr(providers, "AsyncOpenAI", lambda *a, **k: FailingClient())

    with pytest.raises(providers.ProviderFailure) as raised:
        asyncio.run(
            providers.call_model(
                MODELS["gemini"],
                prompt="hello",
                history=[],
                instructions=None,
            )
        )

    message = str(raised.value)
    assert "sk-example-secret" not in message
    assert "upstream said" not in message
    assert "could not complete" in message


def test_each_model_app_uses_its_own_identity(monkeypatch):
    async def echo(config, prompt, history=None, instructions=None):
        return f"reply from {config.key}"

    monkeypatch.setattr(routers, "call_model", echo)

    for key in ("gemini", "deepseek", "gptoss", "llama"):
        response = TestClient(create_model_app(key)).post("/chat", json=_chat_payload())
        assert response.status_code == 200
        body = response.json()
        assert body["response"] == f"reply from {key}"
        assert body["model"] == MODELS[key].display_name
        assert body["provider"] == MODELS[key].provider


def test_one_model_failure_does_not_affect_another(monkeypatch):
    async def selective(config, prompt, history=None, instructions=None):
        if config.key == "deepseek":
            raise providers.ProviderFailure("DeepSeek is unavailable.")
        return "fine"

    monkeypatch.setattr(routers, "call_model", selective)

    failed = TestClient(create_model_app("deepseek")).post("/chat", json=_chat_payload())
    healthy = TestClient(create_model_app("llama")).post("/chat", json=_chat_payload())
    assert failed.status_code == 502
    assert healthy.status_code == 200


def test_enhance_uses_shared_router(monkeypatch):
    async def fake_enhance(prompt):
        assert prompt == "make this better"
        return "Please rewrite this sentence to be clearer.", MODELS["gemini"]

    monkeypatch.setattr(routers, "enhance_prompt", fake_enhance)
    client = TestClient(create_enhance_app())
    response = client.post("/enhance", json={"prompt": "make this better"})
    assert response.status_code == 200
    assert response.json() == {
        "improved_prompt": "Please rewrite this sentence to be clearer.",
        "model": "Gemini",
        "provider": "Google",
    }


def test_enhance_rejects_empty_prompt():
    client = TestClient(create_enhance_app())
    assert client.post("/enhance", json={"prompt": " "}).status_code == 422


def test_index_lists_all_models_and_no_credentials():
    body = TestClient(create_index_app()).get("/").json()
    assert body["service"] == "multimind-api"
    assert len(body["models"]) == 4
    assert body["configured_models"] == 4
    serialized = str(body).lower()
    assert "test-key-not-real" not in serialized


def test_oversized_body_is_rejected(client):
    huge = '{"prompt": "' + ("x" * 70000) + '"}'
    response = client.post(
        "/chat", content=huge, headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 413


def test_rate_limiter_blocks_after_limit():
    limiter = SlidingWindowLimiter(limit=2)
    assert limiter.allow("client")[0] is True
    assert limiter.allow("client")[0] is True
    allowed, retry_after = limiter.allow("client")
    assert allowed is False
    assert retry_after >= 1
    assert limiter.allow("another-client")[0] is True


def test_unknown_model_key_is_explicit():
    with pytest.raises(KeyError):
        create_model_app("gpt-5-imaginary")


def test_api_key_helper_never_returns_placeholder():
    from multimind.config import MODELS as models
    from multimind.config import get_api_key

    os.environ["GEMINI_API_KEY"] = ""
    assert get_api_key(models["gemini"]) is None
