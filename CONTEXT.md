
# PROJECT: MULTIMIND — COMPLETE PRODUCT REVIVAL

## YOUR ROLE

You are OpenCode, acting as the Senior Full-Stack Engineer,
Security Engineer and UI/UX Implementation Engineer.

You are responsible for implementing this project, not merely
providing recommendations.

Follow the specifications below, inspect the existing codebase,
make technical decisions, implement changes, test them and
document the results.

I am directing the technical and product requirements.
You are responsible for engineering execution.

Do not blindly rewrite the application. Understand what exists
and preserve useful functionality.

---

# 1. PRODUCT CONTEXT

Product: MultiMind

GitHub: https://github.com/myousafmarfani/multi-mind-application

MultiMind is a multi-model AI chat and comparison platform.

Its core idea:

A user submits one prompt, and multiple AI models receive
the same prompt simultaneously.

The user can compare their responses within one workspace.

Existing capabilities include:

- Parallel AI responses.
- Multiple model selection.
- Individual model response panels.
- Conversation history.
- Prompt enhancement.
- Model availability monitoring.
- Response copying and feedback.
- Keyboard shortcuts.

This is NOT an autonomous AI-agent builder.
Do not introduce unrelated agent-builder functionality.

The main product value is multi-model comparison.

Position the product around:

"One prompt. Multiple perspectives."

---

# 2. MANDATORY INITIAL REPOSITORY AUDIT

Before editing:

1. Read README.md and DEPLOYMENT_GUIDE.md.
2. Read AGENTS.md or other repository instructions if present.
3. Inspect the entire repository structure.
4. Inspect git status and existing local modifications.
5. Understand the active frontend entry points.
6. Map every frontend API request to its backend endpoint.
7. Identify duplicated or abandoned implementations.
8. Identify security and functional problems.

Important existing architecture:

- Python FastAPI backend.
- Vanilla HTML, CSS and JavaScript frontend.
- Separate backend services under backend/.
- Vercel serverless functions under api/.
- The active chat.html loads frontend/js/new.js.
- frontend/js/chat.js is another implementation and
  must be assessed before deciding whether to retain it.
- vercel.json defines an existing Vercel deployment strategy.

There are competing API implementations.

The active frontend currently uses localhost URLs on ports
8001–8004, whereas other files use relative /api routes.

Resolve this architectural inconsistency.

Do not assume the deployment guide reflects the actual
implementation.

Do not start a framework migration unless the audit proves
it is necessary.

Create a technical implementation plan and proceed with
the implementation.

Do not overwrite existing uncommitted work.

---

# 3. SECURITY — HIGHEST PRIORITY

The public repository currently contains exposed credentials.

Some were committed in backend/.env and an OpenRouter
credential was hardcoded in backend/chatgpt_llm.py.

Treat all exposed credentials as compromised.

IMPORTANT:
- Never print or display secret values.
- Never put secrets in logs, reports or generated code.
- Never copy credentials into frontend code.
- Never create commits containing credentials.
- Do not attempt to use the exposed credentials.

Implement:

A. Environment security
- Remove tracked .env files from Git.
- Preserve local environment files where possible.
- Add appropriate .env exclusions to .gitignore.
- Allow a safe .env.example with placeholders.
- Remove all hardcoded credentials.
- Read provider credentials exclusively from environment
  variables.
- Validate required credentials at application startup.
- Give safe configuration errors when keys are missing.

B. DOM-XSS protection
- Inspect all innerHTML usage.
- Specifically fix the conversation-title rendering issue
  in frontend/js/new.js.
- User-generated titles must never be interpolated as
  unsanitized HTML.
- Prefer DOM creation APIs and textContent.
- Remove inline JavaScript event handlers from dynamic
  content where practical.
- Safely render AI Markdown and links.
- Ensure external links use appropriate security attributes.

