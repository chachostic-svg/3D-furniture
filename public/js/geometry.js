/*
 * Pure geometry for the room planner. No DOM here, so it runs in the browser
 * (as window.Geometry) and in Node (require) for tests.
 *
 * Units: whole centimetres. (0,0) is the top-left corner of the room on the plan.
 * Room: { w, l, h }  — width (x axis), length (y axis), ceiling height.
 * Item: { uid, name, w, l, h, x, y, rot }  — rot is 0 or 90; at 90 the w and l swap on the plan.
 *
 * Problems are returned as plain objects so the UI can translate them:
 *   { type: 'wall', side: 'left'|'right'|'top'|'bottom', cm }
 *   { type: 'overlap', name }
 *   { type: 'height', cm }
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Geometry = api;
})(typeof self !== 'undefined' ? self : this, function () {
  function footprint(item, rot = item.rot, x = item.x, y = item.y) {
    const turned = rot === 90;
    return { x, y, w: turned ? item.l : item.w, l: turned ? item.w : item.l };
  }

  // Overlap of two rectangles along each axis; touching edges give 0 (allowed).
  function overlapDepth(a, b) {
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.l, b.y + b.l) - Math.max(a.y, b.y);
    return ox > 0 && oy > 0 ? Math.min(ox, oy) : 0;
  }

  function wallProblems(fp, room) {
    const out = [];
    if (fp.x < 0) out.push({ type: 'wall', side: 'left', cm: -fp.x });
    if (fp.x + fp.w > room.w) out.push({ type: 'wall', side: 'right', cm: fp.x + fp.w - room.w });
    if (fp.y < 0) out.push({ type: 'wall', side: 'top', cm: -fp.y });
    if (fp.y + fp.l > room.l) out.push({ type: 'wall', side: 'bottom', cm: fp.y + fp.l - room.l });
    return out;
  }

  /** All problems of `item` at its position (or at an override position/rotation). */
  function checkItem(item, room, others, pos) {
    const p = pos || item;
    const fp = footprint(item, p.rot, p.x, p.y);
    const problems = wallProblems(fp, room);
    for (const o of others) {
      if (o.uid === item.uid) continue;
      if (overlapDepth(fp, footprint(o)) > 0) problems.push({ type: 'overlap', name: o.name });
    }
    if (item.h > room.h) problems.push({ type: 'height', cm: item.h - room.h });
    return problems;
  }

  /** New {x, y, rot} after turning 90° around the item's centre, snapped to 1 cm. */
  function rotated(item) {
    const fp = footprint(item);
    const rot = item.rot === 90 ? 0 : 90;
    const next = footprint(item, rot);
    const cx = fp.x + fp.w / 2;
    const cy = fp.y + fp.l / 2;
    return { x: Math.round(cx - next.w / 2), y: Math.round(cy - next.l / 2), rot };
  }

  function uniqSorted(values) {
    return [...new Set(values)].sort((a, b) => a - b);
  }

  /*
   * Candidate coordinates: walls and the edges of other furniture.
   * Any free spot can be slid left/up until it touches a wall or another
   * item, so checking only these coordinates finds a place if one exists.
   */
  function candidates(size, roomSize, rects, start, len) {
    const vals = [0, roomSize - size];
    for (const r of rects) vals.push(r[start] + r[len], r[start] - size);
    return uniqSorted(vals.filter((v) => v >= 0 && v + size <= roomSize));
  }

  /**
   * Finds a free spot for `item`, trying the current rotation first.
   * Returns { ok: true, x, y, rot } or { ok: false, reason }, where reason is
   *   { type: 'height', cm } | { type: 'room', dw, dl } | { type: 'space', cm }.
   */
  function findPlace(item, room, others) {
    if (item.h > room.h) return { ok: false, reason: { type: 'height', cm: item.h - room.h } };

    const rects = others.filter((o) => o.uid !== item.uid).map((o) => footprint(o));
    const rots = item.rot === 90 ? [90, 0] : [0, 90];
    let bestDepth = Infinity;
    let fitsEmptyRoom = false;

    for (const rot of rots) {
      const fp = footprint(item, rot, 0, 0);
      if (fp.w > room.w || fp.l > room.l) continue;
      fitsEmptyRoom = true;
      const xs = candidates(fp.w, room.w, rects, 'x', 'w');
      const ys = candidates(fp.l, room.l, rects, 'y', 'l');
      for (const y of ys) {
        for (const x of xs) {
          const here = { x, y, w: fp.w, l: fp.l };
          let depth = 0;
          for (const r of rects) depth = Math.max(depth, overlapDepth(here, r));
          if (depth === 0) return { ok: true, x, y, rot };
          bestDepth = Math.min(bestDepth, depth);
        }
      }
    }

    if (!fitsEmptyRoom) {
      // Even an empty room is too small: report the rotation that misses the least.
      let best = null;
      for (const rot of [0, 90]) {
        const fp = footprint(item, rot, 0, 0);
        const dw = Math.max(0, fp.w - room.w);
        const dl = Math.max(0, fp.l - room.l);
        if (!best || dw + dl < best.dw + best.dl) best = { dw, dl };
      }
      return { ok: false, reason: { type: 'room', dw: best.dw, dl: best.dl } };
    }
    return { ok: false, reason: { type: 'space', cm: bestDepth } };
  }

  return { footprint, overlapDepth, checkItem, rotated, findPlace };
});
