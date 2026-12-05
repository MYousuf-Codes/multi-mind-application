# Deployment guide

MultiMind targets Vercel with Python serverless functions under `api/` and static
frontend files under `frontend/`. The same shared core (`multimind/`) is used
locally and in production.

## 1. Rotate credentials first

Before deploying, read [SECURITY.md](SECURITY.md). Revoke and replace every key
that was ever committed. Never deploy with exposed or unrotated credentials.

## 2. Environment variables

Set these in the Vercel project (Settings → Environment Variables) for the
Production and Preview environments:

| Name | Required | Scope |
| --- | --- | --- |
| `GEMINI_API_KEY` | for Gemini | Server only |
| `DEEPSEEK_API_KEY` | for DeepSeek | Server only |
| `OPENAI_GPT_OSS` | for GPT-OSS | Server only |
| `LLAMA_API_KEY` | for Llama | Server only |
| `ALLOWED_ORIGINS` | production | Server only |
| `RATE_LIMIT_PER_MINUTE` | optional | Server only |
| `PUBLIC_APP_URL` | optional | Server only |

`ALLOWED_ORIGINS` is a comma-separated list of browser origins allowed to call
the API, for example:

```
ALLOWED_ORIGINS=https://your-app.vercel.app
```

If it is unset, local development origins are allowed. Do not set it to `*` and
do not include localhost in the production value.

A missing provider key disables only that model. `GET /api/health` reports the
configured count without exposing values.

## 3. Verify the build configuration

`vercel.json` builds:

- `api/*.py` with `@vercel/python`, including `multimind/**` in the function
  bundle.
- `frontend/**/*` as static files.

Routes:

- `/api/gemini`, `/api/deepseek`, `/api/gptoss`, `/api/llama` → model functions
- `/api/{model}/health` → model health
- `/api/enhance` → prompt enhancement
- `/api/health` → aggregate health (mapped to `api/index.py`)
- `/` → `frontend/index.html`
- `/chat` → `frontend/chat.html`
- static assets → `frontend/*`

The frontend defaults to the same-origin `/api` prefix. It has no production
localhost URLs. An optional override exists for split-origin development only:

```js
localStorage.setItem('multimind_api_base', 'https://api.example.com/api');
```

## 4. Deploy

Without a linked project:

```bash
npx vercel link
npx vercel pull --yes --environment=production
npx vercel deploy --prebuilt=false          # preview
npx vercel deploy --prebuilt=false --prod   # production, only with approval
```

Or connect the Git repository in the Vercel dashboard. Do not run a production
deployment without explicit approval, and do not commit `.env` files.

## 5. Post-deploy checks

Substitute your deployment origin:

```bash
curl -s https://YOUR-ORIGIN/api/health
curl -s https://YOUR-ORIGIN/api/gemini/health
curl -s -o /dev/null -w "%{http_code}\n" https://YOUR-ORIGIN/
curl -s -o /dev/null -w "%{http_code}\n" https://YOUR-ORIGIN/chat
```

Expected:

- `/api/health` returns model metadata and `configured_models`.
- Each health endpoint reports `configured: true` only when its key is present.
- `/` and `/chat` return `200`.
- A deliberately empty prompt returns `422`.
- Browser requests from an unlisted origin do not receive an
  `Access-Control-Allow-Origin` header.

Then open `/chat`, send a prompt, and confirm:

- each configured panel receives an answer,
- an unconfigured model shows `No key` instead of a server error,
- prompt improvement returns a rewritten prompt,
- conversations survive a refresh.

Live checks require rotated provider keys and consume provider quota.

## 6. Known deployment limitations

- The rate limiter is process-local. Serverless instances do not share it, so
  limits are approximate. Use shared storage or edge rate limiting for strict
  enforcement.
- There is no account system. Anyone with the URL can use the API and consume
  provider quota.
- The API is non-streaming; each response arrives when the provider request
  completes.
- Free OpenRouter models may be rate-limited or removed by OpenRouter.

## Local reproduction

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python dev_server.py
```

Open `http://127.0.0.1:8000`. The dev server serves the frontend and all `/api`
routes with the same contracts as production.

## Test commands

```bash
python -m pytest tests -q
node tests/markdown.test.js
# With the dev server running and Chrome/Edge installed:
node tests/browser-qa.js
```

The automated suite mocks providers. It does not prove live provider
connectivity.