C. API protection
- Replace unrestricted CORS with explicit allowed origins.
- Implement reasonable request rate limiting.
- Limit prompt length and conversation-history size.
- Validate API request payloads.
- Protect expensive AI provider endpoints against abuse.
- Handle timeouts and excessive concurrent requests.
- Return sanitized errors without exposing credentials
  or provider internals.

For serverless deployment, do not rely solely on
process-local rate-limiting memory.

D. Privacy
- Remove logging of complete prompts and conversation
  history.
- Log operational metadata only.
- Keep API credentials server-side.
- Preserve local conversation history functionality.
- Make browser-only storage behavior clear.

Do not rewrite Git history automatically.
First document the exposed-secret remediation steps.
The owner must revoke and rotate credentials before
production use.

---

# 4. RESTORE FUNCTIONALITY AND UNIFY API ARCHITECTURE

This is a critical requirement.

The application currently has two backend implementations
and inconsistent API paths.

Establish ONE reliable source of truth.

The following must work:

1. Gemini chat.
2. Second model chat.
3. Third model chat.
4. Fourth model chat.
5. Health checks.
6. Prompt enhancement.
7. Parallel requests.
8. Individual model selection.
9. Conversation history.
10. Error handling and retries.

Resolve the current localhost:8001–8004 dependency.

Production users must never depend on services running
on their own localhost.

Choose a consistent deployment architecture based on
the existing Vercel configuration.

Prefer same-origin /api endpoints if the existing
Vercel serverless approach is viable.

Otherwise implement a configurable API base URL and
a properly configured backend deployment.

Ensure local development and production use the
same API contract.

No hardcoded production or localhost API URLs.

Also fix prompt enhancement. It currently makes separate
localhost requests and must use the same centralized
API configuration.

Consolidate duplicated backend implementations carefully.
Do not remove legacy files until their functionality
has been mapped and verified.

Document the selected architecture.

---

# 5. MODEL PROVIDER CORRECTNESS

The existing model names do not accurately represent
all their configured underlying models.

Current source configuration includes:

- Gemini (Google).
- DeepSeek (via OpenRouter).
- GPT-OSS / OpenAI (via OpenRouter).
- Llama (Meta via OpenRouter).

Verify the current model IDs and supported API formats
against official provider documentation.

Do not invent model integrations.

If actual ChatGPT, Claude or Grok APIs are not configured,
do not display their branding or logos as though those
models are being used.

Either:

1. Implement genuine integrations using the correct
   provider APIs and environment variables, or
2. Display the actual underlying model names accurately.

Create a centralized model/provider configuration.

Each model should have:

- Display name.
- Provider name.
- Model identifier.
- API adapter.
- Availability status.
- Error state.
- Timeout configuration.

A missing provider key must not break the other models.

One failed model must not prevent the other models
from returning their responses.

---

# 6. BRANDING AND DESIGN DIRECTION

Primary reference:

https://dribbble.com/shots/27515445-AI-Agent-AI-Agent-Platform-Website

Secondary reference:

https://dribbble.com/shots/27839909-AI-Agent-Website-UI-Design

Use the FIRST reference as the primary direction.

Its visual principles:

- Premium dark interface.
- Strong editorial typography.
- Restrained warm-orange accents.
- Intentional negative space.
- Subtle lighting and visual depth.
- Clear information hierarchy.
- Data visualization without unnecessary clutter.

The second reference can inform modular panels
and structured interface organization.

Do not copy either design.
Create an original MultiMind visual identity.

## Proposed color tokens

Near black: #030303
Primary text: #EDECED
Muted text: #878C91
Primary accent: #EA8024
Dark surface: #151515
Elevated surface: #202020
Border: #303030

You may introduce supporting shades when needed
for accessibility, states and visual hierarchy.

## Typography

Use a refined combination:

- Editorial display typography for selected marketing
  headings.
- Modern, readable sans-serif for the application.
- Consistent typography scale.
- Excellent readability for long AI responses.

