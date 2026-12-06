"""Central provider and server configuration.

Only environment-variable names live here. No credential values are ever
stored, logged, or returned to clients.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent

# Local development convenience. On Vercel the platform already injects
# variables into os.environ; load_dotenv never overrides existing values.
load_dotenv(ROOT_DIR / ".env")
load_dotenv(ROOT_DIR / "backend" / ".env")


@dataclass(frozen=True)
class ModelConfig:
    """Everything needed to address one real provider model."""

    key: str
    display_name: str
    provider: str
    model_id: str
    api_key_env: str
    base_url: str
    timeout_seconds: float = 40.0
    openrouter: bool = False


# The only models this product is actually configured to call.
# Display names are provider-based (not specific model versions) since models change rapidly.
# By default we use free tier models; users can BYOK for specific models via OpenRouter.
# Each provider has a primary model and fallback models for automatic retry.
MODELS: dict[str, ModelConfig] = {
    "gemini": ModelConfig(
        key="gemini",
        display_name="Gemini",
        provider="Google",
        model_id="gemini-3.5-flash-lite",
        api_key_env="GEMINI_API_KEY",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
    ),
    "deepseek": ModelConfig(
        key="deepseek",
        display_name="DeepSeek",
        provider="DeepSeek via OpenRouter",
        model_id="deepseek/deepseek-chat:free",
        api_key_env="DEEPSEEK_API_KEY",
        base_url="https://openrouter.ai/api/v1",
        openrouter=True,
    ),
    "gptoss": ModelConfig(
        key="gptoss",
        display_name="GPT-OSS",
        provider="OpenAI via OpenRouter",
        model_id="openai/gpt-oss-20b:free",
        api_key_env="OPENAI_GPT_OSS",
        base_url="https://openrouter.ai/api/v1",
        openrouter=True,
    ),
    "llama": ModelConfig(
        key="llama",
        display_name="Llama",
        provider="Meta via OpenRouter",
        model_id="meta-llama/llama-3.1-405b:free",
        api_key_env="LLAMA_API_KEY",
        base_url="https://openrouter.ai/api/v1",
        openrouter=True,
    ),
}

# Fallback model IDs per provider (tried in order if primary fails).
# These are free tier models available on each provider's platform.
FALLBACK_MODELS: dict[str, list[str]] = {
    "gemini": [
        "gemini-3-flash-preview",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3.6-flash",
        "gemini-4-hydrogen",
    ],
    "deepseek": [
        "deepseek/deepseek-chat:free",
        "deepseek/deepseek-chat-v3-0324:free",
    ],
    "gptoss": [
        "openai/gpt-oss-20b:free",
        "openai/gpt-oss-120b:free",
    ],
    "llama": [
        "meta-llama/llama-3.1-405b:free",
        "meta-llama/llama-3.1-70b:free",
        "meta-llama/llama-3.1-8b:free",
    ],
}

MODEL_ORDER: tuple[str, ...] = tuple(MODELS)

# Prompt enhancement prefers Gemini, then falls back to any configured model.
ENHANCEMENT_PRIORITY: tuple[str, ...] = MODEL_ORDER

DEFAULT_DEV_ORIGINS: tuple[str, ...] = (
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)

DEFAULT_SYSTEM_INSTRUCTION = (
    "You are an AI assistant running inside MultiMind, a workspace that asks "
    "several models the same question. Answer the user's latest message using "
    "the supplied conversation context. Be accurate, clear, and concise. If "
    "you are unsure, say so instead of inventing an answer."
)

ENHANCEMENT_SYSTEM_INSTRUCTION = (
    "You are a prompt editor. Rewrite the user's prompt so it is clearer and "
    "more specific while preserving the original intent. Return only the "
    "improved prompt text, with no explanation, preamble, or quotation marks."
)


def get_model_config(key: str) -> ModelConfig:
    try:
        return MODELS[key]
    except KeyError as exc:
        raise KeyError(f"Unknown model key: {key}") from exc


def get_api_key(config: ModelConfig) -> str | None:
    value = os.getenv(config.api_key_env, "").strip()
    return value or None


def is_model_configured(config: ModelConfig) -> bool:
    return get_api_key(config) is not None


def configured_models() -> list[str]:
    return [key for key, config in MODELS.items() if is_model_configured(config)]


def _int_env(name: str, default: int, minimum: int = 1) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return max(minimum, int(raw))
    except ValueError:
        return default


def allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "").strip()
    if raw:
        return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    return list(DEFAULT_DEV_ORIGINS)


def rate_limit_per_minute() -> int:
    return _int_env("RATE_LIMIT_PER_MINUTE", 20)


def max_prompt_chars() -> int:
    return _int_env("MAX_PROMPT_CHARS", 8000)


def max_history_messages() -> int:
    return _int_env("MAX_HISTORY_MESSAGES", 20)


def max_history_chars() -> int:
    return _int_env("MAX_HISTORY_CHARS", 24000)


def max_request_bytes() -> int:
    return _int_env("MAX_REQUEST_BYTES", 65536)


def public_app_url() -> str:
    return (
        os.getenv("PUBLIC_APP_URL", "").strip()
        or "https://github.com/myousafmarfani/multi-mind-application"
    )
