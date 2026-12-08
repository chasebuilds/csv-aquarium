import { parseCSV, toCSV } from './csv.js';
import { buildTable, isNumeric, formatValue } from './infer.js';
import { buildTargets, findOutliers, applyFilter, defaultMapping, CHANNELS } from './mapping.js';
import { createFlock, step, caughtBy, densify } from './boids.js';
import { zscores } from './stats.js';
import { hex, RAMP, PALETTE } from './scale.js';
import { makeCoffee, makeKentucky } from './datasets.js';
import { encodeState, decodeState } from './share.js';
import { Scene } from './scene.js';
import { getSprite, getGlow, getBubble, setSpriteTheme, SHAPES } from './sprites.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lerp = (a, b, t) => a + (b - a) * t;
const MAX_FISH = 2000, PHONE_FISH = 150;

const TANKS = {
  frogs: {
    label: 'Frogs of the world', file: 'data/frogs.csv',
    mapping: { size: 'languages', color: 'iucnStatus', speed: 'genusSize', depth: 'nameLength', school: 'family' },
    credit: 'A trimmed sample of the frog checklist: names from GBIF (CC BY 4.0), IDs and IUCN Red List category as published via Wikidata (CC0). languages, genusSize, familySize and nameLength are counted from the full checklist.',
  },
  coffee: {
    label: 'Coffee shop sales', make: makeCoffee,
    mapping: { size: 'revenue', color: 'tempF', speed: 'customers', depth: 'avgTicket', school: 'weather' },
    credit: 'Synthetic data: 365 invented days for an imaginary shop. Three festival days are planted as outliers.',
  },
  kentucky: {
    label: 'Kentucky counties (sample)', make: makeKentucky,
    mapping: { size: 'population', color: 'region', speed: 'unemploymentPct', depth: 'medianIncome', school: 'region' },
    credit: 'SAMPLE DATA: real county names, invented numbers. Not official statistics.',
  },
};
const CH_LABEL = { size: 'Size', color: 'Colour', speed: 'Speed', depth: 'Depth', school: 'School by' };
const CH_HELP = { size: 'bigger fish = bigger value', color: 'colour of the fish', speed: 'faster fish = bigger value', depth: 'deeper fish = bigger value', school: 'fish of one kind swim together' };

const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const app = {
  tankId: null, custom: false, table: null, mapping: {}, filter: null, theme: 'light', paused: false,
  reduced: !!mq?.matches, n: 0, flock: null, selected: -1, hover: -1, caught: null, frame: 0, t: 0, odd: [], oddAt: -1, pulse: null,
  tgt: null, outlier: null, alive: null, zsize: null,
};
mq?.addEventListener?.('change', e => { app.reduced = e.matches; scene.motion = e.matches ? 0 : 1; });

const canvas = $('tank'), ctx = canvas.getContext('2d', { alpha: false });
const scene = new Scene();
scene.motion = app.reduced ? 0 : 1;
let W = 0, H = 0, DPR = 1, WATER_H = 0;

