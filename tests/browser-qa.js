/* Phase 4 browser QA harness.
 *
 * Drives an installed Chrome/Edge over the DevTools protocol. No npm
 * dependencies and no network access: provider calls are mocked in the page.
 *
 *   node tests/browser-qa.js
 *
 * Screenshots are written to .qa-screenshots/ for manual visual review.
 */

'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, '.qa-screenshots');
const PORT = 9333;
const BASE = 'http://127.0.0.1:8000';

const CHROME_CANDIDATES = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!chromePath) {
    console.error('No Chrome or Edge installation found.');
    process.exit(2);
}

fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0;
const failures = [];

function check(name, condition, detail) {
    if (condition) {
        passed += 1;
        console.log('ok - ' + name);
    } else {
        failures.push(name + (detail ? ': ' + detail : ''));
        console.error('not ok - ' + name + (detail ? ' — ' + detail : ''));
    }
}

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, timeout, label) {
    const started = Date.now();
    let lastError = null;
    while (Date.now() - started < timeout) {
        try {
            const value = await fn();
            if (value) return value;
        } catch (error) {
            lastError = error;
        }
        await delay(100);
    }
    throw new Error('Timed out waiting for ' + label + (lastError ? ' (' + lastError.message + ')' : ''));
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'multimind-qa-'));
const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    'about:blank'
], { stdio: 'ignore' });

let socket;
let messageId = 0;
const pending = new Map();

function send(method, params) {
    return new Promise((resolve, reject) => {
        const id = ++messageId;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params: params || {} }));
    });
}

async function evaluate(expression, awaitPromise) {
    const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: Boolean(awaitPromise),
        returnByValue: true,
        userGesture: true
    });
    if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.text || 'Evaluation failed');
    }
    return result.result.value;
}

async function navigate(url) {
    await send('Page.navigate', { url });
    await waitFor(
        () => evaluate('document.readyState === "complete"'),
        8000,
        'document load'
    );
    await delay(150);
}

async function setViewport(width, height) {
    await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width <= 768
    });
}

async function screenshot(name) {
    const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(result.data, 'base64'));
}

const mockSource = `
window.__qa = { chatCalls: [], enhanceCalls: [], confirmAnswer: true };
window.confirm = function () { return window.__qa.confirmAnswer; };
function qaJson(data, status) {
    return Promise.resolve(new Response(JSON.stringify(data), {
        status: status || 200,
        headers: { 'Content-Type': 'application/json' }
    }));
}
const qaRealFetch = window.fetch.bind(window);
window.fetch = function (input, init) {
    const raw = typeof input === 'string' ? input : input.url;
    const url = new URL(raw, location.href);
    const route = url.pathname;
    if (/{health}$/.test(route)) {
        return qaJson({ status: 'healthy', configured: true, model: 'mock', provider: 'mock' });
    }
    if (route === '/api/enhance') {
        const body = JSON.parse(init.body);
        window.__qa.enhanceCalls.push(body.prompt);
        return qaJson({
            improved_prompt: 'Improved: ' + body.prompt,
            model: 'Gemini',
            provider: 'Google'
        });
    }
    const match = route.match(/\\/api\\/(gemini|deepseek|gptoss|llama)$/);
    if (match) {
        const body = JSON.parse(init.body);
        const key = match[1];
        window.__qa.chatCalls.push({ model: key, prompt: body.prompt, history: body.conversationHistory });
        const wait = key === 'deepseek' ? 420 : 90;
        return new Promise(function (resolve) {
            setTimeout(function () {
                resolve(qaJson({
                    response: '**' + key + '** response to "' + body.prompt + '"\\n\\n- independent\\n- rendered',
                    model: key,
                    provider: 'mock'
                }));
            }, wait);
        });
    }
    return qaRealFetch(input, init);
};
`;

async function connect() {
    await waitFor(async () => {
        try {
            const response = await fetch('http://127.0.0.1:' + PORT + '/json/list');
            return response.ok;
        } catch (error) {
            return false;
        }
    }, 12000, 'Chrome DevTools endpoint');

    const targets = await fetch('http://127.0.0.1:' + PORT + '/json/list').then((r) => r.json());
    const page = targets.find((target) => target.type === 'page');
    socket = new WebSocket(page.webSocketDebuggerUrl);

    await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve);
        socket.addEventListener('error', reject);
    });

    socket.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (!message.id || !pending.has(message.id)) return;
        const handler = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) handler.reject(new Error(message.error.message));
        else handler.resolve(message.result);
    });

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: mockSource });
}

