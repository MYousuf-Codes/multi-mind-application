# Phase 1:
You are now executing PHASE 1: SECURITY HARDENING.

Act as a Senior Application Security Engineer.

PROJECT:
MultiMind — myousafmarfani/multi-mind-application

OBJECTIVE:
Fix the most critical security problems before modifying
the product architecture or UI.

TIMEBOX: 10 minutes.

Do not spend excessive time analyzing. Inspect the relevant
files, implement the highest-impact fixes, run checks,
and report remaining risks.

TASKS:

1. SECRET AND CREDENTIAL REMEDIATION

- Inspect all tracked files for exposed API credentials.
- Check root .env, backend/.env and all Python files.
- Inspect the hardcoded OpenRouter credential in
  backend/chatgpt_llm.py.
- Never print, copy, expose or summarize actual secret values.
- Report only filenames and environment variable names.
- Replace hardcoded keys with environment variable access.
- Ensure all environment files are excluded by .gitignore.
- If .env files are tracked, remove them from Git tracking
  without deleting the developer's local copies.
- Create or update .env.example using empty placeholders.
- Never commit or push changes.

IMPORTANT:
The public repository's exposed credentials must be
considered compromised.

You cannot revoke provider credentials from code.
Do not attempt to authenticate using them.
Document that the owner must manually revoke and rotate
all exposed keys before production use.

Do not automatically rewrite Git history or force-push.

2. FIX DOM-XSS

Inspect:
- frontend/js/new.js
- frontend/js/chat.js
- frontend/index.html
- All dynamic HTML rendering functions.

Pay special attention to:
- Conversation titles.
- Conversation history.
- AI-generated Markdown.
- User-supplied content.
- Dynamic URLs.

Replace unsafe user-controlled innerHTML insertion
with safe DOM rendering and textContent.

Preserve legitimate formatting and chat functionality.

3. API SECURITY

- Replace unrestricted wildcard CORS with configurable
  allowed origins.
- Validate incoming prompts.
- Limit prompt and conversation-history sizes.
- Add reasonable request protection against abuse.
- Avoid exposing raw provider errors.
- Remove logging of actual prompts and conversation history.
- Never expose API keys to frontend JavaScript.

Do not claim production-grade rate limiting if no shared
rate-limit storage is available. Document that limitation.

4. VERIFICATION

Run:
- Python syntax checks.
- Git diff checks.
- Secret scanning without printing secret values.
- Basic XSS regression checks where practical.

TIME MANAGEMENT:

At the 10-minute limit, stop expanding scope.

Prioritize actual security fixes over documentation.

FINAL RESPONSE:

Report:
1. Security fixes implemented.
2. Files changed.
3. Tests performed.
4. Credentials that must be manually rotated.
5. Remaining security risks.

Do not begin Phase 2 yet.



# Phase 2:

You are now executing PHASE 2: PRODUCT FUNCTIONALITY RESTORATION.

Act as a Senior Python Backend Engineer and
AI Integration Engineer.

OBJECTIVE:
Restore MultiMind's actual multi-model AI workflow
and eliminate the broken API architecture.

TIMEBOX: 15 minutes.

EXISTING ARCHITECTURE:

- Python FastAPI.
- Separate model services in backend/.
- Vercel serverless API functions in api/.
- Vanilla HTML, CSS and JavaScript frontend.
- Active chat implementation: frontend/js/new.js.
- Other chat implementation: frontend/js/chat.js.
- Deployment configuration: vercel.json.

CRITICAL PROBLEMS:

1. Active frontend uses localhost URLs on ports 8001-8004.
2. Another frontend implementation uses relative /api URLs.
3. Prompt enhancement still calls localhost endpoints.
4. There are duplicate API implementations.
5. Several UI model names do not match their actual
   configured underlying models.
6. Production and local API configurations are inconsistent.

TASKS:

1. ARCHITECTURE

Inspect both backend/ and api/.

Choose one canonical API architecture based on the
existing Vercel configuration and actual runtime support.

Do not maintain two competing implementations.

Prefer consolidating model endpoints into a maintainable
FastAPI architecture with clear provider adapters.

If the existing Vercel serverless approach is viable,
preserve it and correct its routing/import structure.

Do not unnecessarily migrate the entire stack.

Document the final API architecture.

2. CENTRALIZED API CONFIGURATION

Remove hardcoded localhost endpoints from active
frontend code.

Create a centralized API client/configuration.

Support local and production environments.

Ensure the following routes work consistently:

- Gemini chat
- Other configured model endpoints
- Model health checks
- Prompt enhancement

The frontend must never call localhost in production.

3. MODEL PROVIDER CORRECTNESS

