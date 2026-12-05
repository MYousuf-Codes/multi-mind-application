"""Bring-your-own-key (BYOK) provider access.

The visitor supplies their own provider keys and model identifiers. Keys are
used for a single request and are never written to disk, stored, or logged.

Every target is addressed through an OpenAI-compatible ``/chat/completions``
surface. Known providers are presets; a custom OpenAI-compatible base URL is
also allowed, but only for public HTTPS hosts (private/loopback addresses are
rejected to prevent server-side request forgery).

Failures are sanitized and reported per target so one bad key or model name
never silently breaks the whole comparison.
"""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import socket
import time
from dataclasses import dataclass
from urllib.parse import urlparse

import openai
from openai import AsyncOpenAI

from .config import DEFAULT_SYSTEM_INSTRUCTION, public_app_url

logger = logging.getLogger("multimind.byok")

# Never log key material or prompt contents.
BLOCKED_HOSTNAMES = {"localhost", "metadata.google.internal", "metadata"}


@dataclass(frozen=True)
class ProviderPreset:
    key: str
    label: str
    base_url: str
    headers: dict[str, str] | None = None


PRESETS: dict[str, ProviderPreset] = {
    "openrouter": ProviderPreset(
        key="openrouter",
        label="OpenRouter",
        base_url="https://openrouter.ai/api/v1",
    ),
    "google": ProviderPreset(
        key="google",
        label="Google AI Studio",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
    ),
    "openai": ProviderPreset(
        key="openai",
        label="OpenAI",
        base_url="https://api.openai.com/v1",
    ),
    "anthropic": ProviderPreset(
        key="anthropic",
        label="Anthropic",
        base_url="https://api.anthropic.com/v1",
        headers={"anthropic-version": "2023-06-01"},
    ),
    "deepseek": ProviderPreset(
        key="deepseek",
        label="DeepSeek",
        base_url="https://api.deepseek.com/v1",
    ),
    "groq": ProviderPreset(
        key="groq",
        label="Groq",
        base_url="https://api.groq.com/openai/v1",
    ),
    "together": ProviderPreset(
        key="together",
        label="Together",
        base_url="https://api.together.xyz/v1",
    ),
}

CUSTOM = "custom"


