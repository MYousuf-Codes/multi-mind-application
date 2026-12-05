"""Legacy per-port wrapper: DeepSeek on port 8002.

The filename is kept for backward compatibility with old scripts. The model
served is DeepSeek via OpenRouter, not OpenAI ChatGPT.
Prefer ``python dev_server.py`` from the repository root.
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from multimind.routers import create_model_app  # noqa: E402

app = create_model_app("deepseek")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8002)
