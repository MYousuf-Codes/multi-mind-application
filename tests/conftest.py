"""Shared test configuration.

Tests must never call real providers. The suite sets harmless dummy keys so
that "configured" code paths can be exercised with monkeypatched adapters, and
it raises the rate limit so the suite does not throttle itself.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("RATE_LIMIT_PER_MINUTE", "10000")
for name in ("GEMINI_API_KEY", "DEEPSEEK_API_KEY", "OPENAI_GPT_OSS", "LLAMA_API_KEY"):
    os.environ.setdefault(name, "test-key-not-real")