// per-fish animated state
let cur = null, jitter = null;
function allocFish(n) {
  app.n = n;
  cur = {
    size: new Float32Array(n), depth: new Float32Array(n), speed: new Float32Array(n), color: new Float32Array(n * 3),
    alpha: new Float32Array(n), glow: new Float32Array(n), dim: new Float32Array(n), phase: new Float32Array(n), shape: new Uint8Array(n),
    key: new Int32Array(n).fill(-1), spr: new Array(n), bin: new Uint8Array(n),
  };
  for (let i = 0; i < n; i++) cur.phase[i] = (i * 2.399) % 6.283;
  jitter = new Float32Array(n);
  for (let i = 0; i < n; i++) jitter[i] = (((i * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.12; // stops equal depths from lining up in lanes
}

/* ---------- sizing ---------- */
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  const nw = window.innerWidth, nh = window.innerHeight;
  const sx = W ? nw / W : 1, sy = H ? nh / H : 1;
  W = nw; H = nh;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  scene.resize(W, H, DPR);
  WATER_H = scene.floorY - 8;
  densityUpdate();
  if (app.flock) {
    const f = app.flock;
    for (let i = 0; i < f.n; i++) { f.x[i] *= sx; f.y[i] *= sy; }
    f.w = W; f.h = WATER_H;
  }
}

function densityUpdate() { dens = Math.max(0.55, Math.min(1.1, Math.sqrt((W * Math.max(WATER_H, 1)) / Math.max(app.n, 150) / 1800))) * 0.92 * (W < 760 ? 1.6 : 1); }

/* ---------- loading ---------- */
async function fetchTank(id) {
  const t = TANKS[id];
  if (t.make) return t.make().csv;
  const r = await fetch(t.file);
  if (!r.ok) throw new Error('fetch failed');
  return r.text();
}

async function loadTank(id, over = {}) {
  let csv;
  try { csv = await fetchTank(id); } catch { toast('Could not load that tank, showing the coffee shop instead.'); if (id !== 'coffee') return loadTank('coffee'); return; }
  app.tankId = id; app.custom = false;
  const mapping = { ...TANKS[id].mapping, ...over };
  setTable(csv, mapping);
  $('credit').textContent = TANKS[id].credit;
  document.querySelectorAll('#tanks button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  syncHash();
}

function setTable(csv, mapping, name) {
  const p = parseCSV(csv, undefined, MAX_FISH);
  if (!p.header.length || !p.rows.length) { toast('That file has no rows I can read.'); return false; }
  let rows = p.rows, note = p.truncated ? ' Showing the first 2,000 rows.' : '';
  // phones: preset tanks get a deterministic even sample so the fish can be big enough to tap
  if (!app.custom && innerWidth < 760 && rows.length > PHONE_FISH) { const k = rows.length / PHONE_FISH; rows = Array.from({ length: PHONE_FISH }, (_, i) => rows[Math.floor(i * k)]); }
  const table = buildTable(p.header, rows);
  app.table = table;
  const names = table.cols.map(c => c.name);
  const m = defaultMapping(table);
  for (const ch of CHANNELS) if (mapping?.[ch] !== undefined && (mapping[ch] === '' || names.includes(mapping[ch]))) m[ch] = mapping[ch];
  app.mapping = m; app.filter = null; app.selected = -1; app.odd = []; app.oddAt = -1; app.pulse = null;
  allocFish(table.n); densityUpdate();
  app.flock = createFlock(table.n, W, WATER_H, 11);
  app.caught = new Uint8Array(table.n);
  app.alive = new Uint8Array(table.n).fill(1);
  for (let i = 0; i < table.n; i++) cur.shape[i] = i % SHAPES;
  // start fish just under the surface so they pour in and spread out
  applyMapping(true);
  closeCard(); renderCaught(); buildPanel(); buildSrTable();
  $('rowCount').textContent = `${table.n} fish`;
  say(`${name || 'Tank'} loaded: ${table.n} fish.${note}`);
  if (note) toast(note.trim());
  return true;
}

/* ---------- mapping ---------- */
function applyMapping(first = false) {
  const t = app.table, n = t.n, f = app.flock;
  const g = buildTargets(t, app.mapping);
  app.tgt = g;
  const o = findOutliers(t, app.mapping.size);
  app.outlier = new Uint8Array(n);
  o.forEach(i => (app.outlier[i] = 1));
  app.odd = o;
  const col = t.cols.find(c => c.name === app.mapping.size);
  app.zsize = col && isNumeric(col) ? zscores(col.num) : null;
  for (let i = 0; i < n; i++) f.cat[i] = app.outlier[i] ? 5000 + i : g.school[i];
  if (first) {
    for (let i = 0; i < n; i++) {
      cur.size[i] = 0; cur.alpha[i] = 0; cur.depth[i] = g.depth[i]; cur.speed[i] = g.speed[i];
      for (let k = 0; k < 3; k++) cur.color[i * 3 + k] = g.color[i * 3 + k];
      f.x[i] = Math.random() * W; f.y[i] = WATER_H * (0.05 + 0.85 * g.depth[i]) + (Math.random() - 0.5) * 60;
    }
  }
  refreshFilter();
  buildLegends();
  syncHash();
}

function refreshFilter() {
  app.alive = applyFilter(app.table, app.filter);
  for (let i = 0; i < app.n; i++) if (!app.alive[i]) app.caught[i] = 0;
  const alive = app.alive.reduce((a, b) => a + b, 0);
  const el = document.querySelector('#filterBox .match');
  if (el) el.textContent = app.filter ? `${alive} of ${app.n} fish match` : `All ${app.n} fish shown`;
  if (app.selected >= 0 && !app.alive[app.selected]) closeCard();
  renderCaught();
}

/* ---------- per-frame ---------- */
function tick(dt) {
  const n = app.n;
  if (!n) return;
  const f = app.flock, g = app.tgt;
  const k = 1 - Math.exp(-dt * 3.2), ka = 1 - Math.exp(-dt * 4.5);
  const simDt = app.paused ? 0 : dt * (app.reduced ? 0.3 : 1);
  for (let i = 0; i < n; i++) {
    const live = app.alive[i];
    cur.size[i] += (g.size[i] - cur.size[i]) * k;
    cur.depth[i] += (g.depth[i] - cur.depth[i]) * k;
    cur.speed[i] += (g.speed[i] - cur.speed[i]) * k;
    const c = i * 3;
    cur.color[c] += (g.color[c] - cur.color[c]) * k; cur.color[c + 1] += (g.color[c + 1] - cur.color[c + 1]) * k; cur.color[c + 2] += (g.color[c + 2] - cur.color[c + 2]) * k;
    cur.alpha[i] += ((live ? 1 : 0.3) - cur.alpha[i]) * ka;
    cur.dim[i] += ((live ? 0 : 1) - cur.dim[i]) * ka;
    cur.glow[i] += ((app.outlier[i] && live ? 1 : 0) - cur.glow[i]) * ka;
    f.ty[i] = WATER_H * (0.07 + 0.84 * Math.min(1, Math.max(0, cur.depth[i] + jitter[i])));
    f.spd[i] = (0.4 + 1.0 * cur.speed[i]) * (live ? 1 : 0.55);
    cur.phase[i] += dt * (2.5 + f.spd[i] * 3.2) * (app.paused ? 0 : 1);
  }
  if (simDt > 0) {
    app.t += simDt;
    step(f, simDt, { frame: app.frame, t: app.t, maxSpeed: 82, stride: n > 800 ? 3 : 2, perception: n > 800 ? 56 : 72, maxNeighbors: n > 800 ? 12 : 18 });
  }
  app.frame++;
}

/* ---------- drawing ---------- */
const net = { path: [], down: false, start: null, dragging: false, fade: 0 };
const netRadius = () => (window.innerWidth < 760 ? 24 : 28);

// Fish shrink as the tank fills up: scale follows the water area available per fish.
let dens = 1;
function fishLen(i) {
  return lerp(16, 54, Math.sqrt(cur.size[i])) * dens * (0.8 + 0.28 * (1 - cur.depth[i])) * lerp(1, 0.68, cur.dim[i]);
}

function draw() {
  scene.drawBack(ctx);
  const n = app.n;
  if (n) {
    const f = app.flock, dark = app.theme === 'dark';
    const dpr = DPR;
    for (let i = 0; i < n; i++) cur.bin[i] = cur.dim[i] > 0.5 ? 0 : cur.depth[i] > 0.66 ? 1 : cur.depth[i] > 0.33 ? 2 : 3;
    // glow for outliers sits under the fish
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (app.odd.length) {
      const gl = getGlow(dark ? [120, 255, 235] : [255, 214, 90]);
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (const i of app.odd) {
        if (cur.glow[i] < 0.02) continue;
        const r = fishLen(i) * (1.55 + 0.3 * Math.sin(app.t * 3 + i)) + 10;
        ctx.globalAlpha = cur.glow[i] * (dark ? 0.8 : 0.7);
        ctx.drawImage(gl, f.x[i] - r, f.y[i] - r, r * 2, r * 2);
      }
    }
    ctx.restore();
    if (dark && n <= 700) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (let i = 0; i < n; i++) {
        if (cur.dim[i] > 0.5 || cur.alpha[i] < 0.05) continue;
        const r4 = (cur.color[i * 3] / 16 | 0) * 16 + 8, g4 = (cur.color[i * 3 + 1] / 16 | 0) * 16 + 8, b4 = (cur.color[i * 3 + 2] / 16 | 0) * 16 + 8;
        const rr = fishLen(i) * 1.0 + 4;
        ctx.globalAlpha = 0.085 * cur.alpha[i];
        ctx.drawImage(getGlow([r4, g4, b4]), f.x[i] - rr, f.y[i] - rr, rr * 2, rr * 2);
      }
      ctx.restore();
    }
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < n; i++) {
        if (cur.bin[i] !== pass) continue;
        const a = cur.alpha[i];
        if (a < 0.02) continue;
        const len = fishLen(i);
        if (len < 1.5) continue;
        const lod = len * dpr > 34 ? 1 : 0;
        const r = cur.color[i * 3] | 0, gg = cur.color[i * 3 + 1] | 0, b = cur.color[i * 3 + 2] | 0;
        let spr = cur.spr[i];
        const key = ((lod << 17) | (cur.shape[i] << 15) | ((r >> 3) << 10) | ((gg >> 3) << 5) | (b >> 3));
        if (key !== cur.key[i] || !spr) { spr = getSprite(cur.shape[i], r, gg, b, lod); cur.spr[i] = spr; cur.key[i] = key; }
        const vx = f.vx[i], vy = f.vy[i];
        const flip = vx < 0 ? -1 : 1;
        const tilt = Math.atan2(vy, Math.abs(vx) + 12) * 0.8 * flip + Math.sin(cur.phase[i]) * 0.07;
        const s = (len * 1.45) / spr.width;
        const cs = Math.cos(tilt), sn = Math.sin(tilt);
        const breath = 1 + 0.035 * Math.sin(cur.phase[i] * 2);
        const A = flip * cs * s * breath * dpr, B = flip * sn * s * breath * dpr, C = -sn * s * dpr, D = cs * s * dpr;
        const hw = spr.width / 2, hh = spr.height / 2;
        const e = f.x[i] * dpr - A * hw - C * hh, ff = f.y[i] * dpr - B * hw - D * hh;
        ctx.setTransform(A, B, C, D, e, ff);
        ctx.globalAlpha = a * (0.8 + 0.2 * (1 - cur.depth[i]));
        ctx.drawImage(spr, 0, 0);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    // rings: caught, selected, hover, odd pulse
    ctx.lineWidth = 2;
    for (let i = 0; i < n; i++) {
      if (!app.caught[i]) continue;
      const r = fishLen(i) * 0.95 + 5 + Math.sin(app.t * 4 + i) * 1.2;
      ctx.strokeStyle = dark ? 'rgba(130,255,230,.95)' : 'rgba(255,255,255,.98)';
      ctx.setLineDash([5, 4]); ctx.lineDashOffset = -app.t * 14;
      ctx.beginPath(); ctx.arc(f.x[i], f.y[i], r, 0, 6.283); ctx.stroke();
    }
    ctx.setLineDash([]);
    const ring = (i, col, w, extra = 0) => {
      if (i < 0) return;
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.arc(f.x[i], f.y[i], fishLen(i) * 0.95 + 8 + extra, 0, 6.283); ctx.stroke();
    };
    ring(app.hover, 'rgba(255,255,255,.9)', 2);
    ring(app.selected, dark ? '#2ee6c4' : '#ff5a3c', 3, Math.sin(app.t * 5) * 1.5);
    if (app.pulse && app.pulse.until > performance.now()) {
      const p = 1 - (app.pulse.until - performance.now()) / 2600, i = app.pulse.i;
      for (let k = 0; k < 3; k++) {
        const q = (p * 1.6 + k / 3) % 1;
        ctx.strokeStyle = `rgba(255,${dark ? 240 : 190},${dark ? 200 : 60},${(1 - q) * 0.95})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(f.x[i], f.y[i], 16 + q * 110, 0, 6.283); ctx.stroke();
      }
    }
  }
  scene.drawFront(ctx, getBubble());
  drawNet();
}

function drawNet() {
  const now = performance.now();
  if (!net.path.length) return;
  const age = net.down ? 0 : (now - net.fade) / 900;
  if (age >= 1) { net.path = []; return; }
  const a = 1 - age, R = netRadius(), dark = app.theme === 'dark';
  ctx.save();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); net.path.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.strokeStyle = dark ? `rgba(120,230,255,${0.1 * a})` : `rgba(255,255,255,${0.2 * a})`; ctx.lineWidth = R * 2; ctx.stroke();
  ctx.strokeStyle = `rgba(255,255,255,${0.7 * a})`; ctx.lineWidth = 2; ctx.setLineDash([2, 7]); ctx.stroke();
  ctx.lineWidth = R * 2; ctx.strokeStyle = `rgba(255,255,255,${0.35 * a})`; ctx.setLineDash([1, 14]); ctx.lineCap = 'butt'; ctx.stroke();
  ctx.restore();
}

/* ---------- loop ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!app.paused) scene.update(dt);
  tick(dt);
  draw();
  requestAnimationFrame(frame);
}

/* ---------- interaction ---------- */
function nearest(x, y, maxD) {
  const f = app.flock; let best = -1, bd = maxD * maxD;
  for (let i = 0; i < app.n; i++) {
    if (!app.alive[i]) continue;
    const dx = f.x[i] - x, dy = f.y[i] - y, d = dx * dx + dy * dy;
    const r = Math.max(maxD * 0.5, fishLen(i) * 0.7);
    if (d < bd + r * r * 0.4) { const dd = d - r * r * 0.4; if (dd < bd) { bd = Math.max(0, dd); best = i; } }
  }
  return best;
}
const pt = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

canvas.addEventListener('pointerdown', e => {
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(e.pointerId);
  net.down = true; net.dragging = false; net.start = pt(e); net.path = [net.start]; hideHint();
});
canvas.addEventListener('pointermove', e => {
  const p = pt(e);
  if (net.down) {
    if (!net.dragging && Math.hypot(p[0] - net.start[0], p[1] - net.start[1]) > 9) net.dragging = true;
    if (net.dragging) { const l = net.path[net.path.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 4) net.path.push(p); }
    return;
  }
  if (e.pointerType === 'mouse') {
    const h = nearest(p[0], p[1], 22);
    if (h !== app.hover) { app.hover = h; showTip(h, e.clientX, e.clientY); }
    else if (h >= 0) moveTip(e.clientX, e.clientY);
  }
});
canvas.addEventListener('pointerup', e => {
  if (!net.down) return;
  net.down = false; net.fade = performance.now();
  const p = pt(e);
  if (net.dragging) {
    net.path.push(p);
    const hit = caughtBy(app.flock, densify(net.path, 10), netRadius(), app.alive);
    app.caught.fill(0); hit.forEach(i => (app.caught[i] = 1));
    renderCaught();
    if (!hit.length) toast('The net came up empty. Swish through a school.');
    else { say(`${hit.length} fish caught.`); if (innerWidth < 760) setPanel(false); }
  } else {
    net.path = [];
    const i = nearest(p[0], p[1], e.pointerType === 'mouse' ? 24 : 34);
    if (i >= 0) selectFish(i); else closeCard();
  }
});
canvas.addEventListener('pointercancel', () => { net.down = false; net.path = []; });
canvas.addEventListener('pointerleave', () => { if (!net.down) { app.hover = -1; hideTip(); } });
canvas.addEventListener('keydown', e => {
  const n = app.n; if (!n) return;
  const live = []; for (let i = 0; i < n; i++) if (app.alive[i]) live.push(i);
  if (!live.length) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault();
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const at = live.indexOf(app.selected);
    selectFish(live[(at + dir + live.length) % live.length] ?? live[0]);
  } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (app.selected < 0) selectFish(live[0]); }
  else if (e.key === 'Escape') closeCard();
});

/* ---------- tooltip, card ---------- */
const labelOf = i => app.table.cols[app.table.label].raw[i] || `Row ${i + 1}`;
function showTip(i, x, y) {
  const tip = $('tip');
  if (i < 0) return hideTip();
  tip.textContent = labelOf(i); tip.hidden = false; moveTip(x, y);
}
const moveTip = (x, y) => { const t = $('tip'); t.style.left = Math.min(innerWidth - 80, Math.max(80, x)) + 'px'; t.style.top = y + 'px'; };
const hideTip = () => { $('tip').hidden = true; };

function chip(col, i) {
  const c = app.tgt.color; const k = i * 3;
  return `<span class="sw" style="background:${hex([c[k], c[k + 1], c[k + 2]])}"></span>`;
}

function selectFish(i) {
  app.selected = i;
  const t = app.table, card = $('card');
  const chans = {};
  for (const ch of CHANNELS) if (app.mapping[ch]) (chans[app.mapping[ch]] ||= []).push(CH_LABEL[ch].toLowerCase());
  const z = app.zsize?.[i];
  const rows = t.cols.map(c => `<dt>${esc(c.name)}</dt><dd>${esc(formatValue(c, i)) || '<span style="opacity:.5">blank</span>'}${chans[c.name] ? `<span class="tag">${esc(chans[c.name].join(' + '))}</span>` : ''}</dd>`).join('');
  card.innerHTML = `<button class="x" aria-label="Close row card"><svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    <h3>${chip(null, i)} ${esc(labelOf(i))}</h3><div class="sub">Row ${i + 1} of ${t.n}</div><dl>${rows}</dl>
    ${app.outlier[i] ? `<div class="odd">The odd fish: ${z > 0 ? '+' : ''}${z.toFixed(1)} standard deviations on ${esc(app.mapping.size)}.</div>` : ''}`;
  card.hidden = false;
  card.querySelector('.x').addEventListener('click', closeCard);
  if (innerWidth < 760) setPanel(false);
  say(`${labelOf(i)}. ` + t.cols.slice(0, 6).map(c => `${c.name} ${formatValue(c, i)}`).join(', '));
}
function closeCard() { app.selected = -1; $('card').hidden = true; }

/* ---------- caught table ---------- */
function shownCols() {
  const t = app.table, names = [t.cols[t.label].name];
  for (const ch of CHANNELS) { const nme = app.mapping[ch]; if (nme && !names.includes(nme)) names.push(nme); }
  return names.map(n => t.cols.find(c => c.name === n));
}
function renderCaught() {
  const box = $('caught');
  if (!app.table || !app.caught) return;
  const idx = []; for (let i = 0; i < app.n; i++) if (app.caught[i]) idx.push(i);
  if (!idx.length) { box.hidden = true; return; }
  const cols = shownCols(), shown = idx.slice(0, 60);
  box.hidden = false;
  box.innerHTML = `<header><b>${idx.length} fish caught</b><button class="pill" id="dlCaught">Download CSV</button><button class="pill" id="clrCaught">Clear</button></header>
    <div class="scroll"><table><thead><tr>${cols.map(c => `<th scope="col">${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${shown.map(i =>
      `<tr tabindex="0" data-i="${i}">${cols.map((c, k) => `<td>${k === 0 ? chip(c, i) : ''}${esc(formatValue(c, i))}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${idx.length > shown.length ? `<p class="fine" style="padding:4px 8px">and ${idx.length - shown.length} more (Download CSV has them all)</p>` : ''}</div>`;
  box.querySelector('#clrCaught').onclick = clearNet;
  box.querySelector('#dlCaught').onclick = () => {
    const t = app.table;
    const csv = toCSV(t.header, idx.map(i => t.cols.map(c => c.raw[i])));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'caught-fish.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  box.querySelectorAll('tbody tr').forEach(tr => {
    const go = () => selectFish(+tr.dataset.i);
    tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });
}
function clearNet() { app.caught?.fill(0); renderCaught(); say('Net cleared.'); }

/* ---------- panel ---------- */
const fmt = v => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(0) + 'k' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : (+v.toFixed(2)).toString());
const fmtDate = v => new Date(v).toISOString().slice(0, 10);

function buildPanel() {
  const t = app.table;
  const opts = sel => `<option value="">None</option>` + t.cols.map(c => `<option value="${esc(c.name)}"${c.name === sel ? ' selected' : ''}>${esc(c.name)}${c.type === 'text' ? ' (text)' : ''}</option>`).join('');
  $('mapRows').innerHTML = CHANNELS.map(ch => `<div class="map"><label for="m-${ch}">${CH_LABEL[ch]}</label>
    <select id="m-${ch}" data-ch="${ch}" aria-describedby="l-${ch}">${opts(app.mapping[ch])}</select><div class="legend" id="l-${ch}"></div></div>`).join('');
  $('mapRows').querySelectorAll('select').forEach(s => s.addEventListener('change', () => {
    app.mapping[s.dataset.ch] = s.value; applyMapping(); closeCard(); renderCaught();
    say(`${CH_LABEL[s.dataset.ch]} now follows ${s.value || 'nothing'}.`);
  }));
  buildFilterUI();
  buildLegends();
  $('btnShare').disabled = app.custom;
  $('btnShare').title = app.custom ? 'Your own data stays in your browser, so only the preset tanks can be shared.' : 'Copies a link to this tank and these mappings.';
}

function buildLegends() {
  const L = app.tgt?.legends; if (!L) return;
  const fm = (lg, v) => (lg.date ? fmtDate(v) : fmt(v));
  for (const ch of CHANNELS) {
    const el = $('l-' + ch); if (!el) continue;
    const lg = L[ch];
    if (lg.kind === 'none') el.textContent = ch === 'school' ? 'one big school' : 'all the same';
    else if (lg.kind === 'num') {
      el.innerHTML = ch === 'color'
        ? `<div class="ramp" style="background:linear-gradient(90deg,${RAMP.map(hex).join(',')})"></div><div class="span"><span>${fm(lg, lg.lo)}</span><span>${fm(lg, lg.hi)}</span></div>`
        : `<div class="span"><span>${esc(ch === 'size' ? 'smaller ' : ch === 'speed' ? 'slower ' : ch === 'depth' ? 'shallower ' : '')}${fm(lg, lg.lo)}</span><span>${fm(lg, lg.hi)}${ch === 'size' ? ' bigger' : ch === 'speed' ? ' faster' : ch === 'depth' ? ' deeper' : ''}</span></div>${lg.mode === 'log' ? '<span>log scale</span>' : lg.mode === 'rank' ? `<span>${ch === 'depth' ? 'spread evenly by rank' : 'rank scale (most values are alike)'}</span>` : ''}`;
    } else {
      const pal = app.tgt.legends.color;
      el.innerHTML = ch === 'color'
        ? lg.levels.map((l, i) => `<span><i style="background:${hex(i === lg.other ? [143, 163, 181] : paletteAt(i))}"></i>${esc(l)}</span>`).join('')
        : `<span>${esc(CH_HELP[ch])}</span>`;
    }
  }
}
const paletteAt = i => PALETTE[i % PALETTE.length];

function buildFilterUI() {
  const t = app.table, box = $('filterBox');
  const cur0 = app.filter?.col || '';
  box.innerHTML = `<div class="flt"><select id="fcol" aria-label="Filter column"><option value="">No filter</option>${t.cols.map(c => `<option value="${esc(c.name)}"${c.name === cur0 ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select><div id="fctl"></div><div class="match" aria-live="polite"></div></div>`;
  const ctl = $('fctl');
  const setF = f => { app.filter = f; refreshFilter(); };
  const draw = () => {
    const col = t.cols.find(c => c.name === $('fcol').value);
    ctl.innerHTML = '';
    if (!col) { setF(null); return; }
    if (col.type === 'cat') {
      const uniq = [...new Set(col.raw)].sort();
      ctl.innerHTML = `<select aria-label="Show only"><option value="">All values</option>${uniq.map((v, k) => `<option value="${k}">${esc(v === '' ? '(blank)' : v)}</option>`).join('')}</select>`;
      ctl.firstChild.addEventListener('change', e => { const v = e.target.value === '' ? null : uniq[+e.target.value]; setF(v === null ? null : { col: col.name, kind: 'cat', value: v, blank: v === '' }); });
    } else if (isNumeric(col)) {
      const v = Array.from(col.num).filter(Number.isFinite), lo = Math.min(...v), hi = Math.max(...v);
      const isDate = col.type === 'date', a = isDate ? fmtDate(lo) : lo, b = isDate ? fmtDate(hi) : hi;
      ctl.innerHTML = `<div class="row"><input type="${isDate ? 'date' : 'number'}" step="any" value="${a}" aria-label="Minimum"><span>to</span><input type="${isDate ? 'date' : 'number'}" step="any" value="${b}" aria-label="Maximum"></div>`;
      const [i1, i2] = ctl.querySelectorAll('input');
      const go = () => {
        const p = x => (isDate ? Date.parse(x.value + 'T00:00:00Z') : parseFloat(x.value));
        const mn = p(i1), mx = p(i2);
        setF({ col: col.name, kind: 'range', min: Number.isFinite(mn) ? mn : -Infinity, max: Number.isFinite(mx) ? mx : Infinity });
      };
      i1.addEventListener('input', go); i2.addEventListener('input', go);
    } else {
      ctl.innerHTML = `<input type="text" placeholder="contains..." aria-label="Text contains">`;
      ctl.firstChild.addEventListener('input', e => setF(e.target.value ? { col: col.name, kind: 'text', text: e.target.value } : null));
    }
    refreshFilter();
  };
  $('fcol').addEventListener('change', () => { app.filter = null; draw(); });
  if (cur0) draw(); else refreshFilter();
}

function setPanel(open) {
  $('panel').classList.toggle('closed', !open);
  document.querySelectorAll('#panel > section, #panel > .fine').forEach(el => (el.inert = !open && innerWidth < 760));
  $('btnPanel').setAttribute('aria-expanded', String(open));
  if (open && innerWidth < 760) { closeCard(); $('caught').hidden = true; }
  else if (!open) renderCaught();
}

/* ---------- misc UI ---------- */
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3600); }
const say = msg => { $('live').textContent = ''; setTimeout(() => ($('live').textContent = msg), 30); };
let hinted = false;
function hideHint() { if (!hinted) { hinted = true; $('hint').classList.add('gone'); } }

function setTheme(th, persist = true) {
  app.theme = th;
  document.documentElement.dataset.theme = th;
  $('btnTheme').setAttribute('aria-label', th === 'dark' ? 'Switch to sunlit shallows' : 'Switch to deep-sea night');
  $('themeIcon').setAttribute('d', th === 'dark' ? 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1' : 'M21 13.5A9 9 0 1 1 10.5 3a7 7 0 0 0 10.5 10.5z');
  document.querySelector('meta[name=theme-color]').content = th === 'dark' ? '#020c20' : '#1583b4';
  setSpriteTheme(th === 'dark');
  if (app.n) { cur.key.fill(-1); }
  scene.setTheme(th === 'dark');
  if (persist) { try { localStorage.setItem('csvaq-theme', th); } catch {} syncHash(); }
}

function syncHash() {
  if (app.custom || !app.tankId) { history.replaceState(null, '', location.pathname + location.search); return; }
  history.replaceState(null, '', '#' + encodeState({ tank: app.tankId, mapping: app.mapping, theme: app.theme }));
}

function findOdd() {
  if (!app.odd.length) {
    toast(`No odd fish: nothing is more than 3 standard deviations out on ${app.mapping.size || 'size'}. Try another size column.`);
    say('No outliers on the size column.');
    return;
  }
  app.oddAt = (app.oddAt + 1) % app.odd.length;
  const i = app.odd[app.oddAt];
  if (!app.alive[i]) { app.filter = null; $('fcol').value = ''; buildFilterUI(); }
  selectFish(i);
  app.pulse = { i, until: performance.now() + 2600 };
  toast(`Odd fish ${app.oddAt + 1} of ${app.odd.length}: ${labelOf(i)}`);
}

async function share() {
  const url = location.origin + location.pathname + '#' + encodeState({ tank: app.tankId, mapping: app.mapping, theme: app.theme });
  try { await navigator.clipboard.writeText(url); toast('Link copied. It holds the tank and mappings, never your rows.'); }
  catch { window.prompt('Copy this link', url); }
}

function handleFile(file) {
  if (!file) return;
  if (file.size > 25e6) { toast('That file is over 25 MB. Try a smaller one.'); return; }
  const rd = new FileReader();
  rd.onload = () => {
    const prev = { custom: app.custom, tankId: app.tankId };
    app.custom = true; app.tankId = null;
    if (setTable(String(rd.result), null, file.name)) {
      document.querySelectorAll('#tanks button').forEach(b => b.setAttribute('aria-pressed', 'false'));
      $('credit').textContent = `${file.name}: stays in your browser, nothing is uploaded. Columns were guessed from the values.`;
      $('btnShare').disabled = true; syncHash();
    } else { app.custom = prev.custom; app.tankId = prev.tankId; syncHash(); }
  };
  rd.readAsText(file);
}

function buildSrTable() {
  const t = app.table, box = $('srTable');
  const go = () => {
    const rows = [];
    for (let i = 0; i < t.n; i++) rows.push(`<tr>${t.cols.map(c => `<td>${esc(formatValue(c, i))}</td>`).join('')}</tr>`);
    box.innerHTML = `<table><caption>All ${t.n} rows in the tank, one fish per row</caption><thead><tr>${t.cols.map(c => `<th scope="col">${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  };
  (window.requestIdleCallback || (f => setTimeout(f, 200)))(go);
}

/* ---------- boot ---------- */
function init() {
  const nav = $('tanks');
  nav.innerHTML = Object.entries(TANKS).map(([id, t]) => `<button data-id="${id}" aria-pressed="false">${esc(t.label)}</button>`).join('');
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { loadTank(b.dataset.id); if (innerWidth < 760) setPanel(false); } });
  $('btnTheme').addEventListener('click', () => setTheme(app.theme === 'dark' ? 'light' : 'dark'));
  $('handle').addEventListener('click', () => setPanel(true));
  $('btnPanel').addEventListener('click', () => setPanel($('panel').classList.contains('closed')));
  $('btnOdd').addEventListener('click', findOdd);
  $('btnClear').addEventListener('click', clearNet);
  $('btnShare').addEventListener('click', share);
  $('btnPause').addEventListener('click', e => { app.paused = !app.paused; e.currentTarget.setAttribute('aria-pressed', String(app.paused)); e.currentTarget.textContent = app.paused ? 'Resume' : 'Pause'; });
  $('file').addEventListener('change', e => { handleFile(e.target.files[0]); e.target.value = ''; });
  let dragN = 0;
  addEventListener('dragenter', e => { e.preventDefault(); dragN++; $('drop').hidden = false; });
  addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('drop').hidden = true; } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); dragN = 0; $('drop').hidden = true; handleFile(e.dataTransfer?.files?.[0]); });
  addEventListener('resize', resize);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('card').hidden) closeCard(); });

  const st = decodeState(location.hash);
  let saved = null; try { saved = localStorage.getItem('csvaq-theme'); } catch {}
  const pref = st.theme || saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  resize();
  setTheme(pref, false);
  if (innerWidth < 760) setPanel(false);
  loadTank(st.tank || 'frogs', st.mapping);
  requestAnimationFrame(t => { last = t; frame(t); });
}

// handles for tests and screenshots
window.__aquarium = { bench(frames = 120) { const t0 = performance.now(); for (let k = 0; k < frames; k++) { tick(1 / 60); draw(); } ctx.getImageData(0, 0, 1, 1); return (performance.now() - t0) / frames; }, app, loadCSV: (csv, name) => { app.custom = true; app.tankId = null; return setTable(csv, null, name); }, setTheme, selectFish, findOdd, setPanel, TANKS, get fps() { return fps; } };
let fps = 0, fc = 0, ft = performance.now();
(function meter() { fc++; const n = performance.now(); if (n - ft > 1000) { fps = Math.round(fc * 1000 / (n - ft)); fc = 0; ft = n; } requestAnimationFrame(meter); })();

init();
