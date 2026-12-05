"""Shared backend core for MultiMind.

The package is imported by both the Vercel functions under ``api/`` and the
local development server (``dev_server.py``). Keeping one core guarantees that
local development and production speak the same API contract.
"""

from .config import MODEL_ORDER, MODELS, get_model_config
from .schemas import ChatRequest, ChatResponse, EnhanceRequest, EnhanceResponse

__all__ = [
    "MODEL_ORDER",
    "MODELS",
    "get_model_config",
    "ChatRequest",
    "ChatResponse",
    "EnhanceRequest",
    "EnhanceResponse",
]
