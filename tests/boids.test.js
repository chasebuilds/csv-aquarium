import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlock, step, caughtBy, densify, waypoint } from '../docs/js/boids.js';

const run = (f, frames, opt = {}) => { for (let k = 0; k < frames; k++) step(f, 1 / 60, { frame: k, t: k / 60, ...opt }); };
const meanDist = (f, a, b) => {
  let s = 0, c = 0;
  for (let i = 0; i < f.n; i++) for (let j = i + 1; j < f.n; j++) if (f.cat[i] === a && f.cat[j] === a) { s += Math.hypot(f.x[i] - f.x[j], f.y[i] - f.y[j]); c++; }
  return s / c;
};

test('fish stay inside the tank and never go NaN', () => {
  const f = createFlock(300, 800, 500, 3);
  for (let i = 0; i < f.n; i++) f.cat[i] = i % 5;
  run(f, 240);
  for (let i = 0; i < f.n; i++) {
    assert.ok(Number.isFinite(f.x[i]) && Number.isFinite(f.y[i]));
    assert.ok(f.x[i] >= 0 && f.x[i] <= 800 && f.y[i] >= 0 && f.y[i] <= 500);
  }
});
test('step is deterministic', () => {
  const a = createFlock(120, 600, 400, 9), b = createFlock(120, 600, 400, 9);
  run(a, 60); run(b, 60);
  assert.deepEqual(Array.from(a.x), Array.from(b.x));
});
test('categories school: same-category fish end up closer than at the start', () => {
  const f = createFlock(240, 900, 600, 4);
  for (let i = 0; i < f.n; i++) f.cat[i] = i % 4;
  const before = meanDist(f, 0, 0);
  run(f, 600);
  assert.ok(meanDist(f, 0, 0) < before * 0.7, `${meanDist(f, 0, 0)} vs ${before}`);
});
test('separation pushes stacked fish apart', () => {
  const f = createFlock(2, 400, 300, 1);
  f.x.set([200, 204]); f.y.set([150, 150]); f.vx.fill(0); f.vy.fill(0);
  const d0 = 4;
  run(f, 30, { wWay: 0, wBand: 0 });
  assert.ok(Math.hypot(f.x[0] - f.x[1], f.y[0] - f.y[1]) > d0 * 3);
});
test('depth band pulls fish toward their target y', () => {
  const f = createFlock(10, 600, 600, 2);
  f.ty.fill(500);
  run(f, 400, { wWay: 0 });
  const avg = Array.from(f.y).reduce((a, b) => a + b, 0) / f.n;
  assert.ok(avg > 420, String(avg));
});
test('speed multiplier caps speed', () => {
  const f = createFlock(50, 600, 400, 6);
  f.spd.fill(0.4);
  run(f, 120);
  for (let i = 0; i < f.n; i++) assert.ok(Math.hypot(f.vx[i], f.vy[i]) <= 90 * 0.4 + 1e-3);
});
test('empty flock is fine', () => assert.doesNotThrow(() => step(createFlock(0, 100, 100), 0.016)));
test('waypoints wander inside the tank', () => {
  for (let t = 0; t < 200; t += 7) { const p = waypoint(3, t, 800, 500); assert.ok(p.x > 0 && p.x < 800 && p.y > 0 && p.y < 500); }
});
test('caughtBy finds fish near the path and skips dimmed ones', () => {
  const f = createFlock(3, 100, 100);
  f.x.set([10, 50, 90]); f.y.set([10, 50, 90]);
  assert.deepEqual(caughtBy(f, [[50, 52]], 10), [1]);
  assert.deepEqual(caughtBy(f, [[50, 52]], 10, [1, 0, 1]), []);
  assert.deepEqual(caughtBy(f, [], 10), []);
});
test('densify fills gaps so a fast swipe cannot skip a fish', () => {
  const p = densify([[0, 0], [100, 0]], 10);
  assert.ok(p.length >= 10);
  assert.deepEqual(p[0], [0, 0]);
});
