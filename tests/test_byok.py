"""Bring-your-own-key endpoint behaviour.

Keys are supplied per request and must never be echoed back, stored, or logged.
Every target is reported independently so one failure does not hide the rest.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from multimind import byok, routers
from multimind.byok import ByokError, validate_public_base_url
from multimind.routers import create_byok_app


@pytest.fixture()
def client():
    return TestClient(create_byok_app())


def _targets(**overrides):
    target = {
        "id": "t1",
        "provider": "openrouter",
        "baseUrl": None,
        "apiKey": "sk-or-v1-abcdefghijklmnop",
        "model": "openai/gpt-4o-mini",
    }
    target.update(overrides)
    return [target]


def test_presets_are_listed(client):
    response = client.get("/presets")
    assert response.status_code == 200
    data = response.json()
    keys = {preset["key"] for preset in data["presets"]}
    assert {"openrouter", "google", "openai", "anthropic"} <= keys


def test_successful_target_is_returned(client, monkeypatch):
    async def fake_call(**kwargs):
        assert kwargs["api_key"] == "sk-or-v1-abcdefghijklmnop"
        assert kwargs["model"] == "openai/gpt-4o-mini"
        return "A clear answer."

    monkeypatch.setattr(routers, "call_target", fake_call)

    response = client.post(
        "/chat",
        json={"prompt": "Explain embeddings.", "targets": _targets()},
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"

    results = response.json()["results"]
    assert len(results) == 1
    assert results[0]["ok"] is True
    assert results[0]["text"] == "A clear answer."
    # The key must never be reflected in the response body.
    assert "abcdefghijklmnop" not in response.text


def test_invalid_key_is_reported_per_target(client, monkeypatch):
    async def fake_call(**kwargs):
        raise ByokError("invalid_key", "The API key for OpenRouter was rejected.")

    monkeypatch.setattr(routers, "call_target", fake_call)

    response = client.post(
        "/chat",
        json={"prompt": "Hi", "targets": _targets()},
    )
    assert response.status_code == 200
    result = response.json()["results"][0]
    assert result["ok"] is False
    assert result["code"] == "invalid_key"
    assert "rejected" in result["error"]


def test_one_bad_target_does_not_hide_the_good_one(client, monkeypatch):
    calls: list[str] = []

    async def fake_call(**kwargs):
        calls.append(kwargs["model"])
        if kwargs["model"] == "missing-model":
            raise ByokError("model_not_found", "Model not found.")
        return "ok"

    monkeypatch.setattr(routers, "call_target", fake_call)

    targets = _targets() + _targets(id="t2", model="missing-model")
    response = client.post("/chat", json={"prompt": "Hi", "targets": targets})
    results = {item["id"]: item for item in response.json()["results"]}

    assert results["t1"]["ok"] is True
    assert results["t2"]["ok"] is False
    assert results["t2"]["code"] == "model_not_found"
    assert len(calls) == 2


def test_unexpected_failure_is_sanitized(client, monkeypatch):
    async def fake_call(**kwargs):
        raise RuntimeError("secret internal detail with sk-live-123456789")

    monkeypatch.setattr(routers, "call_target", fake_call)

    response = client.post("/chat", json={"prompt": "Hi", "targets": _targets()})
    result = response.json()["results"][0]
    assert result["ok"] is False
    assert result["code"] == "provider_error"
    assert "secret internal detail" not in response.text
    assert "sk-live-123456789" not in response.text


def test_custom_base_url_rejects_private_hosts():
    for url in (
        "http://api.example.com/v1",
        "https://127.0.0.1/v1",
        "https://localhost/v1",
        "https://169.254.169.254/latest",
        "https://10.0.0.5/v1",
    ):
        with pytest.raises(ByokError):
            validate_public_base_url(url)


def test_key_and_model_validation():
    with pytest.raises(ByokError) as short_key:
        byok.validate_key("abc")
    assert short_key.value.code == "invalid_key"

    with pytest.raises(ByokError) as spaced_key:
        byok.validate_key("sk-abc def ghi jkl")
    assert spaced_key.value.code == "invalid_key"

    with pytest.raises(ByokError) as empty_model:
        byok.validate_model("   ")
    assert empty_model.value.code == "invalid_model"


def test_unknown_provider_is_rejected():
    with pytest.raises(ByokError) as error:
        byok.resolve_base_url("not-a-provider", None)
    assert error.value.code == "unknown_provider"