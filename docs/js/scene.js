// The tank itself: painted backdrop, sand and coral, caustic light, light shafts, swaying plants, bubbles.
const TAU = Math.PI * 2;

function rnd(seed) {
  let a = seed >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

let causticTex = null;
function caustics() {
  if (causticTex) return causticTex;
  const S = 160, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const x = cv.getContext('2d'), img = x.createImageData(S, S);
  const t0 = 23.0;
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const ux = (px / S) * TAU, uy = (py / S) * TAU;
    let ix = ux, iy = uy, c = 1;
    for (let n = 0; n < 4; n++) {
      const t = t0 * (1 - 3.5 / (n + 1));
      ix = ux + (Math.cos(t - ix) + Math.sin(t + iy));
      iy = uy + (Math.sin(t - iy) + Math.cos(t + ix));
      c += 1 / Math.hypot(ux / (Math.sin(ix + t) / 0.005), uy / (Math.cos(iy + t) / 0.005));
    }
    c /= 4; c = 1.17 - Math.pow(c, 1.4);
    const v = Math.max(0, Math.min(1, Math.pow(Math.abs(c), 8)));
    const o = (py * S + px) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
    img.data[o + 3] = v * 255;
  }
  x.putImageData(img, 0, 0);
  causticTex = cv;
  return cv;
}

export class Scene {
  constructor() {
    this.w = 0; this.h = 0; this.dpr = 1; this.dark = false; this.motion = 1;
    this.back = document.createElement('canvas');
    this.plants = []; this.bubbles = []; this.specks = [];
    this.t = 0;
  }

  setTheme(dark) { this.dark = dark; this.paint(); }

