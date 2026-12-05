# Security notes

This document describes what the code does, what it cannot do, and what an owner
must do manually before exposing MultiMind publicly.

## Exposed credentials must be rotated

The public repository previously contained provider credentials and tracked
environment files. Treat every value that was ever committed as compromised.

The code cannot revoke provider keys. The owner must, manually, in each provider
dashboard:

1. Revoke the previously exposed keys.
2. Create new keys.
3. Store the new values only in local `.env` files and in the hosting
   environment (for example Vercel project environment variables).
4. Re-check the repository for any remaining copies before making it public.

Credential names involved:

- `GEMINI_API_KEY`
- `DEEPSEEK_API_KEY`
- `OPENAI_GPT_OSS`
- `LLAMA_API_KEY`

No secret values are reproduced in this repository or in the project docs.

## What was fixed

- Root `.env` and `backend/.env` are no longer tracked by Git. Local copies are
  preserved. `.gitignore` excludes `.env`, `.env.*` and nested env files.
- `.env.example` contains only empty placeholders.
- The hardcoded OpenRouter key in `backend/chatgpt_llm.py` was removed. All
  provider access now reads environment variables through `multimind/config.py`.
- All API endpoints use configurable CORS origins (`ALLOWED_ORIGINS`) instead of
  `*`.
- Request bodies are size-limited, prompts and history are validated by Pydantic,
  and chat history has both message-count and character budgets.
- Expensive POST routes are rate-limited per client IP (best effort; see below).
- Provider exceptions are mapped to generic public messages. Raw SDK errors and
  credential values are not returned to the browser.
- Prompts and conversation history are not logged. Logs contain only model keys,
  durations, error types and error codes.
- Frontend conversation titles and user messages use `textContent`; model output
  is escaped before a small, explicit Markdown subset is applied. Links are
  limited to `http(s)` and receive `rel="noopener noreferrer nofollow"`.
- Security headers are set: `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy` and a restrictive `Permissions-Policy`.
- API keys never reach frontend JavaScript. The frontend only knows the
  same-origin `/api` prefix and model metadata.

## Rate limiting limitation

`multimind/security.py` implements an in-memory sliding-window limiter. On
Vercel, concurrent function instances do not share memory, so the effective
limit can be higher than `RATE_LIMIT_PER_MINUTE`. This is an abuse safeguard,
not a production-grade global quota.

To get strict limits:

- put a shared counter in Redis/Upstash (or your platform's rate-limit service)
  and replace `SlidingWindowLimiter`, or
- enforce limits at the edge/CDN or API gateway.

Do not claim shared or guaranteed rate limiting until that work is done.

## Other remaining risks

- No authentication or per-user authorization. Anyone who can reach the API can
  spend provider quota, subject only to the best-effort limiter.
- Prompt content and conversation history are sent to third-party providers
  (Google and OpenRouter). This is inherent to the product; disclose it to users.
- Conversation history and the last prompt are stored in browser `localStorage`
  on shared devices.
- Health endpoints report whether a key is configured, but not its value.
- Free OpenRouter models can change availability or terms without notice.
- The frontend loads Google Fonts from a third-party origin. Add a local font or
  a stricter Content-Security-Policy if your threat model requires it.
- A strict Content-Security-Policy is not set because the app uses inline
  `style` attributes for per-model accent colors and dynamically created SVG.
  Tighten this if you remove those patterns.
- Automated tests mock providers; no live provider security test was run.

## Reporting

If you find a vulnerability, do not open a public issue containing credentials
or exploit details. Contact the repository maintainer privately.