async function layoutSnapshot() {
    return evaluate(`(function () {
        const doc = document.documentElement;
        const overflow = Math.max(doc.scrollWidth, document.body.scrollWidth) - window.innerWidth;
        const tooWide = Array.from(document.querySelectorAll('body *')).filter(function (el) {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (style.position === 'fixed' || style.display === 'none' || style.visibility === 'hidden') return false;
            return rect.width > window.innerWidth + 1 || rect.left < -1 || rect.right > window.innerWidth + 1;
        }).slice(0, 8).map(function (el) {
            return el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ').filter(Boolean).slice(0, 2).join('.');
        });
        const tapTargets = Array.from(document.querySelectorAll('a.button, button')).filter(function (el) {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (style.display === 'none') return false;
            return rect.height < 32 || rect.width < 32;
        }).map(function (el) {
            return el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ').filter(Boolean).slice(0, 2).join('.') + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height);
        });
        return {
            width: window.innerWidth,
            overflow: overflow,
            tooWide: tooWide,
            tapTargets: tapTargets,
            bodyHeight: document.body.scrollHeight
        };
    })()`);
}

async function runLandingChecks(width, height, name) {
    await setViewport(width, height);
    await navigate(BASE + '/');
    await delay(350);

    const snapshot = await layoutSnapshot();
    check('landing ' + name + ' has no horizontal overflow', snapshot.overflow <= 0, 'overflow=' + snapshot.overflow + ' ' + JSON.stringify(snapshot.tooWide));
    check('landing ' + name + ' has no undersized tap targets', snapshot.tapTargets.length === 0, snapshot.tapTargets.join(', '));

    const content = await evaluate(`(function () {
        return {
            headline: (document.querySelector('.hero-copy h1') || {}).innerText || '',
            modelCards: document.querySelectorAll('.model-card').length,
            faq: document.querySelectorAll('.faq-list details').length,
            navOpen: getComputedStyle(document.getElementById('siteNav')).display,
            ctaHref: (document.querySelector('.hero-actions .button-primary') || {}).getAttribute ? document.querySelector('.hero-actions .button-primary').getAttribute('href') : ''
        };
    })()`);
    check('landing ' + name + ' renders the hero', content.headline.indexOf('One prompt') !== -1);
    check('landing ' + name + ' lists 4 real model cards', content.modelCards === 4, String(content.modelCards));
    check('landing ' + name + ' has FAQ entries', content.faq === 6, String(content.faq));
    check('landing ' + name + ' CTA opens workspace', content.ctaHref === '/chat');

    if (width <= 860) {
        await evaluate(`document.getElementById('menuToggle').click()`);
        await delay(150);
        const opened = await evaluate(`document.getElementById('siteNav').classList.contains('is-open') && document.getElementById('menuToggle').getAttribute('aria-expanded') === 'true'`);
        check('landing ' + name + ' mobile menu opens accessibly', opened === true);
        await evaluate(`document.getElementById('menuToggle').click()`);
    }

    await screenshot('landing-' + name);
}

async function chatReady() {
    await waitFor(
        () => evaluate(`window.multiMindWorkspace && !document.querySelector('.status-pill.is-checking')`),
        8000,
        'workspace ready'
    );
}

