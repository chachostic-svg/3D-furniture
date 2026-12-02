/*
 * 3D view of the room on plain WebGL (no libraries).
 * Plan → 3D: plan x → X, plan y → Z, height → Y. Units: cm.
 *
 * Two modes:
 *   overview — orbit around the room (drag to rotate, wheel to zoom);
 *              walls face inward, so the near walls are culled and you see inside.
 *   walk     — first person at eye height: WASD / arrows, mouse look, collisions
 *              with walls and furniture.
 *
 * Usage: Viewer3D.open({ room, items, problems, userHeight, onHeightChange }) from a click handler
 * (fullscreen needs a user gesture).
 */
(function () {
  const FOV = (60 * Math.PI) / 180;
  const MIN_HEIGHT = 50, MAX_HEIGHT = 250; // user's height, cm
  const GAZE_AT = 75;       // a calm gaze rests on the middle of the room at table height
  const RADIUS = 20;        // body radius for collisions, cm
  const WALK = 150;         // cm/s
  const RUN = 320;
  const COLORS = {
    floor: [0.79, 0.68, 0.53],
    grid: [0.66, 0.55, 0.41],
    wall: [0.93, 0.91, 0.87],
    ceiling: [0.98, 0.98, 0.97],
    edge: [0.24, 0.21, 0.18],
    bad: [0.9, 0.3, 0.28],
    sky: [0.89, 0.91, 0.93],
    item: [0.8, 0.77, 0.72],
  };

  // ---------- small vector / matrix helpers (column-major, like WebGL) ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }

  function lookAt(eye, target, up) {
    const z = norm(sub(eye, target));
    const x = norm(cross(up, z));
    const y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  }

  function mul(a, b) {
    const r = new Array(16);
    for (let c = 0; c < 4; c++) {
      for (let row = 0; row < 4; row++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k];
        r[c * 4 + row] = s;
      }
    }
    return r;
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mixColor = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);

  function hexColor(c) {
    if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return COLORS.item;
    const n = parseInt(c.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // ---------- geometry builder: triangles (lit) and lines (edges, unlit) ----------
  function createMesh() {
    const tri = [], lines = [];
    function vertex(out, p, n, c) { out.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]); }

    // Quad with corners in perimeter order; winding is fixed so that `n` is the front side.
    function quad(a, b, c, d, n, color) {
      if (dot(cross(sub(b, a), sub(c, a)), n) < 0) [b, d] = [d, b];
      for (const p of [a, b, c, a, c, d]) vertex(tri, p, n, color);
    }
    function line(a, b, color) {
      vertex(lines, a, [0, 0, 0], color);
      vertex(lines, b, [0, 0, 0], color);
    }
    function box(x0, y0, z0, x1, y1, z1, color, edge = COLORS.edge) {
      const P = (x, y, z) => [x, y, z];
      quad(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), [0, 1, 0], color);
      quad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), [0, 0, 1], color);
      quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), [0, 0, -1], color);
      quad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), [-1, 0, 0], color);
      quad(P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), [1, 0, 0], color);
      const e = edge;
      for (const y of [y0, y1]) {
        line(P(x0, y, z0), P(x1, y, z0), e); line(P(x1, y, z0), P(x1, y, z1), e);
        line(P(x1, y, z1), P(x0, y, z1), e); line(P(x0, y, z1), P(x0, y, z0), e);
      }
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) line(P(x, y0, z), P(x, y1, z), e);
    }
    return { tri, lines, quad, line, box };
  }

  function buildScene(room, items, problems) {
    const m = createMesh();
    const { w, l, h } = room;
    const P = (x, y, z) => [x, y, z];

    // floor, ceiling and walls; every surface faces into the room
    m.quad(P(0, 0, 0), P(w, 0, 0), P(w, 0, l), P(0, 0, l), [0, 1, 0], COLORS.floor);
    m.quad(P(0, h, 0), P(w, h, 0), P(w, h, l), P(0, h, l), [0, -1, 0], COLORS.ceiling);
    m.quad(P(0, 0, 0), P(w, 0, 0), P(w, h, 0), P(0, h, 0), [0, 0, 1], COLORS.wall);
    m.quad(P(0, 0, l), P(w, 0, l), P(w, h, l), P(0, h, l), [0, 0, -1], COLORS.wall);
    m.quad(P(0, 0, 0), P(0, 0, l), P(0, h, l), P(0, h, 0), [1, 0, 0], COLORS.wall);
    m.quad(P(w, 0, 0), P(w, 0, l), P(w, h, l), P(w, h, 0), [-1, 0, 0], COLORS.wall);

    // grid on the floor every 50 cm, like on the plan
    for (let x = 50; x < w; x += 50) m.line(P(x, 0.3, 0), P(x, 0.3, l), COLORS.grid);
    for (let z = 50; z < l; z += 50) m.line(P(0, 0.3, z), P(w, 0.3, z), COLORS.grid);

    // room outline
    const e = COLORS.edge;
    for (const y of [0, h]) {
      m.line(P(0, y, 0), P(w, y, 0), e); m.line(P(w, y, 0), P(w, y, l), e);
      m.line(P(w, y, l), P(0, y, l), e); m.line(P(0, y, l), P(0, y, 0), e);
    }
    for (const [x, z] of [[0, 0], [w, 0], [w, l], [0, l]]) m.line(P(x, 0, z), P(x, h, z), e);

    // furniture: a model built in the item's own space, then placed and turned like on the plan
    for (const it of items) {
      const fp = Geometry.footprint(it);
      const bad = (problems.get(it.uid) || []).length > 0;
      const place = (x0, y0, z0, x1, y1, z1, color) => {
        let ax, az, bx, bz;
        if (it.rot === 90) {
          // turned 90°: local depth runs along world x, the front (z = l) faces the plan's left wall
          ax = fp.x + it.l - z1; bx = fp.x + it.l - z0;
          az = fp.y + x0; bz = fp.y + x1;
        } else {
          ax = fp.x + x0; bx = fp.x + x1;
          az = fp.y + z0; bz = fp.y + z1;
        }
        const c = bad ? mixColor(color, COLORS.bad, 0.65) : color;
        m.box(ax, y0, az, bx, y1, bz, c, c.map((v) => v * 0.5));
      };
      FurnitureModels.build(it.kind, it.w, it.l, it.h, hexColor(it.color), place);
    }
    return m;
  }

  // ---------- WebGL ----------
  const VS = `
    attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
    uniform mat4 uMVP; uniform float uLit;
    varying vec3 vCol;
    void main() {
      gl_Position = uMVP * vec4(aPos, 1.0);
      float d1 = max(dot(aNor, normalize(vec3(0.35, 0.85, 0.45))), 0.0);
      float d2 = max(dot(aNor, normalize(vec3(-0.5, 0.3, -0.6))), 0.0);
      vCol = mix(aCol, aCol * (0.68 + 0.24 * d1 + 0.14 * d2), uLit);
    }`;
  const FS = `
    precision mediump float;
    varying vec3 vCol;
    void main() { gl_FragColor = vec4(vCol, 1.0); }`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true });
    if (!gl) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const loc = {
      pos: gl.getAttribLocation(prog, 'aPos'),
      nor: gl.getAttribLocation(prog, 'aNor'),
      col: gl.getAttribLocation(prog, 'aCol'),
      mvp: gl.getUniformLocation(prog, 'uMVP'),
      lit: gl.getUniformLocation(prog, 'uLit'),
    };
    const triBuf = gl.createBuffer(), lineBuf = gl.createBuffer();
    let triCount = 0, lineCount = 0;

    function upload(mesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.tri), gl.STATIC_DRAW);
      triCount = mesh.tri.length / 9;
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.lines), gl.STATIC_DRAW);
      lineCount = mesh.lines.length / 9;
    }

    function bind(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc.pos);
      gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(loc.nor);
      gl.vertexAttribPointer(loc.nor, 3, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(loc.col);
      gl.vertexAttribPointer(loc.col, 3, gl.FLOAT, false, 36, 24);
    }

    function draw(mvp) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(COLORS.sky[0], COLORS.sky[1], COLORS.sky[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1); // keep edge lines visible on top of faces
      gl.uniformMatrix4fv(loc.mvp, false, new Float32Array(mvp));

      bind(triBuf);
      gl.uniform1f(loc.lit, 1);
      gl.drawArrays(gl.TRIANGLES, 0, triCount);

      bind(lineBuf);
      gl.uniform1f(loc.lit, 0);
      gl.drawArrays(gl.LINES, 0, lineCount);
    }

    return { upload, draw };
  }

  // ---------- viewer ----------
  const $ = (id) => document.getElementById(id);
  let el, canvas, renderer, hint, crosshair;
  let open = false, mode = 'overview', raf = 0, lastTime = 0;
  let room = null, rects = [];
  let userHeight = 170, onHeightChange = null, heightInput;
  const keys = new Set();

  // Eyes are about 7 % below the top of the head; never above the ceiling.
  const eyeHeight = () => Math.round(clamp(userHeight * 0.93, 20, room.h - 10));
  const orbit = { yaw: 0, pitch: -0.75, dist: 1000 };
  const walker = { x: 0, z: 0, yaw: 0, pitch: 0 };
  let dragging = null;

  function init() {
    if (el) return true;
    el = $('viewer3d');
    canvas = $('scene3d');
    hint = $('v3dHint');
    crosshair = $('v3dCross');
    try {
      renderer = createRenderer(canvas);
    } catch (e) {
      console.error(e);
      renderer = null;
    }

    $('v3dOverview').addEventListener('click', () => setMode('overview'));
    $('v3dWalk').addEventListener('click', () => setMode('walk'));
    $('v3dClose').addEventListener('click', close);

    heightInput = $('v3dHeight');
    heightInput.addEventListener('input', () => {
      const v = Number(heightInput.value);
      if (!Number.isInteger(v) || v < MIN_HEIGHT || v > MAX_HEIGHT) return;
      userHeight = v;
      if (mode === 'walk') walker.pitch = gazePitch();
      updateHint();
      if (onHeightChange) onHeightChange(v);
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (mode === 'walk' && !document.pointerLockElement && canvas.requestPointerLock) {
        try {
          const p = canvas.requestPointerLock();
          if (p && p.catch) p.catch(() => {});
        } catch { /* not allowed here: drag to look instead */ }
      }
      dragging = { id: e.pointerId };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      const locked = document.pointerLockElement === canvas;
      if (!locked && !dragging) return;
      look(e.movementX || 0, e.movementY || 0);
    });
    const stopDrag = () => { dragging = null; };
    canvas.addEventListener('pointerup', stopDrag);
    canvas.addEventListener('pointercancel', stopDrag);
    canvas.addEventListener('wheel', (e) => {
      if (mode !== 'overview') return;
      e.preventDefault();
      orbit.dist = Math.min(20000, Math.max(80, orbit.dist * Math.exp(e.deltaY * 0.001)));
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (!open) return;
      if (e.key === 'Escape' && !document.pointerLockElement) { close(); return; }
      if (e.target && e.target.tagName === 'INPUT') return; // typing the height, not walking
      keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => keys.clear());
    window.addEventListener('resize', resize);
    document.addEventListener('fullscreenchange', () => {
      // leaving fullscreen (Esc) closes the 3D view
      if (open && !document.fullscreenElement && el.dataset.fullscreen === '1') close();
    });
    return true;
  }

  function look(dx, dy) {
    if (mode === 'overview') {
      orbit.yaw += dx * 0.006;
      orbit.pitch = Math.min(-0.05, Math.max(-1.55, orbit.pitch - dy * 0.006));
    } else {
      walker.yaw += dx * 0.003;
      walker.pitch = Math.min(1.4, Math.max(-1.4, walker.pitch - dy * 0.003));
    }
  }

  function resize() {
    if (!open) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
  }

  // ---------- walking and collisions ----------
  function blocked(x, z) {
    if (x < RADIUS || x > room.w - RADIUS || z < RADIUS || z > room.l - RADIUS) return true;
    return rects.some((r) => x > r.x - RADIUS && x < r.x + r.w + RADIUS && z > r.y - RADIUS && z < r.y + r.l + RADIUS);
  }

  // Free spot closest to the middle of the "bottom" wall, facing into the room.
  function spawn() {
    const tx = room.w / 2, tz = room.l - RADIUS - 40;
    let best = null, bestD = Infinity;
    for (let x = RADIUS; x <= room.w - RADIUS; x += 10) {
      for (let z = RADIUS; z <= room.l - RADIUS; z += 10) {
        if (blocked(x, z)) continue;
        const d = (x - tx) ** 2 + (z - tz) ** 2;
        if (d < bestD) { bestD = d; best = { x, z }; }
      }
    }
    const p = best || { x: room.w / 2, z: room.l / 2 };
    walker.x = p.x;
    walker.z = p.z;
    walker.yaw = Math.atan2(room.w / 2 - p.x, -(room.l / 2 - p.z));
    if (Math.abs(room.w / 2 - p.x) < 1 && Math.abs(room.l / 2 - p.z) < 1) walker.yaw = 0;
    walker.pitch = gazePitch();
  }

  // Look down at the middle of the room at table height: a tall person looks down more.
  function gazePitch() {
    const dist = Math.max(60, Math.hypot(room.w / 2 - walker.x, room.l / 2 - walker.z));
    return clamp(Math.atan2(GAZE_AT - eyeHeight(), dist), -0.7, 0.2);
  }

  function updateHint() {
    if (mode === 'walk') {
      hint.textContent = I18n.t('v3d.hintWalk') + ' ' + I18n.t('v3d.eye', { cm: eyeHeight() });
    } else {
      hint.textContent = I18n.t('v3d.hintOverview');
    }
  }

  function step(dt) {
    let f = 0, s = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) s += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) s -= 1;
    if (!f && !s) return;
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN : WALK) * dt / Math.hypot(f, s);
    const sin = Math.sin(walker.yaw), cos = Math.cos(walker.yaw);
    const dx = (sin * f + cos * s) * speed;
    const dz = (-cos * f + sin * s) * speed;
    // move per axis so you slide along walls; if stuck inside something, let you out
    const stuck = blocked(walker.x, walker.z);
    if (stuck || !blocked(walker.x + dx, walker.z)) walker.x += dx;
    if (stuck || !blocked(walker.x, walker.z + dz)) walker.z += dz;
  }

  // ---------- frame ----------
  function frame(time) {
    if (!open) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (time - (lastTime || time)) / 1000);
    lastTime = time;
    if (canvas.width !== Math.round(canvas.clientWidth * (window.devicePixelRatio || 1))) resize();
    const aspect = canvas.width / Math.max(1, canvas.height);

    let eye, target, near;
    if (mode === 'overview') {
      const t = [room.w / 2, room.h * 0.3, room.l / 2];
      const cp = Math.cos(orbit.pitch);
      const fwd = [cp * Math.sin(orbit.yaw), Math.sin(orbit.pitch), -cp * Math.cos(orbit.yaw)];
      eye = [t[0] - fwd[0] * orbit.dist, t[1] - fwd[1] * orbit.dist, t[2] - fwd[2] * orbit.dist];
      target = t;
      near = 10;
    } else {
      step(dt);
      const y = eyeHeight();
      const cp = Math.cos(walker.pitch);
      eye = [walker.x, y, walker.z];
      target = [
        walker.x + cp * Math.sin(walker.yaw),
        y + Math.sin(walker.pitch),
        walker.z - cp * Math.cos(walker.yaw),
      ];
      near = 5;
    }
    const proj = perspective(FOV, aspect, near, 60000);
    renderer.draw(mul(proj, lookAt(eye, target, [0, 1, 0])));
  }

  function setMode(next) {
    mode = next;
    keys.clear();
    if (mode === 'walk') spawn();
    else if (document.pointerLockElement) document.exitPointerLock();
    $('v3dOverview').classList.toggle('active', mode === 'overview');
    $('v3dWalk').classList.toggle('active', mode === 'walk');
    crosshair.hidden = mode !== 'walk';
    updateHint();
    canvas.focus();
  }

  function openViewer(data) {
    init();
    if (!renderer) {
      alert(I18n.t('v3d.noWebgl'));
      return;
    }
    room = { ...data.room };
    userHeight = data.userHeight || 170;
    onHeightChange = data.onHeightChange || null;
    heightInput.value = userHeight;
    rects =data.items.map((it) => Geometry.footprint(it));
    renderer.upload(buildScene(room, data.items, data.problems));

    orbit.yaw = 0;
    orbit.pitch = -0.75;
    // fit the room in the narrower side of the screen
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const halfTan = Math.tan(FOV / 2) * Math.min(1, aspect);
    orbit.dist = Math.max(room.w, room.l) * 0.75 / halfTan + room.h;

    el.hidden = false;
    open = true;
    el.dataset.fullscreen = '0';
    if (el.requestFullscreen) {
      el.requestFullscreen()
        .then(() => { el.dataset.fullscreen = '1'; })
        .catch(() => { /* fullscreen not allowed: the overlay still covers the window */ });
    }
    document.body.style.overflow = 'hidden';
    resize();
    setMode('overview');
    lastTime = 0;
    raf = requestAnimationFrame(frame);
  }

  function close() {
    if (!open) return;
    open = false;
    cancelAnimationFrame(raf);
    keys.clear();
    dragging = null;
    if (document.pointerLockElement) document.exitPointerLock();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    el.hidden = true;
    document.body.style.overflow = '';
  }

  window.Viewer3D = { open: openViewer, close, isOpen: () => open };
})();