Audit actual configured model IDs and provider mappings.

Current mappings in the existing code include:

- Gemini (Google).
- DeepSeek (via OpenRouter).
- GPT-OSS (OpenAI via OpenRouter).
- Llama (Meta via OpenRouter).

These labels must not misrepresent actual integrations.

Use the actual configured models and accurate display names,
unless genuine provider integrations are implemented.

Verify model identifiers against available documentation
where network access is available.

Do not invent supported models or API capabilities.

4. MULTI-MODEL EXECUTION

Preserve and verify:

- Send to all models simultaneously.
- Send to an individual model.
- Independent model loading states.
- Independent model error states.
- Individual retries.
- Partial responses when one provider fails.
- Prompt enhancement.
- Conversation context.
- Health monitoring.

One model's failure must not prevent other responses.

Responses should render as soon as individual requests
complete instead of waiting for the slowest provider.

5. CONVERSATION MANAGEMENT

Preserve:
- New conversation.
- Conversation switching.
- Rename.
- Delete.
- Local conversation persistence.
- Conversation context supplied to the models.

Do not silently delete existing browser history.

6. TESTING

Use mocked provider responses if credentials are unavailable.

Verify:
- API contracts.
- Request validation.
- Error handling.
- Independent model failures.
- Prompt enhancement routing.
- Frontend API configuration.

Do not claim live model integrations passed if only
mock responses were tested.

TIME MANAGEMENT:

Stop at 15 minutes.

Implement the minimum coherent architecture needed
to restore the product.

Do not start the redesign yet.

FINAL RESPONSE:

Report:
1. Chosen architecture.
2. Functional fixes.
3. Files changed.
4. Working endpoints.
5. Tests passed.
6. Missing credentials or provider blockers.

Do not begin Phase 3 yet.

# Phase 3:

You are now executing PHASE 3: COMPLETE MULTIMIND UI/UX REDESIGN.

Act as a Lead Product Designer and Senior Frontend Engineer.

OBJECTIVE:
Transform MultiMind from its existing generic-looking
interface into a polished, premium AI SaaS product.

TIMEBOX: 25 minutes.

DESIGN REFERENCES:

Primary:
https://dribbble.com/shots/27515445-AI-Agent-AI-Agent-Platform-Website

Secondary:
https://dribbble.com/shots/27839909-AI-Agent-Website-UI-Design

Use the FIRST reference as the primary inspiration.

Do not copy either design.

Adapt their visual principles to MultiMind's actual
multi-model comparison workflow.

BRAND DIRECTION:

Product: MultiMind
Tagline: One prompt. Multiple perspectives.

Visual direction:
- Premium dark interface.
- Near-black backgrounds.
- Warm orange accents.
- Strong editorial typography.
- Spacious layouts.
- Subtle lighting and depth.
- Refined borders.
- Minimal, purposeful animations.
- Excellent information hierarchy.

DESIGN TOKENS:

Background: #030303
Primary text: #EDECED
Muted text: #878C91
Primary accent: #EA8024
Dark surface: #151515
Elevated surface: #202020
Border: #303030

Use these as initial design tokens.
Introduce supporting colors only when justified.

Typography:
Use a modern sans-serif for application interfaces.
Use a distinctive editorial display font for selected
marketing headlines.

Do not overuse gradients, glassmorphism, glowing cards,
floating AI illustrations or generic SaaS templates.

A. REDESIGN LANDING PAGE

File:
frontend/index.html

Styles:
frontend/css/landing.css

Script:
frontend/js/landing.js

Create these sections:

1. Navigation
2. Hero: "One prompt. Multiple perspectives."
3. Live-looking product demonstration using actual
   MultiMind UI patterns.
4. How it works.
5. Multi-model capabilities.
6. Core features.
7. Supported model integrations.
8. Pricing only if actually implemented.
9. FAQ.
10. Final CTA.
11. Footer.

Rewrite the copy.

Make the message product-specific, natural and concise.

Remove unsupported claims about:
- 99.9% uptime.
- Encryption standards.
- Guaranteed response speeds.
- Cost savings.
- Accuracy improvements.

B. REDESIGN CHAT WORKSPACE

Files:
frontend/chat.html
frontend/css/chat.css
frontend/js/new.js

The chat workspace is the primary product experience.

Redesign:

- Conversation sidebar.
- New conversation action.
- Conversation history.
- Model selector.
- Model status indicators.
- Prompt composer.
- AI responses.
- Loading states.
- Error states.
- Response actions.
- Empty states.

DESKTOP:
Use a balanced 2x2 model comparison layout.

TABLET:
Use two columns.

