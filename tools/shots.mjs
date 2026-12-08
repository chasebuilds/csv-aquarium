// Real screenshots through headless Edge/Chrome's DevTools protocol (no dependencies; Node 22+ has WebSocket).
// Usage: node tools/shots.mjs [baseUrl]   -> shots/*.png (git-ignored)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:8841/';
const exe = process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const prof = join(tmpdir(), 'csvaq-prof-' + Date.now());
mkdirSync('shots', { recursive: true });
const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${prof}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let list;
for (let i = 0; i < 40; i++) { try { list = await (await fetch('http://127.0.0.1:9333/json/list')).json(); if (list.length) break; } catch {} await sleep(250); }
const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d.result ?? d.error); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = expr => send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });

const shots = [
  ['frogs-light-1280', 'frogs', 'light', 1280, 800, ''],
  ['frogs-dark-1280', 'frogs', 'dark', 1280, 800, ''],
  ['coffee-dark-1280-net', 'coffee', 'dark', 1280, 800, 'drag'],
  ['kentucky-light-1280-card', 'kentucky', 'light', 1280, 800, 'odd'],
  ['frogs-light-375', 'frogs', 'light', 375, 812, ''],
  ['coffee-dark-375', 'coffee', 'dark', 375, 812, ''],
  ['kentucky-dark-375-controls', 'kentucky', 'dark', 375, 812, 'controls'],
  ['frogs-light-375-card', 'frogs', 'light', 375, 812, 'odd'],
];
for (const [name, tank, theme, w, h, act] of shots) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
  await send('Page.navigate', { url: `${base}?x=${name}#tank=${tank}&theme=${theme}` });
  await sleep(8000);
  if (act === 'odd') { await ev('window.__aquarium.findOdd()'); await sleep(2500); }
  if (act === 'controls') { await ev('window.__aquarium.setPanel(true)'); await sleep(2500); }
  if (act === 'drag') {
    for (const [t, x, y] of [['mousePressed', 120, 330], ['mouseMoved', 300, 360], ['mouseMoved', 520, 330], ['mouseMoved', 700, 380], ['mouseReleased', 760, 400]])
      await send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', clickCount: 1, buttons: t === 'mouseReleased' ? 0 : 1 });
    await sleep(2500);
  }
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`shots/${name}.png`, Buffer.from(r.data, 'base64'));
  const info = await ev('JSON.stringify({n: window.__aquarium.app.n, w: innerWidth})');
  console.log(name, info.result?.value);
}
ws.close(); proc.kill();
try { rmSync(prof, { recursive: true, force: true }); } catch {}
