# MultiMind

One prompt. Multiple perspectives.

MultiMind is a side-by-side comparison workspace for AI models. A single prompt
is sent to every selected model and each answer renders independently, so a slow
or failing provider never blocks the others.

## What it actually integrates

| Key | Display name | Provider | Model identifier (default free tier) | Credential |
| --- | --- | --- | --- | --- |
| `gemini` | Gemini | Google | `gemini-2.0-flash` | `GEMINI_API_KEY` |
| `deepseek` | DeepSeek | DeepSeek via OpenRouter | `deepseek/deepseek-chat:free` | `DEEPSEEK_API_KEY` |
| `gptoss` | GPT-OSS | OpenAI via OpenRouter | `openai/gpt-oss-20b:free` | `OPENAI_GPT_OSS` |
| `llama` | Llama | Meta via OpenRouter | `meta-llama/llama-3.1-405b:free` | `LLAMA_API_KEY` |

These are the only models the application is configured to call. Earlier UI
labels (`ChatGPT`, `Claude`, `Grok`) did not match the underlying integrations
and have been removed.

## Features

- Send one prompt to all configured models, or focus a single model.
- Responses stream into independent panels (as each request completes).
- Independent loading, error and retry state per model.
- Prompt improvement through the same server API.
- Conversation history stored locally in the browser: create, rename, search,
  switch and delete.
- Keyboard support: `Enter` sends, `Shift + Enter` adds a line, `Ctrl/Cmd + 1–5`
  changes the model selection.
- Responsive workspace: 2×2 comparison on desktop, two columns on tablet, and
  a tabbed single-panel view on mobile.

## Architecture

```
Browser (vanilla HTML/CSS/JS)
        │  same-origin /api/*          ← no production localhost URLs
        ▼
api/*.py  (Vercel Python functions)   ← one app per route
        │
        ▼
multimind/  (shared core)
  config.py      model registry + env access
  schemas.py     validated request/response models
  security.py    CORS, body limits, rate limiting, safe headers
  providers.py   OpenAI-compatible provider adapters
  routers.py     FastAPI app factories
```

The same core is served locally by `dev_server.py`.

### API routes

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/gemini` | Chat with Gemini |
| `POST` | `/api/deepseek` | Chat with DeepSeek |
| `POST` | `/api/gptoss` | Chat with GPT-OSS |
| `POST` | `/api/llama` | Chat with Llama |
| `POST` | `/api/enhance` | Improve a prompt |
| `GET` | `/api/{model}/health` | Per-model configuration status |
| `GET` | `/api/health` | Aggregate health and model metadata |

`POST /api/{model}/chat` is also accepted for direct/local calls.

## Quick start

Requirements: Python 3.10+.

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env        # then add your own provider keys
python dev_server.py        # http://127.0.0.1:8000
```

Open `http://127.0.0.1:8000/` for the landing page and
`http://127.0.0.1:8000/chat` for the workspace.

`start-services.bat` and `start-services.sh` are thin wrappers around the same
single dev server. The old per-port services (`backend/*.py`, ports 8001–8004)
are kept as compatibility wrappers; they now import the shared core and contain
no credentials.

## Environment variables

Copy `.env.example` to `.env`. All values are server-side only.

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | for Gemini | Google AI Studio key |
| `DEEPSEEK_API_KEY` | for DeepSeek | OpenRouter key |
| `OPENAI_GPT_OSS` | for GPT-OSS | OpenRouter key |
| `LLAMA_API_KEY` | for Llama | OpenRouter key |
| `ALLOWED_ORIGINS` | production | Comma-separated browser origins |
| `RATE_LIMIT_PER_MINUTE` | optional | POST requests per client per minute |
| `PUBLIC_APP_URL` | optional | Attribution URL sent to OpenRouter |

A missing key disables only its model. The workspace reports that model as
`No key` and keeps the others available. Health responses and errors never
include credential values.

See [SECURITY.md](SECURITY.md) for credential rotation and the security
limitations you must accept before deploying publicly.

## Tests

```bash
# API contracts, validation, sanitized errors, provider isolation (mocked)
python -m pytest tests -q

# Markdown escaping / link safety
node tests/markdown.test.js

# Browser QA at 1440, 1024, 768, 390 and 320 px (mocked provider calls)
# Requires Chrome or Edge, plus the dev server running on port 8000.
node tests/browser-qa.js
```

The browser harness mocks `/api/*` inside the page. No live provider request is
made by the automated suite. Live provider tests require rotated credentials and
were not executed.

## Deployment

See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md). The project targets the existing
Vercel configuration: Python functions under `api/` and static files under
`frontend/`.

## Known limitations

- Rate limiting is in-memory per serverless instance. It is a best-effort abuse
  safeguard, not a global quota. Use a shared store (for example Redis/Upstash)
  if you need strict, cross-instance limits.
- There is no account system or server-side conversation storage. History is
  stored in `localStorage` and is lost when browser storage is cleared.
- Provider responses are requested without token streaming; each panel updates
  when that model's request completes.
- Free OpenRouter models can be rate-limited or removed by OpenRouter.
- Model output is rendered as escaped Markdown. Complex HTML/LaTeX is not
  supported by design.
- Live provider integration tests were not run because valid credentials were
  not available in this environment.

## License

MIT. See the repository for details.
