/*
 * Builds everything the 3D view draws: the room with window openings, window frames,
 * ceiling lamps, furniture, and the landscape outside (ground, path, fence, trees,
 * mountains, sun or moon, stars).
 *
 * Axes: plan x → X, plan y → Z, height → Y. Units: cm. The floor is at y = 0.
 *
 * Scene3D.buildOutdoor({ room, night })  → { outdoor, sky, stars, sunDir }
 * Scene3D.buildIndoor({ room, items, problems, windows, lampsOn, floor, wall })
 *                                        → { indoor, bulbs, glass, lights: { windows, lamps } }
 * Meshes are { tri: [], lines: [] } of interleaved floats: position(3), normal(3), colour(3).
 */
(function () {
  const C = {
    floor: [0.79, 0.68, 0.53],
    grid: [0.66, 0.55, 0.41],
    wall: [0.93, 0.91, 0.87],
    ceiling: [0.98, 0.98, 0.97],
    edge: [0.24, 0.21, 0.18],
    bad: [0.9, 0.3, 0.28],
    item: [0.8, 0.77, 0.72],
    frame: [0.97, 0.97, 0.95],
    glass: [0.72, 0.86, 0.96],
    shade: [0.96, 0.95, 0.9],
    bulbOn: [1.0, 0.95, 0.78],
    grass: [0.4, 0.6, 0.29],
    grassDry: [0.58, 0.66, 0.34],
    path: [0.74, 0.68, 0.57],
    base: [0.55, 0.53, 0.5],
    bark: [0.4, 0.28, 0.18],
    pine: [0.18, 0.4, 0.24],
    leaf: [0.32, 0.55, 0.25],
    leaf2: [0.5, 0.62, 0.22],
    rock: [0.55, 0.55, 0.53],
    fence: [0.6, 0.45, 0.3],
    mountain: [0.47, 0.52, 0.6],
    snow: [0.95, 0.96, 0.98],
    sun: [1.0, 0.96, 0.75],
    moon: [0.9, 0.92, 0.98],
  };
  const GROUND_Y = -20;     // ground is a little below the floor
  const FLAT = 1600;        // flat yard around the house, cm
  const SUN_DIR = norm([0.35, 0.55, -0.75]);
  const MOON_DIR = norm([-0.5, 0.6, -0.6]);

  // ---------- vectors ----------
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
  const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  function hexColor(c) {
    if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return C.item;
    const n = parseInt(c.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // Deterministic random numbers, so the landscape is the same every time.
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  // ---------- mesh builder ----------
  function createMesh() {
    const tri = [], lines = [];
    const vertex = (out, p, n, c) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]);

    // Quad with corners in perimeter order; winding is fixed so that `n` is the front.
    function quad(a, b, c, d, n, color) {
      if (dot(cross(sub(b, a), sub(c, a)), n) < 0) [b, d] = [d, b];
      for (const p of [a, b, c, a, c, d]) vertex(tri, p, n, color);
    }
    // Triangle with a flat normal turned towards `outward`.
    function triangle(a, b, c, color, outward) {
      let n = norm(cross(sub(b, a), sub(c, a)));
      if (dot(n, outward) < 0) { [b, c] = [c, b]; n = [-n[0], -n[1], -n[2]]; }
      for (const p of [a, b, c]) vertex(tri, p, n, color);
    }
    function line(a, b, color) {
      vertex(lines, a, [0, 0, 0], color);
      vertex(lines, b, [0, 0, 0], color);
    }
    function box(x0, y0, z0, x1, y1, z1, color, edge) {
      const P = (x, y, z) => [x, y, z];
      quad(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), [0, 1, 0], color);
      quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), [0, -1, 0], color);
      quad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), [0, 0, 1], color);
      quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), [0, 0, -1], color);
      quad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), [-1, 0, 0], color);
      quad(P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), [1, 0, 0], color);
      if (!edge) return;
      for (const y of [y0, y1]) {
        line(P(x0, y, z0), P(x1, y, z0), edge); line(P(x1, y, z0), P(x1, y, z1), edge);
        line(P(x1, y, z1), P(x0, y, z1), edge); line(P(x0, y, z1), P(x0, y, z0), edge);
      }
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) line(P(x, y0, z), P(x, y1, z), edge);
    }
    // Cone (pine layer) with a bottom cap.
    function cone(cx, y0, cz, r, h, sides, color) {
      const apex = [cx, y0 + h, cz];
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        ring.push([cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r]);
      }
      for (let i = 0; i < sides; i++) {
        const p = ring[i], q = ring[(i + 1) % sides];
        triangle(p, q, apex, color, [p[0] + q[0] - 2 * cx, r * 0.5, p[2] + q[2] - 2 * cz]);
        triangle(p, q, [cx, y0, cz], color, [0, -1, 0]);
      }
    }
    // Low-poly round crown: a ring with a top and a bottom point.
    function blob(cx, cy, cz, rx, ry, color) {
      const sides = 7;
      const top = [cx, cy + ry, cz], bottom = [cx, cy - ry, cz];
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        ring.push([cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rx]);
      }
      for (let i = 0; i < sides; i++) {
        const p = ring[i], q = ring[(i + 1) % sides];
        const mid = [(p[0] + q[0]) / 2 - cx, 0, (p[2] + q[2]) / 2 - cz];
        triangle(p, q, top, color, [mid[0], ry * 0.6, mid[2]]);
        triangle(p, q, bottom, shadeColor(color, 0.85), [mid[0], -ry * 0.6, mid[2]]);
      }
    }
    return { tri, lines, quad, triangle, line, box, cone, blob };
  }

  const shadeColor = (c, k) => c.map((v) => Math.min(1, v * k));

  // ---------- walls and windows ----------
  /*
   * Maps wall coordinates to the world: u along the wall from its start (same as the
   * window offset), v = height, d = distance into the room from the wall plane.
   */
  function wallFrame(room, wall) {
    const { w, l } = room;
    switch (wall) {
      case 'top': return { n: [0, 0, 1], at: (u, v, d) => [u, v, d] };
      case 'bottom': return { n: [0, 0, -1], at: (u, v, d) => [u, v, l - d] };
      case 'left': return { n: [1, 0, 0], at: (u, v, d) => [d, v, u] };
      default: return { n: [-1, 0, 0], at: (u, v, d) => [w - d, v, u] };
    }
  }

  function wallRect(m, f, u0, u1, v0, v1, color) {
    if (u1 - u0 <= 0 || v1 - v0 <= 0) return;
    m.quad(f.at(u0, v0, 0), f.at(u1, v0, 0), f.at(u1, v1, 0), f.at(u0, v1, 0), f.n, color);
  }

  function wallBox(m, f, u0, u1, v0, v1, d0, d1, color, edge) {
    const a = f.at(u0, v0, d0), b = f.at(u1, v1, d1);
    m.box(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]),
      Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]), color, edge);
  }

  function buildRoom(indoor, glass, room, windows, floorColor, wallColor) {
    const { w, l, h } = room;
    const P = (x, y, z) => [x, y, z];
    indoor.quad(P(0, 0, 0), P(w, 0, 0), P(w, 0, l), P(0, 0, l), [0, 1, 0], floorColor);
    indoor.quad(P(0, h, 0), P(w, h, 0), P(w, h, l), P(0, h, l), [0, -1, 0], C.ceiling);
    const grid = shadeColor(floorColor, 0.84);
    for (let x = 50; x < w; x += 50) indoor.line(P(x, 0.3, 0), P(x, 0.3, l), grid);
    for (let z = 50; z < l; z += 50) indoor.line(P(0, 0.3, z), P(w, 0.3, z), grid);

    const lights = [];
    for (const wall of Geometry.WALLS) {
      const f = wallFrame(room, wall);
      const len = Geometry.wallLength(room, wall);
      const wins = windows.filter((x) => x.wall === wall).sort((a, b) => a.offset - b.offset);
      // wall pieces around the openings
      let u = 0;
      for (const win of wins) {
        const u0 = win.offset, u1 = win.offset + win.width;
        wallRect(indoor, f, u, u0, 0, h, wallColor);
        wallRect(indoor, f, u0, u1, 0, win.sill, wallColor);
        wallRect(indoor, f, u0, u1, win.sill + win.height, h, wallColor);
        u = u1;
      }
      wallRect(indoor, f, u, len, 0, h, wallColor);

      for (const win of wins) {
        const u0 = win.offset, u1 = win.offset + win.width;
        const v0 = win.sill, v1 = win.sill + win.height;
        const fr = 6, edge = [0.6, 0.6, 0.58];
        // frame, a cross of bars, and a sill board inside
        wallBox(indoor, f, u0, u0 + fr, v0, v1, -8, 8, C.frame, edge);
        wallBox(indoor, f, u1 - fr, u1, v0, v1, -8, 8, C.frame, edge);
        wallBox(indoor, f, u0 + fr, u1 - fr, v0, v0 + fr, -8, 8, C.frame, edge);
        wallBox(indoor, f, u0 + fr, u1 - fr, v1 - fr, v1, -8, 8, C.frame, edge);
        const cu = (u0 + u1) / 2;
        if (win.width >= 80) wallBox(indoor, f, cu - 2.5, cu + 2.5, v0 + fr, v1 - fr, -3, 3, C.frame, edge);
        const tv = v0 + win.height * 0.65;
        if (win.height >= 90) wallBox(indoor, f, u0 + fr, u1 - fr, tv - 2.5, tv + 2.5, -3, 3, C.frame, edge);
        if (win.sill >= 5) wallBox(indoor, f, u0 - 6, u1 + 6, v0 - 4, v0, 0, 22, C.frame, edge);
        // glass
        glass.quad(f.at(u0, v0, 0), f.at(u1, v0, 0), f.at(u1, v1, 0), f.at(u0, v1, 0), f.n, C.glass);
        // the window lights the room from just inside the opening
        lights.push({ pos: f.at(cu, (v0 + v1) / 2, 12), dir: f.n, size: Math.sqrt(win.width * win.height) });
      }
    }

    // room outline
    const e = C.edge;
    for (const y of [0, h]) {
      indoor.line(P(0, y, 0), P(w, y, 0), e); indoor.line(P(w, y, 0), P(w, y, l), e);
      indoor.line(P(w, y, l), P(0, y, l), e); indoor.line(P(0, y, l), P(0, y, 0), e);
    }
    for (const [x, z] of [[0, 0], [w, 0], [w, l], [0, l]]) indoor.line(P(x, 0, z), P(x, h, z), e);
    return lights;
  }

  // Ceiling lamps: one per about 3.5 m, at most 2 × 2.
  function buildLamps(indoor, emissive, room, lampsOn) {
    const { w, l, h } = room;
    const nx = Math.max(1, Math.min(2, Math.round(w / 350)));
    const nz = Math.max(1, Math.min(2, Math.round(l / 350)));
    const lamps = [];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = (w * (i + 0.5)) / nx, z = (l * (j + 0.5)) / nz;
        const r = 22, y0 = h - 12;
        const P = (px, py, pz) => [px, py, pz];
        // lampshade sides (no top face, so it is hidden from the overview like the ceiling)
        indoor.quad(P(x - r, y0, z + r), P(x + r, y0, z + r), P(x + r, h, z + r), P(x - r, h, z + r), [0, 0, 1], C.shade);
        indoor.quad(P(x - r, y0, z - r), P(x + r, y0, z - r), P(x + r, h, z - r), P(x - r, h, z - r), [0, 0, -1], C.shade);
        indoor.quad(P(x - r, y0, z - r), P(x - r, y0, z + r), P(x - r, h, z + r), P(x - r, h, z - r), [-1, 0, 0], C.shade);
        indoor.quad(P(x + r, y0, z - r), P(x + r, y0, z + r), P(x + r, h, z + r), P(x + r, h, z - r), [1, 0, 0], C.shade);
        // the glowing bottom: bright when on, a plain lit surface when off
        const bottom = [P(x - r, y0, z - r), P(x + r, y0, z - r), P(x + r, y0, z + r), P(x - r, y0, z + r)];
        (lampsOn ? emissive : indoor).quad(...bottom, [0, -1, 0], lampsOn ? C.bulbOn : C.shade);
        lamps.push([x, y0 - 10, z]);
      }
    }
    return lamps;
  }

  // ---------- furniture ----------
  function buildFurniture(indoor, items, problems) {
    for (const it of items) {
      const fp = Geometry.footprint(it);
      const bad = (problems.get(it.uid) || []).length > 0;
      const W = it.w, L = it.l;
      // local (lx, lz) → world (x, z); the front (lz = L) faces down/left/up/right on the plan
      const toWorld = (lx, lz) => {
        switch (it.rot) {
          case 90: return [fp.x + L - lz, fp.y + lx];
          case 180: return [fp.x + W - lx, fp.y + L - lz];
          case 270: return [fp.x + lz, fp.y + W - lx];
          default: return [fp.x + lx, fp.y + lz];
        }
      };
      const place = (x0, y0, z0, x1, y1, z1, color) => {
        const a = toWorld(x0, z0), b = toWorld(x1, z1);
        const c = bad ? mix(color, C.bad, 0.65) : color;
        indoor.box(Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1]),
          c, c.map((v) => v * 0.5));
      };
      FurnitureModels.build(it.kind, W, L, it.h, hexColor(it.color), place);
    }
  }

  // ---------- landscape ----------
  function terrainHeight(x, z, room) {
    const dx = Math.abs(x - room.w / 2) - room.w / 2;
    const dz = Math.abs(z - room.l / 2) - room.l / 2;
    const r = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
    const hills = 260 * Math.sin(x * 0.0011 + 1.3) * Math.cos(z * 0.0009)
      + 140 * Math.sin((x + 2 * z) * 0.0021) + 70 * Math.cos((x - z) * 0.004);
    const far = Math.pow(Math.max(0, r - 6000) / 6000, 2) * 900; // the ground rises towards the horizon
    return GROUND_Y + smooth(FLAT, FLAT + 2200, r) * (hills + 160) + far;
  }

  function buildLandscape(out, room) {
    const cx = room.w / 2, cz = room.l / 2;
    const H = (x, z) => terrainHeight(x, z, room);
    const onPath = (x, z) => Math.abs(x - cx) < 70 && z > room.l && z < room.l + FLAT;

    // ground: a grid of cells, each with its own shade of grass
    const cell = 250, half = 12000;
    const rand = rng(7);
    for (let gx = -half; gx < half; gx += cell) {
      for (let gz = -half; gz < half; gz += cell) {
        const x0 = cx + gx, z0 = cz + gz, x1 = x0 + cell, z1 = z0 + cell;
        const a = [x0, H(x0, z0), z0], b = [x1, H(x1, z0), z0], c = [x1, H(x1, z1), z1], d = [x0, H(x0, z1), z1];
        const t = 0.25 + 0.5 * rand() + Math.max(0, (a[1] - 100) / 600);
        const color = mix(C.grass, C.grassDry, Math.min(1, t));
        out.triangle(a, b, c, color, [0, 1, 0]);
        out.triangle(a, c, d, shadeColor(color, 0.97), [0, 1, 0]);
      }
    }
    // gravel path from the bottom wall to the gate, and a foundation strip around the house
    out.box(cx - 70, GROUND_Y + 0.5, room.l + 15, cx + 70, GROUND_Y + 2, room.l + FLAT - 100, C.path);
    out.box(-15, GROUND_Y, -15, room.w + 15, -0.5, room.l + 15, C.base);

    // wooden fence around the yard with a gap for the path
    const fx0 = -FLAT + 300, fz0 = -FLAT + 300, fx1 = room.w + FLAT - 300, fz1 = room.l + FLAT - 300;
    const fy = GROUND_Y;
    const post = (x, z) => out.box(x - 6, fy, z - 6, x + 6, fy + 120, z + 6, C.fence);
    const railX = (xa, xb, z) => { for (const y of [45, 95]) out.box(xa, fy + y, z - 3, xb, fy + y + 10, z + 3, C.fence); };
    const railZ = (za, zb, x) => { for (const y of [45, 95]) out.box(x - 3, fy + y, za, x + 3, fy + y + 10, zb, C.fence); };
    const step = 250;
    for (let x = fx0; x < fx1; x += step) {
      const xb = Math.min(x + step, fx1);
      post(x, fz0); railX(x, xb, fz0);
      // bottom side: leave the gate open where the path goes
      if (!(x < cx + 100 && xb > cx - 100)) { post(x, fz1); railX(x, xb, fz1); }
    }
    for (let z = fz0; z < fz1; z += step) {
      const zb = Math.min(z + step, fz1);
      post(fx0, z); railZ(z, zb, fx0);
      post(fx1, z); railZ(z, zb, fx1);
    }
    post(fx1, fz1); post(fx0, fz1);

    // trees: pines and round ones, outside the yard; bushes inside it
    const rnd = rng(42);
    for (let i = 0; i < 110; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = FLAT + 200 + Math.pow(rnd(), 0.7) * 8500;
      const x = cx + Math.cos(ang) * (dist + room.w / 2), z = cz + Math.sin(ang) * (dist + room.l / 2);
      if (onPath(x, z)) continue;
      const y = H(x, z);
      if (rnd() < 0.6) {
        const ht = 600 + rnd() * 600;
        out.box(x - 15, y, z - 15, x + 15, y + ht * 0.25, z + 15, C.bark);
        const green = shadeColor(C.pine, 0.85 + rnd() * 0.3);
        for (let k = 0; k < 3; k++) {
          const r = (1 - k * 0.27) * ht * 0.26;
          out.cone(x, y + ht * (0.18 + k * 0.22), z, r, ht * 0.42, 7, green);
        }
      } else {
        const ht = 450 + rnd() * 350;
        out.box(x - 14, y, z - 14, x + 14, y + ht * 0.5, z + 14, C.bark);
        const green = mix(C.leaf, C.leaf2, rnd());
        out.blob(x, y + ht * 0.62, z, ht * 0.33, ht * 0.3, green);
        out.blob(x + ht * 0.12, y + ht * 0.8, z - ht * 0.08, ht * 0.22, ht * 0.2, shadeColor(green, 1.08));
      }
    }
    for (let i = 0; i < 18; i++) {
      const side = i % 4;
      const t = rnd();
      let x, z;
      if (side === 0) { x = -150 - rnd() * 600; z = t * room.l; }
      else if (side === 1) { x = room.w + 150 + rnd() * 600; z = t * room.l; }
      else if (side === 2) { x = t * room.w; z = -150 - rnd() * 600; }
      else { x = t * room.w; z = room.l + 150 + rnd() * 600; }
      if (onPath(x, z) || Math.abs(x - cx) < 140 && z > room.l) continue;
      out.blob(x, GROUND_Y + 35, z, 45 + rnd() * 30, 40, mix(C.leaf, C.pine, rnd() * 0.6));
    }
    for (let i = 0; i < 14; i++) {
      const ang = rnd() * Math.PI * 2, dist = FLAT + 300 + rnd() * 5000;
      const x = cx + Math.cos(ang) * dist, z = cz + Math.sin(ang) * dist;
      if (onPath(x, z)) continue;
      const s = 40 + rnd() * 90, y = H(x, z);
      out.box(x - s, y - 10, z - s * 0.7, x + s, y + s * 0.6, z + s * 0.7, shadeColor(C.rock, 0.85 + rnd() * 0.3));
    }

    // a ring of mountains on the horizon
    for (let i = 0; i < 30; i++) {
      const ang = (i / 30) * Math.PI * 2 + rnd() * 0.1;
      const R = 17000 + rnd() * 3000;
      const wdt = 0.16 + rnd() * 0.1;
      const ht = 2600 + rnd() * 3200;
      const p = (a, r) => [cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r];
      const left = p(ang - wdt, R), right = p(ang + wdt, R);
      left[1] = right[1] = 300;
      const apex = p(ang, R - 400);
      apex[1] = ht;
      const inward = [cx - apex[0], 0, cz - apex[2]];
      out.triangle(left, right, apex, shadeColor(C.mountain, 0.9 + rnd() * 0.2), inward);
      // snow cap a little in front of the slope
      const k = 0.28, toC = norm(inward);
      const cap = (q) => [q[0] + toC[0] * 60, q[1], q[2] + toC[2] * 60];
      const sl = cap([apex[0] + (left[0] - apex[0]) * k, ht + (left[1] - ht) * k, apex[2] + (left[2] - apex[2]) * k]);
      const sr = cap([apex[0] + (right[0] - apex[0]) * k, ht + (right[1] - ht) * k, apex[2] + (right[2] - apex[2]) * k]);
      out.triangle(sl, sr, cap(apex), C.snow, inward);
    }
  }

  // A flat disc facing the room, far away in the direction `dir`.
  function skyDisc(emissive, room, dir, radius, color) {
    const center = [room.w / 2 + dir[0] * 30000, dir[1] * 30000, room.l / 2 + dir[2] * 30000];
    const facing = [-dir[0], -dir[1], -dir[2]];
    const u = norm(cross(facing, [0, 1, 0]));
    const v = cross(u, facing);
    const sides = 20;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const pt = (a) => [
        center[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * radius,
        center[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * radius,
        center[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * radius,
      ];
      emissive.triangle(center, pt(a0), pt(a1), color, facing);
    }
  }

  function buildStars(room) {
    const rnd = rng(99), out = [];
    for (let i = 0; i < 500; i++) {
      const a = rnd() * Math.PI * 2;
      const y = 0.08 + rnd() * 0.92;
      const r = Math.sqrt(1 - y * y);
      const b = 0.6 + rnd() * 0.4;
      out.push(room.w / 2 + Math.cos(a) * r * 40000, y * 40000, room.l / 2 + Math.sin(a) * r * 40000, 0, 0, 0, b, b, b * 1.05);
    }
    return out;
  }

  /*
   * The outside depends only on the room size and the time of day, so the viewer
   * builds it once and reuses it; the inside is rebuilt whenever the plan changes.
   */
  function buildOutdoor({ room, night }) {
    const outdoor = createMesh(), sky = createMesh();
    buildLandscape(outdoor, room);
    if (night) skyDisc(sky, room, MOON_DIR, 700, C.moon);
    else skyDisc(sky, room, SUN_DIR, 1100, C.sun);
    return { outdoor, sky, stars: night ? buildStars(room) : [], sunDir: night ? MOON_DIR : SUN_DIR };
  }

  function buildIndoor({ room, items, problems, windows, lampsOn, floor, wall }) {
    const indoor = createMesh(), bulbs = createMesh(), glass = createMesh();
    const windowLights = buildRoom(indoor, glass, room, windows, floor ? hexColor(floor) : C.floor, wall ? hexColor(wall) : C.wall);
    const lamps = buildLamps(indoor, bulbs, room, lampsOn);
    buildFurniture(indoor, items, problems);
    return { indoor, bulbs, glass, lights: { windows: windowLights, lamps } };
  }

  window.Scene3D = { buildOutdoor, buildIndoor, terrainHeight };
})();
