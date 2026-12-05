"""Provider adapters.

Every configured model is called through an OpenAI-compatible chat completion
endpoint. Gemini uses Google's OpenAI-compatible surface; the other three use
OpenRouter with their real model identifiers.

Provider messages are never echoed to clients and prompts are never logged.
"""

from __future__ import annotations

import asyncio
import logging
import time

from openai import AsyncOpenAI

from .config import (
    DEFAULT_SYSTEM_INSTRUCTION,
    ENHANCEMENT_PRIORITY,
    ENHANCEMENT_SYSTEM_INSTRUCTION,
    FALLBACK_MODELS,
    ModelConfig,
    get_api_key,
    get_model_config,
    is_model_configured,
    public_app_url,
)

logger = logging.getLogger("multimind.providers")


class ProviderError(Exception):
    """Base class for sanitized provider failures."""

    status_code = 502
    code = "provider_error"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.public_message = message


class ProviderNotConfigured(ProviderError):
    status_code = 503
    code = "not_configured"


class ProviderTimeout(ProviderError):
    status_code = 504
    code = "provider_timeout"


class ProviderFailure(ProviderError):
    status_code = 502
    code = "provider_failure"


class EmptyProviderResponse(ProviderError):
    status_code = 502
    code = "empty_response"


def _build_client(config: ModelConfig) -> AsyncOpenAI:
    api_key = get_api_key(config)
    if not api_key:
        raise ProviderNotConfigured(
            f"{config.display_name} is not configured on this server."
        )

    headers: dict[str, str] = {}
    if config.openrouter:
        headers = {
            "HTTP-Referer": public_app_url(),
            "X-Title": "MultiMind",
        }

    return AsyncOpenAI(
        api_key=api_key,
        base_url=config.base_url,
        timeout=config.timeout_seconds,
        max_retries=0,
        default_headers=headers or None,
    )


def _build_messages(
    prompt: str,
    history: list[dict[str, str]],
    instructions: str | None,
) -> list[dict[str, str]]:
    system = (instructions or DEFAULT_SYSTEM_INSTRUCTION).strip()
    messages: list[dict[str, str]] = [{"role": "system", "content": system}]
    for message in history:
        role = message.get("role")
        content = message.get("content")
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": prompt})
    return messages


async def _call_with_model_id(
    client: AsyncOpenAI,
    model_id: str,
    messages: list[dict[str, str]],
    timeout_seconds: float,
    display_name: str,
    provider_key: str,
) -> str:
    """Call provider with a specific model ID, return content or raise ProviderError."""
    started = time.monotonic()
    try:
        completion = await asyncio.wait_for(
            client.chat.completions.create(
                model=model_id,
                messages=messages,
                temperature=0.7,
            ),
            timeout=timeout_seconds,
        )
    except asyncio.TimeoutError as exc:
        logger.warning(
            "provider_timeout model=%s model_id=%s duration_ms=%d",
            provider_key,
            model_id,
            int((time.monotonic() - started) * 1000),
        )
        raise ProviderTimeout(
            f"{display_name} took too long to respond. Please try again."
        ) from exc
    except ProviderError:
        raise
    except Exception as exc:  # noqa: BLE001 - provider SDKs raise many types
        logger.warning(
            "provider_failure model=%s model_id=%s error_type=%s duration_ms=%d",
            provider_key,
            model_id,
            type(exc).__name__,
            int((time.monotonic() - started) * 1000),
        )
        raise ProviderFailure(
            f"{display_name} could not complete the request. "
            "Please try again or choose another model."
        ) from exc

    try:
        content = completion.choices[0].message.content
    except (AttributeError, IndexError, TypeError) as exc:
        raise EmptyProviderResponse(
            f"{display_name} returned an empty response."
        ) from exc

    if not content or not content.strip():
        raise EmptyProviderResponse(
            f"{display_name} returned an empty response."
        )

    logger.info(
        "provider_success model=%s model_id=%s duration_ms=%d",
        provider_key,
        model_id,
        int((time.monotonic() - started) * 1000),
    )
    return content.strip()


async def call_model(
    config: ModelConfig,
    prompt: str,
    history: list[dict[str, str]] | None = None,
    instructions: str | None = None,
) -> str:
    """Call one provider with fallback models, return plain text, or raise a sanitized error."""

    client = _build_client(config)
    messages = _build_messages(prompt, history or [], instructions)

    # Build ordered list of model IDs to try: primary first, then fallbacks.
    model_ids = [config.model_id]
    if config.key in FALLBACK_MODELS:
        for fb in FALLBACK_MODELS[config.key]:
            if fb != config.model_id:
                model_ids.append(fb)

    last_error: ProviderError | None = None

    for model_id in model_ids:
        try:
            result = await _call_with_model_id(
                client=client,
                model_id=model_id,
                messages=messages,
                timeout_seconds=config.timeout_seconds,
                display_name=config.display_name,
                provider_key=config.key,
            )
            await client.close()
            return result
        except ProviderError as exc:
            last_error = exc
            logger.info(
                "fallback_retry model=%s failed_model_id=%s next_model_id=%s code=%s",
                config.key,
                model_id,
                model_ids[model_ids.index(model_id) + 1] if model_ids.index(model_id) + 1 < len(model_ids) else "none",
                exc.code,
            )
            continue

    await client.close()

    if last_error is not None:
        raise last_error
    raise ProviderFailure(
        f"{config.display_name} could not complete the request. "
        "Please try again or choose another model."
    )


def _clean_enhanced_prompt(value: str) -> str:
    cleaned = value.strip()
    if cleaned.startswith("```") and cleaned.endswith("```"):
        cleaned = cleaned.strip("`").strip()
        if "\n" in cleaned:
            first, rest = cleaned.split("\n", 1)
            if first.strip().lower() in {"text", "markdown", "md", "prompt"}:
                cleaned = rest.strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in {'"', "'"}:
        cleaned = cleaned[1:-1].strip()
    return cleaned


async def enhance_prompt(prompt: str) -> tuple[str, ModelConfig]:
    """Improve a prompt using the first configured provider.

    Failures from one provider fall through to the next so a single missing
    key or provider outage does not disable prompt enhancement.
    """

    last_error: ProviderError | None = None

    for key in ENHANCEMENT_PRIORITY:
        config = get_model_config(key)
        if not is_model_configured(config):
            continue
        try:
            improved = await call_model(
                config,
                prompt=prompt,
                history=[],
                instructions=ENHANCEMENT_SYSTEM_INSTRUCTION,
            )
            improved = _clean_enhanced_prompt(improved)
            if improved:
                return improved, config
        except ProviderError as exc:
            last_error = exc
            logger.info(
                "enhance_fallback model=%s code=%s", config.key, exc.code
            )
            continue

    if last_error is not None:
        raise last_error
    raise ProviderNotConfigured(
        "Prompt enhancement is unavailable because no provider key is configured."
    )
