// test/viewport.test.js  —  run with: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  screenToWorld, worldToScreen, zoomAt, zoomStep, clamp,
  fitToRects, MIN_ZOOM, MAX_ZOOM,
} from '../src/render/viewport.js';

test('screenToWorld / worldToScreen round-trip identity', () => {
  const vps = [
    { x: 0, y: 0, zoom: 1 },
    { x: 137, y: -42, zoom: 0.1 },
    { x: -1000, y: 500, zoom: 4 },
    { x: 12.5, y: 7.25, zoom: 1.7 },
  ];
  for (const vp of vps) {
    for (const p of [{ x: 0, y: 0 }, { x: 300, y: 200 }, { x: -55, y: 999 }]) {
      const back = worldToScreen(screenToWorld(p, vp), vp);
      assert.ok(Math.abs(back.x - p.x) < 1e-9, `x ${back.x} != ${p.x}`);
      assert.ok(Math.abs(back.y - p.y) < 1e-9, `y ${back.y} != ${p.y}`);
    }
  }
});

test('zoomAt keeps the world point under the cursor stationary', () => {
  for (const startZoom of [0.1, 1, 4]) {
    for (const target of [0.1, 0.5, 1, 2, 4]) {
      const vp = { x: 40, y: 90, zoom: startZoom };
      const cursor = { x: 512, y: 384 };
      const before = screenToWorld(cursor, vp);
      const next = zoomAt(vp, cursor, target);
      const after = screenToWorld(cursor, next);
      assert.ok(Math.abs(before.x - after.x) < 1e-9, `anchor x drift`);
      assert.ok(Math.abs(before.y - after.y) < 1e-9, `anchor y drift`);
    }
  }
});

test('zoomAt clamps to [MIN_ZOOM, MAX_ZOOM]', () => {
  const vp = { x: 0, y: 0, zoom: 1 };
  const c = { x: 100, y: 100 };
  assert.equal(zoomAt(vp, c, 100).zoom, MAX_ZOOM);
  assert.equal(zoomAt(vp, c, 0.0001).zoom, MIN_ZOOM);
});

test('zoomStep is multiplicative and monotonic', () => {
  assert.ok(zoomStep(1, -100) > 1, 'scroll up zooms in');
  assert.ok(zoomStep(1, 100) < 1, 'scroll down zooms out');
  assert.equal(zoomStep(2, 0), 2);
});

test('clamp', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
});

test('fitToRects centers content and respects zoom bounds', () => {
  const vp = fitToRects(
    [{ x: 0, y: 0, width: 100, height: 100 }],
    800, 600, 40
  );
  assert.ok(vp.zoom <= MAX_ZOOM && vp.zoom >= MIN_ZOOM);
  const center = worldToScreen({ x: 50, y: 50 }, vp);
  assert.ok(Math.abs(center.x - 400) < 1e-6);
  assert.ok(Math.abs(center.y - 300) < 1e-6);
});

test('fitToRects handles empty input', () => {
  const vp = fitToRects([], 800, 600);
  assert.equal(vp.zoom, 1);
});
