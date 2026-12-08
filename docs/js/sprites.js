// Fish are drawn once per (shape, colour) into small canvases, then stamped with drawImage.
// That is what keeps 2,000 fish at 60 fps on a plain 2D canvas.

const cache = new Map();
let darkMode = false;
export function setSpriteTheme(dark) { if (dark !== darkMode) { darkMode = dark; cache.clear(); } }

export const SHAPES = 3;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const shade = (c, k) => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
const tint = (c, k) => [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k];

// colour -> 5 bits per channel
export function spriteKey(shape, r, g, b, lod) {
  return (lod << 17) | (shape << 15) | ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
}

function makeSprite(shape, r5, g5, b5, lod) {
  const W = lod ? 128 : 64, H = W / 2, u = W / 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const c = [r5 * 8 + 4, g5 * 8 + 4, b5 * 8 + 4];
  const cy = H / 2;
  const nose = 106 * u, base = shape === 2 ? 36 * u : 44 * u;
  const hh = [15, 25, 10.5][shape] * u;           // half body height
  const tail = [24, 20, 30][shape] * u, tailH = [19, 20, 15][shape] * u;

  // tail fin
  x.beginPath();
  x.moveTo(base + 3 * u, cy);
  x.bezierCurveTo(base - tail * 0.35, cy - tailH * 0.35, base - tail * 0.9, cy - tailH, base - tail, cy - tailH);
  x.quadraticCurveTo(base - tail * 0.62, cy, base - tail, cy + tailH);
  x.bezierCurveTo(base - tail * 0.9, cy + tailH, base - tail * 0.35, cy + tailH * 0.35, base + 3 * u, cy);
  x.fillStyle = rgba(shade(c, 0.86), 0.82);
  x.fill();

  // dorsal + ventral fins
  const fin = (sign, x0, x1, hgt) => {
    x.beginPath();
    x.moveTo(x0, cy + sign * hh * 0.82);
    x.quadraticCurveTo((x0 + x1) / 2 - 6 * u, cy + sign * (hh + hgt), x1 - 2 * u, cy + sign * hh * 0.6);
    x.closePath();
    x.fillStyle = rgba(shade(c, 0.8), 0.85);
    x.fill();
  };
  fin(-1, base + 14 * u, nose - 34 * u, shape === 1 ? 20 * u : 13 * u);
  fin(1, base + 28 * u, nose - 38 * u, 9 * u);

  // body
  x.beginPath();
  x.moveTo(nose, cy + 1 * u);
  x.bezierCurveTo(nose - 6 * u, cy - hh * 1.05, nose - 38 * u, cy - hh * 1.22, base + 6 * u, cy - hh * 0.3);
  x.lineTo(base, cy);
  x.lineTo(base + 6 * u, cy + hh * 0.3);
  x.bezierCurveTo(nose - 38 * u, cy + hh * 1.22, nose - 8 * u, cy + hh * 1.0, nose, cy + 1 * u);
  x.closePath();
  const g = x.createLinearGradient(0, cy - hh * 1.2, 0, cy + hh * 1.2);
  g.addColorStop(0, rgba(shade(c, darkMode ? 0.95 : 0.72)));
  g.addColorStop(0.5, rgba(c));
  g.addColorStop(1, rgba(tint(c, darkMode ? 0.3 : 0.4)));
  x.fillStyle = g;
  x.fill();
  x.lineWidth = Math.max(1, 1.4 * u);
  x.strokeStyle = rgba(shade(c, 0.55), 0.55);
  x.stroke();

  x.save();
  x.clip();
  // back shine and gill arc
  x.beginPath();
  x.ellipse((base + nose) / 2 + 4 * u, cy - hh * 0.5, (nose - base) * 0.36, hh * 0.22, 0, 0, Math.PI * 2);
  x.fillStyle = 'rgba(255,255,255,0.28)';
  x.fill();
  x.beginPath();
  x.arc(nose - 28 * u, cy, hh * 0.95, -1.15, 1.15);
  x.lineWidth = 2 * u;
  x.strokeStyle = rgba(shade(c, 0.5), 0.35);
  x.stroke();
  // fine stripes for the slim shape, spots for the deep one
  if (shape === 0) {
    x.fillStyle = rgba(shade(c, 0.6), 0.16);
    for (let k = 0; k < 3; k++) x.fillRect(base + 16 * u + k * 12 * u, cy - hh, 5 * u, hh * 2);
  } else if (shape === 1) {
    x.fillStyle = 'rgba(255,255,255,0.22)';
    for (const [dx, dy] of [[-30, -4], [-40, 7], [-22, 9]]) { x.beginPath(); x.arc(nose + dx * u, cy + dy * u, 2.3 * u, 0, 6.3); x.fill(); }
  }
  x.restore();

  // eye
  const ex = nose - 14 * u, ey = cy - hh * 0.2;
  x.beginPath(); x.arc(ex, ey, 4.6 * u, 0, 6.3); x.fillStyle = '#fff'; x.fill();
  x.beginPath(); x.arc(ex + 0.9 * u, ey, 2.7 * u, 0, 6.3); x.fillStyle = '#0b1220'; x.fill();
  x.beginPath(); x.arc(ex + 1.6 * u, ey - 1 * u, 0.9 * u, 0, 6.3); x.fillStyle = '#fff'; x.fill();
  return cv;
}

export function getSprite(shape, r, g, b, lod) {
  const k = spriteKey(shape, r, g, b, lod);
  let s = cache.get(k);
  if (!s) {
    if (cache.size > 2500) cache.clear();
    s = makeSprite(shape, r >> 3, g >> 3, b >> 3, lod);
    cache.set(k, s);
  }
  return s;
}

const glows = new Map();
export function getGlow(rgb = [255, 255, 255]) {
  const key = rgb.join();
  if (glows.has(key)) return glows.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},0.95)`);
  g.addColorStop(0.28, `rgba(${rgb},0.42)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  glows.set(key, cv);
  return cv;
}

let bubble = null;
export function getBubble() {
  if (bubble) return bubble;
  bubble = document.createElement('canvas');
  bubble.width = bubble.height = 64;
  const x = bubble.getContext('2d');
  const g = x.createRadialGradient(24, 22, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0.28)');
  x.fillStyle = g; x.beginPath(); x.arc(32, 32, 29, 0, 6.3); x.fill();
  x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,0.55)'; x.stroke();
  x.beginPath(); x.arc(22, 20, 5, 0, 6.3); x.fillStyle = 'rgba(255,255,255,0.8)'; x.fill();
  return bubble;
}