Avoid:
- Excessive gradients.
- Random floating elements.
- Generic AI brain illustrations.
- Unnecessary glassmorphism.
- Excessive rounded cards.
- Overused animated backgrounds.
- Generic AI-generated marketing sections.

The application must feel like a thoughtfully designed
product, not a collection of generated components.

---

# 7. REDESIGN THE LANDING PAGE

Rework frontend/index.html and its associated styles/scripts.

Create a premium marketing experience.

Suggested structure:

1. Navigation
   - MultiMind identity.
   - Product.
   - Features.
   - How it works.
   - Pricing, only where actually implemented.
   - Get started.

2. Hero
   Headline: "One prompt. Multiple perspectives."

   Supporting copy that explains how MultiMind lets
   users compare multiple AI model responses together.

   Include a compelling product preview showing one
   prompt being sent to multiple model panels.

3. Product demonstration
   Show the actual multi-model comparison experience.
   Make it visually clear how the product works.

4. Core features
   - Parallel AI responses.
   - Response comparison.
   - Prompt enhancement.
   - Conversation history.
   - Multiple model support.

5. How it works
   Explain the product in three clear steps.

6. Model integrations
   Display only genuinely configured models.

7. Pricing
   Keep only if the plans and billing functionality
   are actually supported.

8. FAQ
   Answer real product-related questions.

9. CTA and footer.

Rewrite marketing content.

No generic AI marketing language.

Do not make unsupported claims about:
- Uptime.
- Encryption.
- Response speeds.
- Cost savings.
- Number of users.
- Accuracy.

Replace unsupported figures with real functionality
or remove them.

Verify the creator attribution. Do not publish
incorrect personal branding.

---

# 8. REDESIGN THE CHAT WORKSPACE

This is the application's most important screen.

Retain the product's multi-model comparison concept.

Create a premium workspace with:

A. Sidebar
- New conversation.
- Conversation history.
- Search, if implemented.
- Rename and delete actions.
- Collapsible layout.

B. Main workspace
- Product header.
- Selected model information.
- Model health indicators.
- Clear comparison controls.

C. Prompt composer
- Large, comfortable input.
- Prompt enhancement.
- Model selection.
- Send action.
- Loading state.
- Keyboard shortcuts.

D. Response comparison
- Individual model identity.
- Response content.
- Loading indicators.
- Error states.
- Copy response.
- Retry individual response.
- Clear separation between models.

Desktop:
Use a balanced comparison layout, preferably a 2x2
grid where this improves readability.

Tablet:
Use two columns.

Mobile:
Use a model selector or tabs with one focused
response panel.

Do not force users to horizontally scroll through
four oversized chat panels on mobile.

Responses should appear as they complete, without
requiring every model request to finish first.

Preserve independent model errors and retries.

---

# 9. RESPONSIVE DESIGN AND ACCESSIBILITY

Implement and verify:

- Desktop: 1440px and above.
- Laptop: 1024px.
- Tablet: 768px.
- Mobile: 390px.
- Small mobile: 320px.

Requirements:

- No unintended horizontal overflow.
- Proper sidebar behavior.
- Readable AI responses.
- Touch-friendly controls.
- Consistent spacing.
- Responsive navigation.
- Proper modal sizing.
- Responsive prompt composer.
- Accessible focus states.
- Keyboard navigation.
- Semantic HTML.
- Appropriate contrast.

Respect reduced-motion preferences.

Responsive behavior must be tested, not merely
implemented through media queries.

---

# 10. CLEAN UP THE FRONTEND

Review and consolidate existing frontend JavaScript.

The active implementation currently uses new.js,
while chat.js contains overlapping functionality.

Choose one maintainable implementation.

Organize the code logically without introducing
unnecessary dependencies.

Use reusable functions for:

- API communication.
- Model state.
- Conversation management.
- Markdown rendering.
- Notifications.
- UI interactions.

Avoid excessive global state and duplicated logic.