  resize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.back.width = Math.round(w * dpr); this.back.height = Math.round(h * dpr);
    this.floorY = h * 0.87;
    const r = rnd(42);
    const nPlant = Math.max(7, Math.round(w / 85));
    this.plants = Array.from({ length: nPlant }, (_, i) => ({
      x: (i + 0.15 + r() * 0.7) / nPlant * w, hgt: h * (0.16 + r() * 0.3), wd: 7 + r() * 9, ph: r() * TAU, sp: 0.5 + r() * 0.5,
      hue: r(), front: i % 4 === 1,
    }));
    this.front = Array.from({ length: Math.max(3, Math.round(w / 260)) }, (_, i) => ({
      x: r() * w, hgt: h * (0.18 + r() * 0.2), wd: 16 + r() * 12, ph: r() * TAU, sp: 0.4 + r() * 0.3, hue: r(), front: true,
    }));
    this.bubbles = Array.from({ length: Math.round(Math.min(46, w / 24)) }, () => this.spawn(true, r));
    this.specks = Array.from({ length: Math.round(Math.min(90, w / 12)) }, () => ({ x: r() * w, y: r() * h, z: 0.3 + r() * 0.7, ph: r() * TAU }));
    this.paint();
  }

  spawn(anywhere, r = Math.random) {
    return { x: r() * this.w, y: anywhere ? r() * this.h : this.floorY + 6, r: 1.6 + r() * 4.4, vy: 22 + r() * 40, wob: 4 + r() * 10, ph: r() * TAU };
  }

  paint() {
    const { w, h, dpr, dark } = this;
    if (!w) return;
    const x = this.back.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    const g = x.createLinearGradient(0, 0, 0, h);
    if (dark) { g.addColorStop(0, '#06214a'); g.addColorStop(0.42, '#04193a'); g.addColorStop(0.8, '#020c20'); g.addColorStop(1, '#01050f'); }
    else { g.addColorStop(0, '#a9f3f2'); g.addColorStop(0.3, '#46c5dc'); g.addColorStop(0.68, '#1583b4'); g.addColorStop(1, '#0a4f80'); }
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    // sun / moon glow from above
    const sg = x.createRadialGradient(w * 0.68, -h * 0.08, 0, w * 0.68, -h * 0.08, h * 0.95);
    sg.addColorStop(0, dark ? 'rgba(90,170,255,0.30)' : 'rgba(255,255,235,0.85)');
    sg.addColorStop(0.5, dark ? 'rgba(40,110,200,0.10)' : 'rgba(210,255,250,0.28)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = sg; x.fillRect(0, 0, w, h);
    // far haze: pale silhouettes of distant rocks give depth
    const r = rnd(9);
    for (let i = 0; i < 6; i++) {
      const bx = r() * w, bw = w * (0.12 + r() * 0.16), bh = h * (0.12 + r() * 0.14);
      const hg = x.createLinearGradient(0, this.floorY - bh, 0, this.floorY);
      hg.addColorStop(0, dark ? 'rgba(20,70,130,0.0)' : 'rgba(120,220,235,0.0)');
      hg.addColorStop(1, dark ? 'rgba(20,70,130,0.35)' : 'rgba(30,130,170,0.35)');
      x.fillStyle = hg;
      x.beginPath(); x.moveTo(bx - bw, this.floorY); x.quadraticCurveTo(bx - bw * 0.2, this.floorY - bh * 1.4, bx, this.floorY - bh);
      x.quadraticCurveTo(bx + bw * 0.3, this.floorY - bh * 1.2, bx + bw, this.floorY); x.fill();
    }
    // sand dunes
    const fy = this.floorY;
    const sand = x.createLinearGradient(0, fy - 20, 0, h);
    if (dark) { sand.addColorStop(0, '#12354a'); sand.addColorStop(1, '#030f1a'); } else { sand.addColorStop(0, '#f3dba8'); sand.addColorStop(0.55, '#d1b077'); sand.addColorStop(1, '#8a7a5c'); }
    x.fillStyle = sand;
    x.beginPath(); x.moveTo(0, h);
    for (let px = 0; px <= w; px += 12) x.lineTo(px, fy + Math.sin(px / w * 7 + 1) * 9 + Math.sin(px / w * 17) * 3);
    x.lineTo(w, h); x.closePath(); x.fill();
    // ripples in the sand
    x.strokeStyle = dark ? 'rgba(120,200,255,0.06)' : 'rgba(255,255,255,0.22)'; x.lineWidth = 1.4;
    for (let k = 0; k < 4; k++) {
      x.beginPath();
      for (let px = 0; px <= w; px += 10) { const yy = fy + 18 + k * 14 + Math.sin(px / 38 + k * 2) * 2.2; px ? x.lineTo(px, yy) : x.moveTo(px, yy); }
      x.stroke();
    }
    // rocks
    const rock = (cx, cy, rw, rh, base) => {
      const rg = x.createLinearGradient(0, cy - rh, 0, cy + rh * 0.4);
      rg.addColorStop(0, base[0]); rg.addColorStop(1, base[1]);
      x.fillStyle = rg; x.beginPath(); x.ellipse(cx, cy, rw, rh, 0, Math.PI, 0); x.closePath(); x.fill();
    };
    const rb = dark ? ['#0f3550', '#06121f'] : ['#7a8c93', '#3f5560'];
    const rr = rnd(77);
    for (let i = 0; i < Math.max(3, w / 300); i++) rock(rr() * w, fy + 8 + rr() * 10, 30 + rr() * 50, 18 + rr() * 30, rb);
    // coral fans and tubes
    const cols = dark ? [['#ff4fa3', '#7a1d63'], ['#35e0d0', '#0c6a73'], ['#ffb347', '#8a3b12']] : [['#ff6f91', '#c2446a'], ['#ffb347', '#e0762b'], ['#ff8f6b', '#d9553a']];
    const cr = rnd(5);
    for (let i = 0; i < Math.max(4, Math.round(w / 230)); i++) {
      const cx = cr() * w, cb = fy + 10 + cr() * 14, c = cols[i % 3], sz = 34 + cr() * 38;
      x.lineCap = 'round';
      const branch = (bx, by, ang, len, dep) => {
        if (dep > 4) return;
        const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
        x.strokeStyle = dep < 2 ? c[1] : c[0]; x.lineWidth = Math.max(1.6, 8 - dep * 1.8);
        x.beginPath(); x.moveTo(bx, by); x.lineTo(ex, ey); x.stroke();
        branch(ex, ey, ang - 0.5 - cr() * 0.25, len * 0.72, dep + 1);
        branch(ex, ey, ang + 0.5 + cr() * 0.25, len * 0.72, dep + 1);
      };
      branch(cx, cb, -Math.PI / 2, sz * 0.55, 0);
    }
    // vignette
    const vg = x.createRadialGradient(w / 2, h * 0.45, h * 0.35, w / 2, h * 0.5, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, dark ? 'rgba(0,4,12,0.62)' : 'rgba(4,40,70,0.34)');
    x.fillStyle = vg; x.fillRect(0, 0, w, h);
  }

  update(dt) {
    const m = this.motion;
    this.t += dt * m;
    if (!m) return;
    const { w, h } = this;
    for (const b of this.bubbles) {
      b.y -= b.vy * dt * m; b.ph += dt * 2 * m;
      if (b.y < -10) Object.assign(b, this.spawn(false));
    }
    for (const s of this.specks) { s.y -= 5 * s.z * dt * m; s.x += Math.sin(this.t * 0.4 + s.ph) * 4 * dt * m; if (s.y < -4) { s.y = h + 4; s.x = Math.random() * w; } }
  }

  drawBack(ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.back, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.light(ctx);
    this.drawPlants(ctx, this.plants.filter(p => !p.front), 0.8);
  }

  light(ctx) {
    const { w, h, t, dark } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // light shafts
    for (let i = 0; i < 7; i++) {
      const cx = w * ((i + 0.5) / 7) + Math.sin(t * 0.18 + i * 1.7) * 40 - h * 0.1;
      const sw = w * (0.04 + 0.025 * Math.sin(i * 2.3 + 1)), sl = h * 0.95;
      const a = (dark ? 0.07 : 0.17) * (0.65 + 0.35 * Math.sin(t * 0.5 + i * 2.1));
      const g = ctx.createLinearGradient(0, 0, 0, sl);
      g.addColorStop(0, `rgba(${dark ? '120,190,255' : '255,255,240'},${a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(cx - sw * 0.4, 0); ctx.lineTo(cx + sw, 0); ctx.lineTo(cx + sw * 3.4 + h * 0.22, sl); ctx.lineTo(cx - sw * 1.4 + h * 0.22, sl); ctx.closePath(); ctx.fill();
    }
    // two scrolling caustic layers
    const tex = caustics();
    const pat = ctx.createPattern(tex, 'repeat');
    const sc = Math.max(1.4, w / 520);
    const layer = (dx, dy, alpha, scale) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(dx, dy); ctx.scale(scale, scale);
      ctx.fillStyle = pat;
      ctx.fillRect(-dx / scale, -dy / scale, w / scale + 4, h / scale + 4);
      ctx.restore();
    };
    const a = dark ? 0.09 : 0.2;
    layer(t * 9 % (160 * sc), t * 5 % (160 * sc), a, sc);
    layer(-t * 6 % (160 * sc * 0.7), t * 8 % (160 * sc * 0.7), a * 0.8, sc * 0.7);
    ctx.restore();
    // marine snow
    ctx.fillStyle = dark ? 'rgba(160,220,255,0.55)' : 'rgba(255,255,255,0.5)';
    for (const s of this.specks) { ctx.globalAlpha = 0.25 + 0.5 * s.z * (0.6 + 0.4 * Math.sin(t + s.ph)); ctx.fillRect(s.x, s.y, 1 + s.z * 1.6, 1 + s.z * 1.6); }
    ctx.globalAlpha = 1;
  }

  drawPlants(ctx, list, alpha) {
    const { t, floorY, dark } = this;
    const sway = this.motion ? 1 : 0.15;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const p of list) {
      const n = 9, pts = [];
      const bx = p.x, by = floorY + 12 + (p.front ? 18 : 0);
      for (let k = 0; k <= n; k++) {
        const f = k / n;
        pts.push([bx + Math.sin(t * p.sp * 1.6 + p.ph + f * 2.4) * p.hgt * 0.16 * Math.pow(f, 1.3) * sway + Math.sin(t * 0.5 + p.ph) * 6 * f * sway, by - f * p.hgt]);
      }
      const L = [], R = [];
      for (let k = 0; k <= n; k++) {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n, k + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
        const wd = (p.wd * Math.pow(1 - k / n, 0.65) + 0.6) * (1 + 0.18 * Math.sin(k * 1.3 + p.ph));
        L.push([pts[k][0] - dy / d * wd, pts[k][1] + dx / d * wd]); R.push([pts[k][0] + dy / d * wd, pts[k][1] - dx / d * wd]);
      }
      const g = ctx.createLinearGradient(0, by, 0, by - p.hgt);
      if (dark) { g.addColorStop(0, '#07424d'); g.addColorStop(1, p.hue < 0.5 ? '#2fe6c2' : '#4fb3ff'); }
      else if (p.hue < 0.55) { g.addColorStop(0, '#0f6a52'); g.addColorStop(1, '#8be8a8'); }
      else { g.addColorStop(0, '#1a6b73'); g.addColorStop(1, '#6fe0d4'); }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
      for (let k = 1; k <= n; k++) ctx.lineTo(L[k][0], L[k][1]);
      for (let k = n; k >= 0; k--) ctx.lineTo(R[k][0], R[k][1]);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = dark ? 'rgba(160,255,230,0.25)' : 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
      ctx.beginPath(); pts.forEach((q, k) => (k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
    }
    ctx.restore();
  }

  drawFront(ctx, bubbleSprite) {
    this.drawPlants(ctx, this.plants.filter(p => p.front), 0.9);
    this.drawPlants(ctx, this.front, 0.95);
    // bubbles
    if (this.motion) {
      ctx.save();
      for (const b of this.bubbles) {
        const x = b.x + Math.sin(b.ph) * b.wob, s = b.r * 2;
        ctx.globalAlpha = Math.min(0.9, 0.35 + b.r / 8);
        ctx.drawImage(bubbleSprite, x - b.r, b.y - b.r, s, s);
      }
      ctx.restore();
    }
  }
}