async function runChatChecks(width, height, name) {
    await setViewport(width, height);
    await navigate(BASE + '/chat');
    await chatReady();
    await delay(250);

    const snapshot = await layoutSnapshot();
    check('chat ' + name + ' has no horizontal overflow', snapshot.overflow <= 0, 'overflow=' + snapshot.overflow + ' ' + JSON.stringify(snapshot.tooWide));

    const base = await evaluate(`(function () {
        const panels = Array.from(document.querySelectorAll('.model-panel'));
        return {
            panels: panels.length,
            visible: panels.filter(function (p) { return getComputedStyle(p).display !== 'none'; }).length,
            online: document.querySelectorAll('.status-pill.is-online').length,
            tabs: getComputedStyle(document.getElementById('modelTabs')).display,
            composer: !!document.querySelector('.composer'),
            inputVisible: document.getElementById('messageInput').getBoundingClientRect().height > 0,
            buttons: Array.from(document.querySelectorAll('.composer button')).filter(function (b) {
                const r = b.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) return false;
                return getComputedStyle(b).display !== 'none' && (r.height < 32 || r.width < 32);
            }).length
        };
    })()`);

    check('chat ' + name + ' renders 4 panels', base.panels === 4, String(base.panels));
    check('chat ' + name + ' reports all models online', base.online === 4, String(base.online));
    check('chat ' + name + ' composer is visible', base.composer && base.inputVisible);
    check('chat ' + name + ' composer controls are tap-friendly', base.buttons === 0, String(base.buttons));
    if (width <= 900) {
        check('chat ' + name + ' shows one focused panel on small screens', base.visible === 1, String(base.visible));
    } else {
        check('chat ' + name + ' shows the comparison grid', base.visible === 4, String(base.visible));
    }

    if (width <= 900) {
        const switched = await evaluate(`(function () {
            const tabs = document.querySelectorAll('.mobile-model-tab');
            tabs[2].click();
            const active = document.querySelector('.model-panel.is-mobile-active');
            return tabs[2].classList.contains('is-active') && active && active.dataset.model === tabs[2].dataset.model;
        })()`);
        check('chat ' + name + ' mobile model switching works', switched === true);
    }

    await evaluate(`localStorage.clear()`);
    await navigate(BASE + '/chat');
    await chatReady();
    await delay(200);

    const xssPrompt = 'Hello <img src=x onerror="window.__qa.xss=1"> <script>window.__qa.xss=2</script>';
    await evaluate(`(function () {
        const input = document.getElementById('messageInput');
        input.value = ${JSON.stringify(xssPrompt)};
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('sendButton').click();
    })()`);

    await delay(230);
    const partial = await evaluate(`(function () {
        const gemini = document.querySelector('[data-model="gemini"] .panel-messages');
        const deepseek = document.querySelector('[data-model="deepseek"] .panel-messages');
        return {
            geminiDone: !!gemini.querySelector('.message-assistant:not(.is-error)') && !gemini.querySelector('.typing-indicator'),
            deepseekLoading: !!deepseek.querySelector('.typing-indicator'),
            calls: window.__qa.chatCalls.length
        };
    })()`);
    check('chat sends one request per model in parallel', partial.calls === 4, String(partial.calls));
    check('chat renders fast responses before slow ones', partial.geminiDone && partial.deepseekLoading, JSON.stringify(partial));

    await waitFor(
        () => evaluate(`document.querySelectorAll('.message-assistant:not(.is-error)').length >= 4`),
        4000,
        'all mocked responses'
    );
    await delay(150);

    const after = await evaluate(`(function () {
        const titles = Array.from(document.querySelectorAll('.conversation-title')).map(function (el) { return el.textContent; });
        const userMessages = Array.from(document.querySelectorAll('.message-user'));
        return {
            xss: window.__qa.xss || 0,
            injectedImages: document.querySelectorAll('.panel-messages img, .conversation-list img').length,
            injectedScripts: document.querySelectorAll('.panel-messages script, .conversation-list script').length,
            assistantCount: document.querySelectorAll('.message-assistant:not(.is-error)').length,
            title: titles[0] || '',
            titleChildElements: Array.from(document.querySelectorAll('.conversation-title')).reduce(function (total, el) {
                return total + el.children.length;
            }, 0),
            userTextRendered: userMessages.length > 0 && userMessages[0].textContent === ${JSON.stringify(xssPrompt)},
            stored: !!localStorage.getItem('multimind_conversations')
        };
    })()`);

    check('chat neutralizes injected HTML in prompts', after.xss === 0 && after.injectedImages === 0 && after.injectedScripts === 0, JSON.stringify(after));
    check('chat keeps the raw prompt in its user bubble', after.userTextRendered === true);
    check('chat renders an answer in every panel', after.assistantCount >= 4, String(after.assistantCount));
    check('chat stores conversation history', after.stored === true);
    check('chat sidebar title stays plain text', after.titleChildElements === 0 && after.title.length > 0, after.title);

    await evaluate(`document.getElementById('enhanceButton').click()`);
    await delay(150);
    const enhanceNoPrompt = await evaluate(`window.__qa.enhanceCalls.length`);
    check('prompt enhancement requires a prompt', enhanceNoPrompt === 0, String(enhanceNoPrompt));

    await evaluate(`(function () {
        const input = document.getElementById('messageInput');
        input.value = 'make this better';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('enhanceButton').click();
    })()`);
    await waitFor(
        () => evaluate(`document.getElementById('messageInput').value.indexOf('Improved:') === 0`),
        3000,
        'enhanced prompt'
    );
    check('prompt enhancement uses the shared endpoint', (await evaluate(`window.__qa.enhanceCalls.length`)) === 1);

    const beforeSolo = await evaluate(`window.__qa.chatCalls.length`);
    await evaluate(`(function () {
        document.getElementById('modelPickerBtn').click();
        document.querySelector('.model-option[data-model="deepseek"]').click();
        const input = document.getElementById('messageInput');
        input.value = 'solo question';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('sendButton').click();
    })()`);
    await waitFor(
        () => evaluate(`window.__qa.chatCalls.length === ${beforeSolo} + 1`),
        3000,
        'single-model send'
    );
    await delay(500);
    const solo = await evaluate(`(function () {
        const calls = window.__qa.chatCalls;
        const last = calls[calls.length - 1];
        return {
            model: last.model,
            prompt: last.prompt,
            singleLayout: document.getElementById('responseGrid').classList.contains('is-single'),
            groupCount: document.querySelectorAll('[data-model="deepseek"] .message-user').length
        };
    })()`);
    check('individual model selection sends only to that model', solo.model === 'deepseek' && solo.prompt === 'solo question', JSON.stringify(solo));
    check('individual selection switches to a single-panel layout', solo.singleLayout === true);

    // Reload: history and rendered conversation must survive.
    await navigate(BASE + '/chat');
    await chatReady();
    await delay(400);
    const restored = await evaluate(`(function () {
        return {
            titles: document.querySelectorAll('.conversation-title').length,
            assistant: document.querySelectorAll('.message-assistant:not(.is-error)').length,
            user: document.querySelectorAll('.message-user').length,
            heading: document.getElementById('workspaceHeading').textContent
        };
    })()`);
    check('chat history survives a full reload', restored.titles >= 1 && restored.user >= 1 && restored.assistant >= 4, JSON.stringify(restored));

    // Delete the current conversation with a mocked confirm.
    await evaluate(`(function () {
        window.__qa.confirmAnswer = true;
        const button = document.querySelector('.conversation-item .conversation-action.is-danger');
        button.click();
    })()`);
    await delay(250);
    const deleted = await evaluate(`document.querySelectorAll('.conversation-item').length`);
    check('chat conversation deletion works', deleted === 0, String(deleted));

    await screenshot('chat-' + name);
}

