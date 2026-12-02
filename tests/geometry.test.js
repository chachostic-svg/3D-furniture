const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../public/js/geometry.js');

const room = { w: 400, l: 300, h: 260 };
const item = (uid, w, l, h, x = 0, y = 0, rot = 0) => ({ uid, name: uid, w, l, h, x, y, rot });

test('item inside the room has no problems', () => {
  assert.deepEqual(G.checkItem(item('a', 100, 50, 80, 10, 10), room, []), []);
});

test('reports each wall with the overshoot in cm', () => {
  const p = G.checkItem(item('a', 100, 50, 80, 320, -5), room, []);
  assert.deepEqual(p, [
    { type: 'wall', side: 'right', cm: 20 },
    { type: 'wall', side: 'top', cm: 5 },
  ]);
});

test('rotation swaps width and length on the plan', () => {
  const fp = G.footprint(item('a', 100, 50, 80, 0, 0, 90));
  assert.equal(fp.w, 50);
  assert.equal(fp.l, 100);
  const p = G.checkItem(item('a', 100, 50, 80, 0, 250, 90), room, []);
  assert.deepEqual(p, [{ type: 'wall', side: 'bottom', cm: 50 }]);
});

test('overlap is an error, touching is fine', () => {
  const a = item('a', 100, 100, 80, 0, 0);
  assert.deepEqual(G.checkItem(item('b', 50, 50, 80, 100, 0), room, [a]), []);
  assert.deepEqual(G.checkItem(item('b', 50, 50, 80, 99, 0), room, [a]), [{ type: 'overlap', name: 'a' }]);
});

test('taller than the ceiling', () => {
  assert.deepEqual(G.checkItem(item('a', 50, 50, 300), room, []), [{ type: 'height', cm: 40 }]);
});

test('rotate keeps the centre', () => {
  assert.deepEqual(G.rotated(item('a', 100, 50, 80, 100, 100)), { x: 125, y: 75, rot: 90 });
});

test('findPlace puts an item into an empty room at the corner', () => {
  assert.deepEqual(G.findPlace(item('a', 100, 50, 80), room, []), { ok: true, x: 0, y: 0, rot: 0 });
});

test('findPlace finds a narrow gap between items', () => {
  const others = [item('l', 150, 300, 80, 0, 0), item('r', 170, 300, 80, 230, 0)];
  // gap is 80 cm wide (150..230); a 60x200 item fits there
  const r = G.findPlace(item('n', 60, 200, 80), room, others);
  assert.equal(r.ok, true);
  assert.equal(r.x, 150);
  assert.deepEqual(G.checkItem({ ...item('n', 60, 200, 80), ...r }, room, others), []);
});

test('findPlace rotates when only the turned item fits', () => {
  const r = G.findPlace(item('a', 280, 100, 80), { w: 150, l: 300, h: 260 }, []);
  assert.deepEqual(r, { ok: true, x: 0, y: 0, rot: 90 });
});

test('findPlace reports shortage for a room that is too small', () => {
  const r = G.findPlace(item('a', 450, 320, 80), room, []);
  assert.deepEqual(r, { ok: false, reason: { type: 'room', dw: 50, dl: 20 } });
});

test('findPlace reports shortage of free space', () => {
  const others = [item('l', 150, 300, 80, 0, 0), item('r', 170, 300, 80, 230, 0)];
  // gap is 80 cm, item needs 100 in its narrow side -> 20 cm missing
  const r = G.findPlace(item('n', 100, 250, 80), room, others);
  assert.deepEqual(r, { ok: false, reason: { type: 'space', cm: 20 } });
});

test('findPlace reports the ceiling', () => {
  assert.deepEqual(G.findPlace(item('a', 50, 50, 280), room, []), { ok: false, reason: { type: 'height', cm: 20 } });
});
