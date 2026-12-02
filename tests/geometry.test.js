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

test('rotation goes 0 → 90 → 180 → 270 → 0 around the centre', () => {
  let it = item('a', 100, 50, 80, 100, 100);
  const seen = [];
  for (let i = 0; i < 4; i++) {
    it = { ...it, ...G.rotated(it) };
    seen.push([it.rot, it.x, it.y]);
  }
  assert.deepEqual(seen, [[90, 125, 75], [180, 100, 100], [270, 125, 75], [0, 100, 100]]);
});

test('180° keeps the footprint, 270° swaps it like 90°', () => {
  assert.deepEqual(G.footprint(item('a', 100, 50, 80, 0, 0, 180)), { x: 0, y: 0, w: 100, l: 50 });
  assert.deepEqual(G.footprint(item('a', 100, 50, 80, 0, 0, 270)), { x: 0, y: 0, w: 50, l: 100 });
  assert.deepEqual(G.checkItem(item('a', 100, 50, 80, 0, 250, 270), room, []), [{ type: 'wall', side: 'bottom', cm: 50 }]);
});

test('rotated() can turn straight to a chosen angle', () => {
  assert.deepEqual(G.rotated(item('a', 100, 50, 80, 100, 100), 270), { x: 125, y: 75, rot: 270 });
});

test('findPlace keeps 180° when it fits', () => {
  assert.deepEqual(G.findPlace(item('a', 100, 50, 80, 0, 0, 180), room, []), { ok: true, x: 0, y: 0, rot: 180 });
});

const win = (id, wall, offset, width = 100, height = 140, sill = 80) => ({ id, wall, offset, width, height, sill });

test('window inside its wall is fine', () => {
  assert.deepEqual(G.checkWindow(win(1, 'top', 150), room, []), []);
  assert.deepEqual(G.checkWindow(win(1, 'left', 200), room, []), []); // left wall is 300 long
});

test('window past the wall end, above the ceiling, or over another window', () => {
  assert.deepEqual(G.checkWindow(win(1, 'left', 250), room, []), [{ type: 'winEdge', cm: 50 }]);
  assert.deepEqual(G.checkWindow(win(1, 'top', 0, 100, 200, 80), room, []), [{ type: 'winCeiling', cm: 20 }]);
  const other = win(2, 'top', 80);
  assert.deepEqual(G.checkWindow(win(1, 'top', 0), room, [other]), [{ type: 'winOverlap', id: 2 }]);
  assert.deepEqual(G.checkWindow(win(1, 'top', 0, 80), room, [other]), []); // touching is fine
  assert.deepEqual(G.checkWindow(win(1, 'bottom', 0), room, [other]), []); // other wall
});

test('clampWindow fits a window into a smaller room', () => {
  const w = G.clampWindow(win(1, 'top', 350, 100, 140, 150), { w: 300, l: 300, h: 250 });
  assert.deepEqual(G.checkWindow(w, { w: 300, l: 300, h: 250 }, []), []);
  assert.equal(w.offset, 200);
  assert.equal(w.sill, 110);
});

test("'wall' puts the back against a wall with the front into the room", () => {
  // empty room: top wall, facing down
  assert.deepEqual(G.findPlace(item('a', 120, 60, 200), room, [], 'wall'), { ok: true, x: 0, y: 0, rot: 0 });
  // top wall full -> left wall, turned to face right (270°)
  const top = [item('t', 400, 60, 80, 0, 0)];
  const r = G.findPlace(item('a', 120, 60, 200), room, top, 'wall');
  assert.equal(r.rot, 270);
  assert.equal(r.x, 0);
});

test("'center' puts the item in the middle of the room", () => {
  assert.deepEqual(G.findPlace(item('a', 120, 80, 75), room, [], 'center'), { ok: true, x: 140, y: 110, rot: 0 });
  // middle taken -> still the closest free spot, not the corner
  const r = G.findPlace(item('c', 45, 50, 90), room, [item('t', 120, 80, 75, 140, 110)], 'center');
  assert.equal(r.ok, true);
  assert.ok(Math.hypot(r.x + 22.5 - 200, r.y + 25 - 150) < 100);
});