async function runNewConversationCheck() {
    await setViewport(1440, 900);
    await navigate(BASE + '/chat');
    await chatReady();
    await evaluate(`(function () {
        const input = document.getElementById('messageInput');
        input.value = 'first conversation';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('sendButton').click();
    })()`);
    await waitFor(
        () => evaluate(`document.querySelectorAll('.message-assistant:not(.is-error)').length >= 4 && document.querySelectorAll('.typing-indicator').length === 0`),
        4000,
        'first answers'
    );
    await evaluate(`document.getElementById('newChatBtn').click()`);
    await delay(200);
    const state = await evaluate(`({
        messages: document.querySelectorAll('.message-user').length + document.querySelectorAll('.message-assistant').length,
        heading: document.getElementById('workspaceHeading').textContent,
        conversations: document.querySelectorAll('.conversation-item').length,
        empty: document.querySelectorAll('.panel-empty').length
    })`);
    check('new conversation clears panels but keeps history', state.messages === 0 && state.conversations >= 1 && state.empty === 4, JSON.stringify(state));
    check('new conversation updates the heading', state.heading === 'New conversation', state.heading);
}

async function main() {
    await connect();

    const sizes = [
        [1440, 900, '1440'],
        [1024, 900, '1024'],
        [768, 900, '768'],
        [390, 844, '390'],
        [320, 720, '320']
    ];

    for (const [width, height, name] of sizes) {
        await runLandingChecks(width, height, name);
    }

    await setViewport(1440, 900);
    await navigate(BASE + '/chat');
    await chatReady();
    await evaluate(`localStorage.clear()`);
    await navigate(BASE + '/chat');
    await chatReady();
    await runNewConversationCheck();

    for (const [width, height, name] of sizes) {
        await runChatChecks(width, height, name);
    }

    const summary = await evaluate(`({
        apiBase: window.MultiMindConfig.apiBase,
        models: window.MultiMindConfig.modelOrder
    })`);
    check('frontend uses same-origin /api', summary.apiBase === '/api', summary.apiBase);
    check('frontend model registry has 4 entries', summary.models.length === 4, summary.models.join(','));
}

main()
    .then(() => {
        console.log('\n' + passed + ' browser checks passed, ' + failures.length + ' failed.');
        console.log('Screenshots: ' + SHOTS);
        if (failures.length) {
            failures.forEach((failure) => console.error('FAIL: ' + failure));
            process.exitCode = 1;
        }
    })
    .catch((error) => {
        console.error('Browser QA crashed:', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        try { if (socket) socket.close(); } catch (error) { /* ignore */ }
        chrome.kill();
        await delay(300);
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch (error) { /* ignore */ }
    });
