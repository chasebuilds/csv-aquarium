// Boids with a category twist: separation applies to everyone, cohesion and alignment only to fish of
// the same category, so each category forms its own school. Flat typed arrays and a spatial hash keep
// 2,000 fish cheap. No randomness inside step(): the same inputs always give the same tank.

export function createFlock(n, w, h, seed = 1) {
  const f = {
    n, w, h,
    x: new Float32Array(n), y: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n),
    ax: new Float32Array(n), ay: new Float32Array(n),
    cat: new Int32Array(n), ty: new Float32Array(n).fill(h / 2), spd: new Float32Array(n).fill(1),
    cellStart: new Int32Array(1), cellItems: new Int32Array(n), cellOf: new Int32Array(n), cols: 1, rows: 1,
  };
  let a = seed >>> 0;
  const rnd = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < n; i++) {
    f.x[i] = rnd() * w; f.y[i] = rnd() * h;
    const ang = rnd() * 6.2832, s = 20 + rnd() * 40;
    f.vx[i] = Math.cos(ang) * s; f.vy[i] = Math.sin(ang) * s;
  }
  return f;
}

export const DEFAULTS = {
  perception: 70, sepDist: 22, wCoh: 0.9, wAli: 1.6, wSep: 70, wWay: 0.35, wBand: 1.7, wWall: 160, margin: 50,
  maxSpeed: 90, damping: 0.4, stride: 2, frame: 0, t: 0, maxNeighbors: 18,
};

