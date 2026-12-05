"""Vercel entry point: DeepSeek (DeepSeek via OpenRouter)."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from multimind.routers import create_model_app  # noqa: E402

app = create_model_app("deepseek")
