const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 9334;
const BASE = 'http://127.0.0.1:8000';
const CHROME_CANDIDATES = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find((c) => fs.existsSync(c));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'multimind-debug-'));
const chrome = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-sandbox', '--disable-dev-shm-usage', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile, 'about:blank'
], { stdio: 'ignore' });

let socket; let messageId = 0; const pending = new Map();
function send(method, params) {
    return new Promise((resolve, reject) => {
        const id = ++messageId; pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params: params || {} }));
    });
}
async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Eval failed');
    return result.result.value;
}
async function navigate(url) {
    await send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, 1500));
}

(async () => {
    await new Promise((resolve, reject) => {
        const tries = setInterval(async () => {
            try {
                const resp = await fetch('http://127.0.0.1:' + PORT + '/json/list');
                if (resp.ok) { clearInterval(tries); resolve(); }
            } catch (e) {}
        }, 300);
        setTimeout(() => { clearInterval(tries); reject(new Error('no cdp')); }, 15000);
    });
    const targets = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
    const page = targets.find((t) => t.type === 'page');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve); socket.addEventListener('error', reject); });
    socket.addEventListener('message', (event) => {
        const m = JSON.parse(event.data);
        if (!m.id || !pending.has(m.id)) return;
        const h = pending.get(m.id); pending.delete(m.id);
        if (m.error) h.reject(new Error(m.error.message)); else h.resolve(m.result);
    });
    await send('Page.enable'); await send('Runtime.enable');
    await navigate(BASE + '/');
    await new Promise((r) => setTimeout(r, 1000));
    const buttons = await evaluate(`(function(){
        return Array.from(document.querySelectorAll('a.button, button')).map(el => ({
            tag: el.tagName,
            class: el.className,
            rect: JSON.stringify(el.getBoundingClientRect()),
            text: el.textContent ? el.textContent.slice(0,40) : ''
        }));
    })()`);
    console.log('URL:', await evaluate('location.href'));
    console.log('Title:', await evaluate('document.title'));
    console.log('BUTTONS:', JSON.stringify(buttons, null, 2));
    socket.close(); chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
})().catch((e) => { console.error('ERR', e.message); try { socket.close(); chrome.kill(); } catch (_) {} process.exit(1); });