Maintain existing functionality wherever possible.

---

# 11. TESTING

Do not finish after visual changes.

Test the complete application.

Backend:
- Every model endpoint.
- Missing API keys.
- Invalid API responses.
- Rate limiting.
- Timeout behavior.
- Request validation.
- Health endpoints.
- Provider-specific errors.

Frontend:
- Send prompt to all models.
- Send prompt to one model.
- Partial model failure.
- Prompt enhancement.
- Conversation creation.
- Conversation switching.
- Conversation rename.
- Conversation deletion.
- Response copying.
- Response rendering.
- Page refresh and local history.

Security:
- DOM-XSS regression test.
- CORS behavior.
- No exposed credentials.
- No raw prompts in server logs.
- Request-size validation.

UI:
- Desktop.
- Tablet.
- Mobile.
- Keyboard interaction.
- Loading and error states.

Use mock provider responses for automated testing
where real credentials are unavailable.

Never claim a real provider integration passed
if it was only tested using mocks.

---

# 12. DEPLOYMENT AND DOCUMENTATION

Preserve or improve the existing deployment strategy.

Ensure frontend and backend are correctly connected.

No application feature should depend on a developer's
local machine after deployment.

Update:

- README.md.
- DEPLOYMENT_GUIDE.md.
- .env.example.
- .gitignore.

Document:

1. Prerequisites.
2. Environment variables by name only.
3. Local development instructions.
4. Backend startup.
5. Frontend startup.
6. Production API configuration.
7. Deployment instructions.
8. Security considerations.

Never include real credentials in documentation.

Do not deploy or push to GitHub without approval.

---

# 13. IMPLEMENTATION RULES

Work in phases.

Phase 0: Repository audit and technical plan.
Phase 1: Security and credential remediation.
Phase 2: Backend/API architecture and functional fixes.
Phase 3: Brand identity and design system.
Phase 4: Landing page redesign.
Phase 5: Chat workspace redesign.
Phase 6: Responsive implementation.
Phase 7: Testing and documentation.

Do not stop after producing the plan.
Continue implementing the agreed scope.

At each phase:
- Explain what was changed.
- Run relevant tests.
- Fix regressions.
- Preserve existing working functionality.

Do not:
- Expose secrets.
- Introduce fake API responses into production.
- Misrepresent model providers.
- Remove working features without justification.
- Introduce unnecessary dependencies.
- Rewrite the entire stack without technical justification.
- Change Git history automatically.
- Push or deploy without approval.

If a requirement cannot be implemented due to
missing credentials or external service access,
implement the safe integration structure and
document the remaining configuration.

---

# 14. DEFINITION OF DONE

The project is complete only when:

1. MultiMind has one consistent backend architecture.
2. The active frontend works locally and in production.
3. No localhost API URLs remain in production paths.
4. Each model is accurately identified.
5. Parallel model responses work independently.
6. Prompt enhancement works through the same API.
7. Conversation history works.
8. DOM-XSS issue is fixed.
9. Exposed secrets are removed from the current codebase.
10. API abuse protections are implemented.
11. Sensitive conversation data is no longer logged.
12. The landing page has a coherent visual identity.
13. The chat workspace is redesigned.
14. Mobile, tablet and desktop layouts are usable.
15. Existing essential functionality is preserved.
16. Automated tests pass.
17. Documentation reflects the actual implementation.

---

# FINAL REPORT

When finished, provide:

1. Summary of the implemented changes.
2. Files created, modified and removed.
3. Security issues resolved.
4. Functional issues resolved.
5. UI/UX improvements.
6. Responsive testing results.
7. Automated test results.
8. Environment variables still required,
   listing names only.
9. Remaining deployment steps.
10. Known limitations.

Be factual. Clearly distinguish tested functionality
from features that could not be tested.

The goal is to revive MultiMind as a reliable,
secure, polished multi-model AI product.

Begin with the repository audit and proceed.
