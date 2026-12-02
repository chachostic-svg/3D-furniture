/*
 * 3D view of the room on plain WebGL (no libraries). The scene itself is built in
 * scene3d.js; this file draws it, lights it and moves the camera.
 * Plan → 3D: plan x → X, plan y → Z, height → Y. Units: cm.
 *
 * Two camera modes:
 *   overview — orbit around the room (drag to rotate, wheel to zoom);
 *              walls face inward, so the near walls are culled and you see inside.
 *   walk     — first person at eye height: WASD / arrows, mouse look, collisions
 *              with walls and furniture.
 *
 * Light:
 *   day   — sunlight outside, daylight coming in through every window;
 *   night — moonlight outside and faint through the windows, ceiling lamps on.
 *   The lamps can also be switched on or off by hand.
 *
 * Usage (app.js): Viewer3D.show(data) when the 3D pane appears, Viewer3D.update(data)
 * whenever the plan changes — the 3D view follows the plan live — and Viewer3D.hide()
 * when the pane is hidden. Its "full screen" button blows the pane up to the whole screen.
 */
(function () {
  const FOV = (60 * Math.PI) / 180;
  const MIN_HEIGHT = 50, MAX_HEIGHT = 250; // user's height, cm
  const GAZE_AT = 75;       // a calm gaze rests on the middle of the room at table height
  const RADIUS = 20;        // body radius for collisions, cm
  const WALK = 150;         // cm/s
  const RUN = 320;
  const MAX_WINDOWS = 8, MAX_LAMPS = 4; // must match the shader

  // Light settings for day and night.
  const LIGHT = {
    day: {
      sky: [0.64, 0.79, 0.95],
      ambIn: [0.4, 0.4, 0.42],
      ambOut: [0.5, 0.55, 0.62],
      sun: [0.75, 0.7, 0.6],
      win: [1.25, 1.2, 1.08],
      lamp: [0.75, 0.62, 0.42],
    },
    night: {
      sky: [0.02, 0.035, 0.08],
      ambIn: [0.045, 0.045, 0.07],
      ambOut: [0.05, 0.06, 0.1],
      sun: [0.16, 0.19, 0.3],
      win: [0.14, 0.17, 0.3],
      lamp: [1.15, 0.95, 0.66],
    },
  };

  // ---------- matrices (column-major, like WebGL) ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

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

  // ---------- shaders ----------
  // uMode: 0 — glows by itself (sun, moon, lamps, stars, glass), 1 — indoor light, 2 — outdoor light.
  const VS = `
    attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
    uniform mat4 uMVP; uniform float uPointSize;
    varying vec3 vPos; varying vec3 vNor; varying vec3 vCol;
    void main() {
      vPos = aPos; vNor = aNor; vCol = aCol;
      gl_PointSize = uPointSize;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }`;
  const FS = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec3 vPos; varying vec3 vNor; varying vec3 vCol;
    uniform int uMode; uniform float uAlpha; uniform vec3 uCam;
    uniform vec3 uAmbIn; uniform vec3 uAmbOut; uniform vec3 uSunDir; uniform vec3 uSunCol;
    uniform vec3 uWinCol; uniform vec3 uLampCol; uniform vec3 uFogCol;
    uniform vec3 uWinPos[${MAX_WINDOWS}]; uniform vec3 uWinDir[${MAX_WINDOWS}]; uniform float uWinSize[${MAX_WINDOWS}];
    uniform int uWinCount;
    uniform vec3 uLampPos[${MAX_LAMPS}]; uniform int uLampCount;

    void main() {
      vec3 c = vCol;
      bool hasN = dot(vNor, vNor) > 0.25;
      vec3 n = hasN ? normalize(vNor) : vec3(0.0);
      if (uMode == 1) {
        vec3 light = uAmbIn;
        for (int i = 0; i < ${MAX_WINDOWS}; i++) {
          if (i >= uWinCount) break;
          vec3 L = uWinPos[i] - vPos;
          float d = length(L);
          vec3 l = L / max(d, 1.0);
          float ndl = hasN ? max(dot(n, l), 0.0) : 0.5;
          float spread = max(dot(-l, uWinDir[i]), 0.0); // strongest straight in front of the window
          float s = uWinSize[i] / 140.0;
          float att = s * s / (1.0 + d * d / (240.0 * 240.0 * s));
          light += uWinCol * ndl * (0.2 + 0.8 * spread) * att;
        }
        for (int i = 0; i < ${MAX_LAMPS}; i++) {
          if (i >= uLampCount) break;
          vec3 L = uLampPos[i] - vPos;
          float d = length(L);
          float ndl = hasN ? max(dot(n, L / max(d, 1.0)), 0.0) : 0.5;
          light += uLampCol * ndl / (1.0 + d * d / (270.0 * 270.0));
        }
        c = vCol * light;
      } else if (uMode == 2) {
        float ndl = hasN ? max(dot(n, uSunDir), 0.0) : 0.5;
        c = vCol * (uAmbOut + uSunCol * ndl);
        float f = clamp((length(vPos - uCam) - 2500.0) / 26000.0, 0.0, 0.85);
        c = mix(c, uFogCol, f);
      }
      gl_FragColor = vec4(c, uAlpha);
    }`;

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
    const attr = (n) => gl.getAttribLocation(prog, n);
    const uni = (n) => gl.getUniformLocation(prog, n);
    const loc = {
      pos: attr('aPos'), nor: attr('aNor'), col: attr('aCol'),
      mvp: uni('uMVP'), pointSize: uni('uPointSize'), mode: uni('uMode'), alpha: uni('uAlpha'), cam: uni('uCam'),
      ambIn: uni('uAmbIn'), ambOut: uni('uAmbOut'), sunDir: uni('uSunDir'), sunCol: uni('uSunCol'),
      winCol: uni('uWinCol'), lampCol: uni('uLampCol'), fogCol: uni('uFogCol'),
      winPos: uni('uWinPos'), winDir: uni('uWinDir'), winSize: uni('uWinSize'), winCount: uni('uWinCount'),
      lampPos: uni('uLampPos'), lampCount: uni('uLampCount'),
    };

    const groups = {}; // name -> { buf, count }
    function setGroup(name, data) {
      if (!groups[name]) groups[name] = { buf: gl.createBuffer(), count: 0 };
      gl.bindBuffer(gl.ARRAY_BUFFER, groups[name].buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      groups[name].count = data.length / 9;
    }

    let ready = false, sky = [0, 0, 0];

    // Landscape, sun or moon, stars: changes only with the room size and the time of day.
    function uploadOutdoor(o) {
      setGroup('outdoor', o.outdoor.tri);
      setGroup('sky', o.sky.tri);
      setGroup('stars', o.stars);
      gl.uniform3fv(loc.sunDir, o.sunDir);
    }

    // Room, furniture, windows, lamps: rebuilt whenever the plan changes.
    function uploadIndoor(i) {
      setGroup('indoor', i.indoor.tri);
      setGroup('indoorLines', i.indoor.lines);
      setGroup('bulbs', i.bulbs.tri);
      setGroup('glass', i.glass.tri);
      const wins = i.lights.windows.slice(0, MAX_WINDOWS);
      const lamps = i.lights.lamps.slice(0, MAX_LAMPS);
      const pos = new Float32Array(MAX_WINDOWS * 3), dir = new Float32Array(MAX_WINDOWS * 3), size = new Float32Array(MAX_WINDOWS);
      wins.forEach((w, k) => { pos.set(w.pos, k * 3); dir.set(w.dir, k * 3); size[k] = w.size; });
      const lampPos = new Float32Array(MAX_LAMPS * 3);
      lamps.forEach((q, k) => lampPos.set(q, k * 3));
      gl.uniform3fv(loc.winPos, pos);
      gl.uniform3fv(loc.winDir, dir);
      gl.uniform1fv(loc.winSize, size);
      gl.uniform1i(loc.winCount, wins.length);
      gl.uniform3fv(loc.lampPos, lampPos);
      gl.uniform1i(loc.lampCount, lamps.length);
      ready = true;
    }

    function setLight(light, lampOn) {
      gl.uniform3fv(loc.ambIn, light.ambIn);
      gl.uniform3fv(loc.ambOut, light.ambOut);
      gl.uniform3fv(loc.sunCol, light.sun);
      gl.uniform3fv(loc.winCol, light.win);
      gl.uniform3fv(loc.lampCol, lampOn ? light.lamp : [0, 0, 0]);
      gl.uniform3fv(loc.fogCol, light.sky);
      sky = light.sky;
    }

    function bind(name) {
      const g = groups[name];
      gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
      gl.enableVertexAttribArray(loc.pos);
      gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(loc.nor);
      gl.vertexAttribPointer(loc.nor, 3, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(loc.col);
      gl.vertexAttribPointer(loc.col, 3, gl.FLOAT, false, 36, 24);
      return g.count;
    }

    function drawGroup(name, prim, mode, alpha = 1) {
      if (!groups[name] || !groups[name].count) return;
      const count = bind(name);
      gl.uniform1i(loc.mode, mode);
      gl.uniform1f(loc.alpha, alpha);
      gl.drawArrays(prim, 0, count);
    }

    function draw(mvp, eye) {
      if (!ready) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(sky[0], sky[1], sky[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1); // keep edge lines visible on top of faces
      gl.uniformMatrix4fv(loc.mvp, false, new Float32Array(mvp));
      gl.uniform3fv(loc.cam, eye);
      gl.uniform1f(loc.pointSize, Math.max(1.5, (window.devicePixelRatio || 1) * 1.6));

      drawGroup('outdoor', gl.TRIANGLES, 2);
      drawGroup('indoor', gl.TRIANGLES, 1);
      drawGroup('indoorLines', gl.LINES, 1);
      drawGroup('sky', gl.TRIANGLES, 0);
      drawGroup('bulbs', gl.TRIANGLES, 0);
      drawGroup('stars', gl.POINTS, 0);

      // glass last: see-through, both sides, does not hide what is behind it
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      drawGroup('glass', gl.TRIANGLES, 0, 0.16);
      gl.depthMask(true);
    }

    return { uploadOutdoor, uploadIndoor, setLight, draw };
  }


  // ---------- viewer ----------
  const $ = (id) => document.getElementById(id);
  let el, canvas, renderer, hint, crosshair, heightInput, dayBtn, lampBtn, fullBtn;
  let shown = false, full = false, mode = 'overview', raf = 0, lastTime = 0;
  let data = null, room = null, rects = [];
  let outdoorKey = '', indoorDirty = false, roomKey = '';
  let night = false, lampsOn = false;
  let userHeight = 170, onHeightChange = null;
  const keys = new Set();
  const orbit = { yaw: 0, pitch: -0.75, dist: 1000 };
  const walker = { x: 0, z: 0, yaw: 0, pitch: 0 };
  let dragging = null;

  // Eyes are about 7 % below the top of the head; never above the ceiling.
  const eyeHeight = () => Math.round(clamp(userHeight * 0.93, 20, room.h - 10));

  // Keys drive the 3D view only when it has focus (or fills the screen), so the
  // plan next to it keeps its own arrow keys.
  const active = () => shown && (full || document.activeElement === canvas || document.pointerLockElement === canvas);

  function init() {
    if (el) return;
    el = $('viewer3d');
    canvas = $('scene3d');
    hint = $('v3dHint');
    crosshair = $('v3dCross');
    heightInput = $('v3dHeight');
    dayBtn = $('v3dDay');
    lampBtn = $('v3dLamps');
    fullBtn = $('v3dFull');
    try {
      renderer = createRenderer(canvas);
    } catch (e) {
      console.error(e);
      renderer = null;
    }

    $('v3dOverview').addEventListener('click', () => setMode('overview'));
    $('v3dWalk').addEventListener('click', () => setMode('walk'));
    fullBtn.addEventListener('click', () => setFull(!full));
    dayBtn.addEventListener('click', () => {
      night = !night;
      lampsOn = night; // lamps come on at night and go off in the morning
      indoorDirty = true;
      applyLight();
    });
    lampBtn.addEventListener('click', () => {
      lampsOn = !lampsOn;
      indoorDirty = true;
      applyLight();
    });

    heightInput.addEventListener('input', () => {
      const v = Number(heightInput.value);
      if (!Number.isInteger(v) || v < MIN_HEIGHT || v > MAX_HEIGHT) return;
      userHeight = v;
      if (mode === 'walk') walker.pitch = gazePitch();
      updateHud();
      if (onHeightChange) onHeightChange(v);
    });

    canvas.addEventListener('pointerdown', (e) => {
      canvas.focus();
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
      orbit.dist = clamp(orbit.dist * Math.exp(e.deltaY * 0.001), 80, 30000);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (!active()) return;
      if (e.key === 'Escape') {
        if (!document.pointerLockElement && full) setFull(false);
        return;
      }
      if (e.target && e.target.tagName === 'INPUT') return; // typing the height, not walking
      if (e.code === 'KeyN') { dayBtn.click(); return; }
      if (e.code === 'KeyL') { lampBtn.click(); return; }
      if (e.code === 'KeyF') { fullBtn.click(); return; }
      keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => keys.clear());
    canvas.addEventListener('blur', () => keys.clear());
    document.addEventListener('fullscreenchange', () => {
      // leaving the browser's fullscreen (Esc) also leaves the full-window view
      if (full && !document.fullscreenElement && el.dataset.fullscreen === '1') setFull(false);
    });
  }

  function look(dx, dy) {
    if (mode === 'overview') {
      orbit.yaw += dx * 0.006;
      orbit.pitch = clamp(orbit.pitch - dy * 0.006, -1.55, -0.05);
    } else {
      walker.yaw += dx * 0.003;
      walker.pitch = clamp(walker.pitch - dy * 0.003, -1.4, 1.4);
    }
  }

  function setFull(on) {
    full = on;
    el.classList.toggle('full', on);
    document.body.style.overflow = on ? 'hidden' : '';
    if (on) {
      el.dataset.fullscreen = '0';
      if (el.requestFullscreen) {
        el.requestFullscreen()
          .then(() => { el.dataset.fullscreen = '1'; })
          .catch(() => { /* not allowed: the view still covers the window */ });
      }
      canvas.focus();
    } else {
      el.dataset.fullscreen = '0';
      if (document.pointerLockElement) document.exitPointerLock();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
    updateHud();
  }

  function applyLight() {
    renderer.setLight(LIGHT[night ? 'night' : 'day'], lampsOn);
    updateHud();
  }

  // Brings the GPU buffers up to date with `data` (called from the frame loop).
  function sync() {
    const key = `${room.w}x${room.l}x${room.h}:${night}`;
    if (key !== outdoorKey) {
      renderer.uploadOutdoor(Scene3D.buildOutdoor({ room, night }));
      outdoorKey = key;
    }
    if (indoorDirty) {
      renderer.uploadIndoor(Scene3D.buildIndoor({ ...data, room, lampsOn }));
      indoorDirty = false;
    }
  }

  function fitOrbit() {
    orbit.yaw = 0;
    orbit.pitch = -0.75;
    // fit the room in the narrower side of the view
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const halfTan = Math.tan(FOV / 2) * Math.min(1, aspect || 1);
    orbit.dist = Math.max(room.w, room.l) * 0.75 / halfTan + room.h;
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

  function updateHud() {
    if (!el || !room) return;
    const t = I18n.t;
    hint.textContent = mode === 'walk'
      ? t('v3d.hintWalk') + ' ' + t('v3d.eye', { cm: eyeHeight() }) + ' ' + t('v3d.hintLight')
      : t('v3d.hintOverview') + ' ' + t('v3d.hintLight');
    dayBtn.textContent = t(night ? 'v3d.night' : 'v3d.day');
    lampBtn.classList.toggle('active', lampsOn);
    fullBtn.textContent = t(full ? 'v3d.exitFull' : 'v3d.full');
    el.classList.toggle('night', night);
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
    if (!shown) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (time - (lastTime || time)) / 1000);
    lastTime = time;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(canvas.clientWidth * dpr), ch = Math.round(canvas.clientHeight * dpr);
    if (!cw || !ch) return; // pane not laid out yet
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    sync();

    let eye, target, near;
    if (mode === 'overview') {
      const t = [room.w / 2, room.h * 0.3, room.l / 2];
      const cp = Math.cos(orbit.pitch);
      const fwd = [cp * Math.sin(orbit.yaw), Math.sin(orbit.pitch), -cp * Math.cos(orbit.yaw)];
      eye = [t[0] - fwd[0] * orbit.dist, t[1] - fwd[1] * orbit.dist, t[2] - fwd[2] * orbit.dist];
      target = t;
      near = 10;
    } else {
      if (active()) step(dt);
      const y = eyeHeight();
      const cp = Math.cos(walker.pitch);
      eye = [walker.x, y, walker.z];
      target = [walker.x + cp * Math.sin(walker.yaw), y + Math.sin(walker.pitch), walker.z - cp * Math.cos(walker.yaw)];
      near = 5;
    }
    const proj = perspective(FOV, cw / ch, near, 80000);
    renderer.draw(mul(proj, lookAt(eye, target, [0, 1, 0])), eye);
  }

  function setMode(next) {
    mode = next;
    keys.clear();
    if (mode === 'walk') spawn();
    else if (document.pointerLockElement) document.exitPointerLock();
    $('v3dOverview').classList.toggle('active', mode === 'overview');
    $('v3dWalk').classList.toggle('active', mode === 'walk');
    crosshair.hidden = mode !== 'walk';
    updateHud();
    canvas.focus();
  }

  /*
   * New plan data: { room, items, problems, windows, floor, wall, userHeight, onHeightChange }.
   * Cheap to call often — the inside is rebuilt once, on the next frame.
   */
  function update(input) {
    init();
    data = { items: input.items, problems: input.problems, windows: input.windows || [], floor: input.floor, wall: input.wall };
    room = { ...input.room };
    rects = input.items.map((it) => Geometry.footprint(it));
    onHeightChange = input.onHeightChange || onHeightChange;
    if (input.userHeight && document.activeElement !== heightInput) {
      userHeight = input.userHeight;
      heightInput.value = userHeight;
    }
    const key = `${room.w}x${room.l}x${room.h}`;
    if (key !== roomKey) {
      roomKey = key;
      fitOrbit();
      if (mode === 'walk') spawn();
    }
    indoorDirty = true;
    updateHud();
  }

  /** Starts drawing into the 3D pane. */
  function show(input) {
    init();
    if (!renderer) {
      hint.textContent = I18n.t('v3d.noWebgl');
      return;
    }
    const first = !room;
    update(input);
    if (first) {
      applyLight();
      setMode('overview');
    }
    fitOrbit();
    if (!shown) {
      shown = true;
      lastTime = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  /** Stops drawing (the pane is hidden). */
  function hide() {
    if (!el) return;
    if (full) setFull(false);
    shown = false;
    cancelAnimationFrame(raf);
    keys.clear();
    dragging = null;
  }

  window.Viewer3D = {
    show, hide, update,
    isShown: () => shown,
    hasKeys: () => !!el && active(), // true while the 3D view takes the keyboard
    refreshTexts: updateHud,
  };
})();