MOBILE:
Use a model selector or tabs with one focused response.
Do not horizontally squeeze four chat panels.

The user must be able to switch between model responses
without losing conversation context.

Preserve all functionality implemented in Phase 2.

C. COMPONENT CONSISTENCY

Create reusable CSS components and tokens for:

- Buttons.
- Inputs.
- Cards.
- Navigation.
- Modals.
- Model badges.
- Status indicators.
- Tooltips.
- Notifications.
- Loading states.

Avoid unnecessarily duplicating CSS.

Use semantic HTML and accessible controls.

D. ANIMATION

Keep animations restrained.

Use subtle:
- Hover transitions.
- Page entrance transitions.
- Response loading indicators.
- Button feedback.
- Sidebar transitions.

Respect prefers-reduced-motion.

E. VISUAL QUALITY

The result must look like a real, professionally designed
AI SaaS product.

Do not merely change background colors and border radius.

Improve layout, hierarchy, spacing, typography, composition,
interaction patterns and content.

Preserve the existing vanilla HTML/CSS/JavaScript stack.
Do not migrate frameworks just for styling.

TIME MANAGEMENT:

Prioritize the landing page and main chat workspace.

At 25 minutes, stop expanding decorative details.

Ensure all primary product interactions still work.

FINAL RESPONSE:

Report:
1. Landing page changes.
2. Chat workspace changes.
3. Design system created.
4. Files modified.
5. Functionality preserved.
6. Remaining visual improvements.

Do not begin Phase 4 yet.



# Phase 4:

You are now executing PHASE 4: RESPONSIVE QA AND
DEPLOYMENT READINESS.

Act as a Senior QA Engineer and DevOps Engineer.

OBJECTIVE:
Verify the restored MultiMind application, test responsive
layouts, fix critical regressions and prepare deployment.

TIMEBOX: 10 minutes.

1. FUNCTIONAL REGRESSION TESTING

Verify:

- Landing page loads.
- Navigation works.
- Chat page loads.
- New conversation works.
- Prompt submission works.
- Individual model selection works.
- Multi-model selection works.
- Independent responses render.
- Loading indicators work.
- Provider errors are handled.
- Prompt enhancement works.
- Conversation switching works.
- Conversation deletion works.
- Conversation history survives refresh.
- Response copying works.

Use mocked provider responses when real credentials
are unavailable.

Clearly identify mock tests versus live API tests.

2. RESPONSIVE QA

Test these viewport sizes:

Desktop: 1440px
Laptop: 1024px
Tablet: 768px
Mobile: 390px
Small mobile: 320px

Check:

- No unintended horizontal scrolling.
- Navigation works on mobile.
- Sidebar behaves correctly.
- Model panels fit their layouts.
- Mobile model switching works.
- Prompt composer is usable.
- Buttons are touch-friendly.
- Long AI responses wrap properly.
- Modals fit the viewport.
- No overlapping controls.
- No clipped content.

Use Playwright or another existing browser-testing
tool if already installed.

Do not spend time installing a large new testing stack.

3. CODE AND BUILD VALIDATION

Run applicable checks:

Python:
python -m compileall api backend

Git:
git diff --check

Additional checks:
- Search production paths for localhost URLs.
- Verify no hardcoded credentials remain.
- Verify .env files are not tracked.
- Check imports and API routes.
- Validate frontend JavaScript syntax.
- Confirm deployment configuration.

Fix critical errors before proceeding.

4. DEPLOYMENT PREPARATION

Inspect vercel.json and the final API architecture.

Ensure:
- Frontend routes work.
- API routes resolve correctly.
- Environment variables are documented by name.
- Provider keys remain server-side.
- Production does not depend on localhost.
- CORS allows the intended origins.
- Missing credentials produce understandable errors.

Use the existing deployment configuration where viable.

Do not introduce an unnecessary second hosting architecture.

Check whether Vercel CLI is installed and authenticated.

If preview deployment is authorized and all required
configuration is available, create a preview deployment.

Do not deploy to production without explicit approval.

Do not use exposed or unrotated credentials.

If deployment is blocked, provide the exact remaining
manual configuration and deployment commands.

5. FINAL STATUS REPORT

Provide:

- Functional test results.
- Responsive test results for each viewport.
- Security regression results.
- Build and syntax validation.
- Deployment readiness.
- Preview URL if successfully deployed.
- Remaining blockers.
- Known limitations.

Never mark a test as passed if it was not executed.

TIME MANAGEMENT:

Stop at the 10-minute limit.

Prioritize critical regressions and deployment blockers.
Do not start unrelated enhancements.

The target is a working, testable MVP revival,
not an unsupported claim of complete production readiness.
