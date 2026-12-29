// Starts real Chrome with Nova installed, opens Nova's side panel with its
// keyboard shortcut and gives tests a way to talk to both.
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const extension = path.join(here, '..', 'extension');
const TYPES = { '.html': 'text/html', '.webm': 'video/webm' };
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function until(check, what, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(60);
  }
}

// A small DevTools client, because Playwright does not expose side panels.
class Panel {
  static async connect(url) {
    const panel = new Panel();
    panel.socket = new WebSocket(url);
    panel.waiting = new Map();
    panel.next = 1;
    await new Promise((done, fail) => { panel.socket.onopen = done; panel.socket.onerror = fail; });
    panel.socket.onmessage = ({ data }) => {
      const { id, result, error } = JSON.parse(data);
      const reply = panel.waiting.get(id);
      panel.waiting.delete(id);
      if (reply) error ? reply.fail(new Error(error.message)) : reply.done(result);
    };
    return panel;
  }
  send(method, params = {}) {
    const id = this.next++;
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
}

export async function start({ size = '1400,960', routes = {} } = {}) {
  const server = createServer(async (req, res) => {
    const file = path.join(here, 'pages', path.basename(new URL(req.url, 'http://x').pathname));
    try {
      const body = await readFile(file);
      const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      const type = { 'content-type': TYPES[path.extname(file)] ?? 'text/plain', 'accept-ranges': 'bytes' };
      if (range) {
        const from = Number(range[1]);
        const to = range[2] ? Number(range[2]) : body.length - 1;
        res.writeHead(206, { ...type, 'content-range': `bytes ${from}-${to}/${body.length}` });
        res.end(body.subarray(from, to + 1));
      } else { res.writeHead(200, type); res.end(body); }
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const site = `http://127.0.0.1:${server.address().port}`;

  const profile = await mkdtemp(path.join(tmpdir(), 'nova-chrome-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROME_PATH, headless: false, viewport: null,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, `--window-size=${size}`,
      '--window-position=0,0', `--remote-debugging-port=${port}`],
  });
  for (const [pattern, file] of Object.entries(routes)) {
    await context.route(pattern, async (route) => route.fulfill({ contentType: 'text/html', body: await readFile(path.join(here, 'pages', file)) }));
  }
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const id = worker.url().split('/')[2];
  const page = context.pages()[0];
  await page.goto(`${site}/library.html`);
  await page.bringToFront();

  const findPanel = async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.url === `chrome-extension://${id}/panel/panel.html`);
  await until(async () => {
    if (await findPanel()) return true;
    execFileSync('xdotool', ['mousemove', '300', '700', 'click', '1', 'key', 'alt+shift+v']);
    await sleep(1200);
    return findPanel();
  }, 'the side panel', 20000);
  const panel = await Panel.connect((await findPanel()).webSocketDebuggerUrl);
  await until(() => panel.eval('document.documentElement.dataset.ready === "true"'), 'the panel to load');

  const answered = async (act) => {
    await panel.eval('document.getElementById("answer").textContent = ""');
    await act();
    return until(() => panel.eval('document.getElementById("answer").textContent'), 'an answer');
  };
  return {
    context, page, panel, site, worker,
    /** Types a command into the panel and returns Nova's answer. */
    say: (words) => answered(() => panel.eval(`document.getElementById("command").value = ${JSON.stringify(words)}; document.getElementById("typed").requestSubmit()`)),
    answered,
    /** The page in the tab the person is looking at. */
    current: async () => {
      const url = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]);
      return url;
    },
    stop: async () => { await context.close(); server.close(); await rm(profile, { recursive: true, force: true }); },
  };
}
