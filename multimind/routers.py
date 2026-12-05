"""FastAPI application factories shared by Vercel functions and local dev."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException, Response

from .byok import PRESETS, ByokError, call_target
from .config import (
    MODEL_ORDER,
    MODELS,
    get_model_config,
    is_model_configured,
)
from .providers import ProviderError, call_model, enhance_prompt
from .schemas import (
    ByokChatRequest,
    ByokChatResponse,
    ByokPreset,
    ByokPresetsResponse,
    ByokResult,
    ChatRequest,
    ChatResponse,
    EnhanceRequest,
    EnhanceResponse,
    HealthResponse,
)
from .security import apply_security


def _health_for(key: str) -> HealthResponse:
    config = get_model_config(key)
    configured = is_model_configured(config)
    return HealthResponse(
        status="healthy" if configured else "not_configured",
        configured=configured,
        model=config.display_name,
        provider=config.provider,
    )


def create_model_app(key: str) -> FastAPI:
    """One serverless-compatible app for a single configured model."""

    config = get_model_config(key)
    app = FastAPI(
        title=f"MultiMind · {config.display_name}",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    apply_security(app)

    async def chat(request: ChatRequest) -> ChatResponse:
        history = [
            {"role": message.role, "content": message.content}
            for message in request.conversationHistory
        ]
        try:
            text = await call_model(
                config,
                prompt=request.prompt,
                history=history,
                instructions=request.instructions,
            )
        except ProviderError as exc:
            raise HTTPException(
                status_code=exc.status_code, detail=exc.public_message
            ) from exc
        return ChatResponse(
            response=text, model=config.display_name, provider=config.provider
        )

    async def health(health: bool = False) -> HealthResponse:
        return _health_for(key)

    # Vercel presents the function at both "/" and "/<name>"; keep /chat as a
    # convenience alias for direct local calls.
    app.add_api_route("/", chat, methods=["POST"], response_model=ChatResponse)
    app.add_api_route(
        "/chat", chat, methods=["POST"], response_model=ChatResponse
    )
    app.add_api_route("/", health, methods=["GET"], response_model=HealthResponse)
    app.add_api_route(
        "/health", health, methods=["GET"], response_model=HealthResponse
    )
    return app


def create_enhance_app() -> FastAPI:
    """Shared prompt-enhancement endpoint."""

    app = FastAPI(
        title="MultiMind · Prompt enhancement",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    apply_security(app)

    async def improve(request: EnhanceRequest) -> EnhanceResponse:
        try:
            improved, config = await enhance_prompt(request.prompt)
        except ProviderError as exc:
            raise HTTPException(
                status_code=exc.status_code, detail=exc.public_message
            ) from exc
        return EnhanceResponse(
            improved_prompt=improved, model=config.display_name, provider=config.provider
        )

    app.add_api_route(
        "/", improve, methods=["POST"], response_model=EnhanceResponse
    )
    app.add_api_route(
        "/enhance", improve, methods=["POST"], response_model=EnhanceResponse
    )
    return app


def create_byok_app() -> FastAPI:
    """Visitor-supplied keys and model identifiers.

    Keys are proxied once per request and never persisted. Every target is
    reported independently so a bad key or model name produces a clear,
    per-panel message instead of a silent failure.
    """

    app = FastAPI(
        title="MultiMind · Bring your own keys",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    apply_security(app)

    async def chat(request: ByokChatRequest, response: Response) -> ByokChatResponse:
        response.headers["Cache-Control"] = "no-store"
        history = [
            {"role": message.role, "content": message.content}
            for message in request.conversationHistory
        ]

        results: list[ByokResult] = []
        for target in request.targets:
            try:
                text = await call_target(
                    provider=target.provider,
                    base_url=target.baseUrl,
                    api_key=target.apiKey,
                    model=target.model,
                    prompt=request.prompt,
                    history=history,
                )
                results.append(
                    ByokResult(
                        id=target.id,
                        model=target.model,
                        provider=target.provider,
                        ok=True,
                        text=text,
                    )
                )
            except ByokError as exc:
                results.append(
                    ByokResult(
                        id=target.id,
                        model=target.model,
                        provider=target.provider,
                        ok=False,
                        code=exc.code,
                        error=exc.public_message,
                    )
                )
            except Exception:  # noqa: BLE001 - never leak internals to the client
                results.append(
                    ByokResult(
                        id=target.id,
                        model=target.model,
                        provider=target.provider,
                        ok=False,
                        code="provider_error",
                        error="This model could not complete the request. Please try again.",
                    )
                )
        return ByokChatResponse(results=results)

    async def presets() -> ByokPresetsResponse:
        return ByokPresetsResponse(
            presets=[
                ByokPreset(key=preset.key, label=preset.label, base_url=preset.base_url)
                for preset in PRESETS.values()
            ]
        )

    app.add_api_route(
        "/", chat, methods=["POST"], response_model=ByokChatResponse
    )
    app.add_api_route(
        "/chat", chat, methods=["POST"], response_model=ByokChatResponse
    )
    app.add_api_route(
        "/", presets, methods=["GET"], response_model=ByokPresetsResponse
    )
    app.add_api_route(
        "/presets", presets, methods=["GET"], response_model=ByokPresetsResponse
    )
    return app


def create_index_app() -> FastAPI:
    """Service metadata and aggregate health. Never includes key values."""

    app = FastAPI(
        title="MultiMind API",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    apply_security(app)

    def payload() -> dict:
        models = [_health_for(key).model_dump() for key in MODEL_ORDER]
        return {
            "status": "healthy",
            "service": "multimind-api",
            "configured_models": sum(1 for item in models if item["configured"]),
            "models": models,
        }

    app.add_api_route("/", payload, methods=["GET"])
    app.add_api_route("/health", payload, methods=["GET"])
    app.add_api_route("/models", payload, methods=["GET"])
    return app
