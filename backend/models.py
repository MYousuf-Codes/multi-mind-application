"""Backward-compatible schema exports for legacy per-port services."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from multimind.schemas import (  # noqa: F401,E402
    ChatRequest,
    ChatResponse,
    ConversationMessage,
)