class ByokError(Exception):
    """A sanitized, user-facing BYOK failure."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.public_message = message


def _is_blocked_ip(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def validate_public_base_url(raw: str) -> str:
    """Return a normalized HTTPS base URL, or raise ByokError.

    Custom endpoints are resolved and rejected if they point at a private,
    loopback, link-local, or otherwise non-public address. This is the main
    SSRF guard for user-supplied base URLs.
    """

    candidate = (raw or "").strip()
    if not candidate:
        raise ByokError("invalid_base_url", "Enter a base URL for the custom provider.")

    parsed = urlparse(candidate)
    if parsed.scheme != "https":
        raise ByokError(
            "invalid_base_url", "The custom base URL must start with https://."
        )
    hostname = parsed.hostname
    if not hostname:
        raise ByokError("invalid_base_url", "The custom base URL is missing a host.")
    if hostname.lower() in BLOCKED_HOSTNAMES:
        raise ByokError(
            "invalid_base_url", "That host is not allowed for a custom provider."
        )

    port = parsed.port or 443
    try:
        infos = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
    except OSError as exc:
        logger.info("byok_dns_failure host=%s", hostname)
        raise ByokError(
            "invalid_base_url", "The custom base URL could not be resolved."
        ) from exc

    for info in infos:
        address = info[4][0]
        if _is_blocked_ip(address):
            logger.info("byok_blocked_address host=%s", hostname)
            raise ByokError(
                "invalid_base_url",
                "The custom base URL must point to a public host.",
            )

    return candidate.rstrip("/")


def resolve_base_url(provider: str, base_url: str | None) -> tuple[str, dict[str, str] | None, str]:
    """Return (base_url, extra_headers, label) for a provider selection."""

    if provider == CUSTOM:
        return validate_public_base_url(base_url or ""), None, "Custom provider"

    preset = PRESETS.get(provider)
    if preset is None:
        raise ByokError(
            "unknown_provider",
            "Choose a supported provider or select the custom option.",
        )
    return preset.base_url, preset.headers, preset.label


def validate_key(api_key: str) -> str:
    key = (api_key or "").strip()
    if len(key) < 8:
        raise ByokError(
            "invalid_key", "That API key looks too short. Paste the full key."
        )
    if len(key) > 400 or any(character.isspace() for character in key):
        raise ByokError(
            "invalid_key", "That API key contains invalid characters."
        )
    return key


def validate_model(model: str) -> str:
    value = (model or "").strip()
    if not value:
        raise ByokError(
            "invalid_model", "Enter the model identifier to call."
        )
    if len(value) > 200:
        raise ByokError(
            "invalid_model", "That model identifier is too long."
        )
    return value


def _build_client(
    base_url: str, api_key: str, extra_headers: dict[str, str] | None
) -> AsyncOpenAI:
    headers: dict[str, str] = {}
    if extra_headers:
        headers.update(extra_headers)
    if "openrouter.ai" in base_url:
        headers.setdefault("HTTP-Referer", public_app_url())
        headers.setdefault("X-Title", "MultiMind BYOK")

    return AsyncOpenAI(
        api_key=api_key,
        base_url=base_url,
        timeout=40.0,
        max_retries=0,
        default_headers=headers or None,
    )


def _map_provider_error(exc: Exception, label: str, model: str) -> ByokError:
    status = getattr(exc, "status_code", None)

    if status in (401, 403):
        return ByokError(
            "invalid_key",
            f"The API key for {label} was rejected. Check the key and try again.",
        )
    if status == 404:
        return ByokError(
            "model_not_found",
            f"Model “{model}” was not found for {label}. Check the model identifier.",
        )
    if status == 429:
        return ByokError(
            "rate_limited",
            f"{label} is rate limiting requests. Wait a moment and retry.",
        )
    if status == 408 or status == 504:
        return ByokError(
            "timeout",
            f"{label} took too long to respond. Please retry.",
        )
    if status is not None and 500 <= status <= 599:
        return ByokError(
            "provider_error",
            f"{label} had a server error. Please retry or choose another model.",
        )
    if isinstance(exc, (openai.APITimeoutError, asyncio.TimeoutError)):
        return ByokError("timeout", f"{label} took too long to respond. Please retry.")
    if isinstance(exc, openai.APIConnectionError):
        return ByokError(
            "connection_error",
            f"Could not reach {label}. Check the base URL and your connection.",
        )
    if isinstance(exc, openai.BadRequestError):
        return ByokError(
            "bad_request",
            f"{label} rejected the request. Check the model identifier and try again.",
        )

    logger.info(
        "byok_failure provider=%s error_type=%s", label, type(exc).__name__
    )
    return ByokError(
        "provider_error",
        f"{label} could not complete the request. Please try again.",
    )


async def call_target(
    *,
    provider: str,
    base_url: str | None,
    api_key: str,
    model: str,
    prompt: str,
    history: list[dict[str, str]],
) -> str:
    """Call one BYOK target and return text, or raise a sanitized ByokError."""

    resolved_base, extra_headers, label = resolve_base_url(provider, base_url)
    key = validate_key(api_key)
    model_id = validate_model(model)

    client = _build_client(resolved_base, key, extra_headers)
    messages: list[dict[str, str]] = [
        {"role": "system", "content": DEFAULT_SYSTEM_INSTRUCTION}
    ]
    for message in history:
        role = message.get("role")
        content = message.get("content")
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": prompt})

    started = time.monotonic()
    try:
        completion = await asyncio.wait_for(
            client.chat.completions.create(
                model=model_id,
                messages=messages,
                temperature=0.7,
            ),
            timeout=40.0,
        )
    except asyncio.TimeoutError as exc:
        raise ByokError(
            "timeout", f"{label} took too long to respond. Please retry."
        ) from exc
    except ByokError:
        raise
    except Exception as exc:  # noqa: BLE001 - provider SDKs raise many types
        raise _map_provider_error(exc, label, model_id) from exc
    finally:
        await client.close()

    try:
        content = completion.choices[0].message.content
    except (AttributeError, IndexError, TypeError) as exc:
        raise ByokError(
            "empty_response", f"{label} returned an empty response."
        ) from exc

    if not content or not content.strip():
        raise ByokError("empty_response", f"{label} returned an empty response.")

    logger.info(
        "byok_success provider=%s duration_ms=%d",
        label,
        int((time.monotonic() - started) * 1000),
    )
    return content.strip()