function hash01(n) {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// A slowly wandering point each school drifts toward, so schools are visible and move through the tank.
export function waypoint(cat, t, w, h) {
  const a = hash01(cat * 7 + 1), b = hash01(cat * 7 + 2), c = hash01(cat * 7 + 3), d = hash01(cat * 7 + 4);
  return {
    x: w * (0.5 + 0.34 * Math.sin(t * (0.045 + a * 0.05) + b * 6.28)),
    y: h * (0.5 + 0.24 * Math.sin(t * (0.04 + c * 0.05) + d * 6.28)),
  };
}

function buildGrid(f, cell) {
  const cols = Math.max(1, Math.ceil(f.w / cell)), rows = Math.max(1, Math.ceil(f.h / cell));
  if (f.cellStart.length !== cols * rows + 1) f.cellStart = new Int32Array(cols * rows + 1);
  f.cols = cols; f.rows = rows;
  const cs = f.cellStart; cs.fill(0);
  for (let i = 0; i < f.n; i++) {
    const cx = Math.min(cols - 1, Math.max(0, (f.x[i] / cell) | 0)), cy = Math.min(rows - 1, Math.max(0, (f.y[i] / cell) | 0));
    const k = cy * cols + cx; f.cellOf[i] = k; cs[k + 1]++;
  }
  for (let k = 0; k < cols * rows; k++) cs[k + 1] += cs[k];
  const fill = new Int32Array(cols * rows);
  for (let i = 0; i < f.n; i++) { const k = f.cellOf[i]; f.cellItems[cs[k] + fill[k]++] = i; }
}

export function step(f, dt, opt = {}) {
  const p = { ...DEFAULTS, ...opt };
  const { n, w, h } = f;
  if (n === 0) return;
  dt = Math.min(dt, 0.05);
  buildGrid(f, p.perception);
  const per2 = p.perception * p.perception, sep2 = p.sepDist * p.sepDist;
  const phase = p.frame % p.stride;
  for (let i = phase; i < n; i += p.stride) {
    const xi = f.x[i], yi = f.y[i], ci = f.cat[i];
    const cx = f.cellOf[i] % f.cols, cy = (f.cellOf[i] / f.cols) | 0;
    let sx = 0, sy = 0, px = 0, py = 0, vx = 0, vy = 0, same = 0, seen = 0;
    for (let gy = Math.max(0, cy - 1); gy <= Math.min(f.rows - 1, cy + 1) && seen < p.maxNeighbors; gy++) {
      for (let gx = Math.max(0, cx - 1); gx <= Math.min(f.cols - 1, cx + 1); gx++) {
        const k = gy * f.cols + gx;
        for (let q = f.cellStart[k]; q < f.cellStart[k + 1]; q++) {
          const j = f.cellItems[q];
          if (j === i) continue;
          const dx = xi - f.x[j], dy = yi - f.y[j], d2 = dx * dx + dy * dy;
          if (d2 > per2) continue;
          if (++seen > p.maxNeighbors) break;
          if (d2 < sep2) { const inv = 1 / (d2 + 4); sx += dx * inv; sy += dy * inv; }
          if (f.cat[j] === ci) { px += f.x[j]; py += f.y[j]; vx += f.vx[j]; vy += f.vy[j]; same++; }
        }
      }
    }
    let ax = sx * p.wSep, ay = sy * p.wSep;
    if (same) {
      ax += (px / same - xi) * p.wCoh + (vx / same - f.vx[i]) * p.wAli * 0.5;
      ay += (py / same - yi) * p.wCoh + (vy / same - f.vy[i]) * p.wAli * 0.5;
    }
    f.ax[i] = ax; f.ay[i] = ay;
  }
  for (let i = 0; i < n; i++) {
    const wp = waypoint(f.cat[i], p.t, w, h);
    let ax = f.ax[i] + (wp.x - f.x[i]) * p.wWay * 0.4;
    let ay = f.ay[i] + (f.ty[i] - f.y[i]) * p.wBand + (wp.y - f.y[i]) * p.wWay * 0.08;
    const m = p.margin;
    if (f.x[i] < m) ax += (m - f.x[i]) / m * p.wWall; else if (f.x[i] > w - m) ax -= (f.x[i] - (w - m)) / m * p.wWall;
    if (f.y[i] < m) ay += (m - f.y[i]) / m * p.wWall; else if (f.y[i] > h - m) ay -= (f.y[i] - (h - m)) / m * p.wWall;
    let vx = f.vx[i] + ax * dt, vy = f.vy[i] + ay * dt;
    const max = p.maxSpeed * f.spd[i], min = max * 0.35;
    let s = Math.hypot(vx, vy);
    if (s > max) { vx *= max / s; vy *= max / s; s = max; }
    else if (s < min) { if (s < 1e-3) { vx = min; vy = 0; } else { vx *= min / s; vy *= min / s; } }
    // gentle drag toward cruising speed keeps motion lively but calm
    const cruise = max * 0.7, k = 1 - Math.min(1, p.damping * dt);
    const ns = s * k + cruise * (1 - k), r = s > 1e-3 ? ns / s : 1;
    f.vx[i] = vx * r; f.vy[i] = vy * r;
    f.x[i] += f.vx[i] * dt; f.y[i] += f.vy[i] * dt;
    if (f.x[i] < 0) { f.x[i] = 0; f.vx[i] = Math.abs(f.vx[i]); } else if (f.x[i] > w) { f.x[i] = w; f.vx[i] = -Math.abs(f.vx[i]); }
    if (f.y[i] < 0) { f.y[i] = 0; f.vy[i] = Math.abs(f.vy[i]); } else if (f.y[i] > h) { f.y[i] = h; f.vy[i] = -Math.abs(f.vy[i]); }
  }
}

// Catching: indices whose position is within `radius` of any point on the dragged path.
export function caughtBy(f, path, radius, alive) {
  const r2 = radius * radius, out = [];
  if (!path.length) return out;
  for (let i = 0; i < f.n; i++) {
    if (alive && !alive[i]) continue;
    for (let k = 0; k < path.length; k++) {
      const dx = f.x[i] - path[k][0], dy = f.y[i] - path[k][1];
      if (dx * dx + dy * dy <= r2) { out.push(i); break; }
    }
  }
  return out;
}

// Densify a path so a fast drag does not skip fish.
export function densify(path, maxGap = 10) {
  const out = [];
  for (let i = 0; i < path.length; i++) {
    out.push(path[i]);
    if (i + 1 < path.length) {
      const [x0, y0] = path[i], [x1, y1] = path[i + 1];
      const d = Math.hypot(x1 - x0, y1 - y0), k = Math.floor(d / maxGap);
      for (let j = 1; j <= k; j++) out.push([x0 + (x1 - x0) * j / (k + 1), y0 + (y1 - y0) * j / (k + 1)]);
    }
  }
  return out;
}
