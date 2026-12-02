/* App state, forms and rules. Geometry is in geometry.js, drawing in planner.js. */
(function () {
  const { t } = I18n;
  const MAX_CM = 3000;
  const CUSTOM_COLORS = ['#cfd8dc', '#d7ccc8', '#f0e1b5', '#c5e1a5', '#b3e5fc', '#f8bbd0'];

  const state = {
    room: { w: 400, l: 300, h: 260 },
    items: [],
    selectedUid: null,
    problems: new Map(), // uid -> problem[]
    userHeight: 170,     // cm, sets the camera height in the 3D walk
    // windows on the walls; offset is along the wall from its start (see geometry.js)
    windows: [{ id: 1, wall: 'top', offset: 130, width: 140, height: 140, sill: 85 }],
    selectedWindowId: null,
    windowProblems: new Map(), // id -> problem[]
    roomType: 'living',  // decides which furniture the catalogue offers
  };
  let nextWinId = 2;
  try {
    const h = Number(localStorage.getItem('userHeight'));
    if (Number.isInteger(h) && h >= 50 && h <= 250) state.userHeight = h;
  } catch { /* storage unavailable */ }
  let catalog = [];     // furniture items from catalog.json
  let roomTypes = [];   // room types with their basic sets
  let view = 'plan';    // 'plan' | '3d' | 'split'
  try {
    const v = localStorage.getItem('view');
    if (v === 'plan' || v === '3d' || v === 'split') view = v;
  } catch { /* storage unavailable */ }
  let nextUid = 1;
  let message = null;   // { kind: 'ok'|'error', build: () => string } — rebuilt on language change

  const $ = (id) => document.getElementById(id);
  const roomForm = $('roomForm');
  const addForm = $('addForm');
  const editForm = $('editForm');
  const orderForm = $('orderForm');
  const catalogSelect = $('catalogSelect');

  // ---------- helpers ----------

  // Catalogue items keep both translations; custom ones are a plain string.
  const nameOf = (n) => (typeof n === 'string' ? n : n[I18n.lang] || n.ru);
  const label = (item) => nameOf(item.name);

  function readSize(form, key) {
    const raw = form.elements[key].value.trim();
    const v = Number(raw);
    return raw !== '' && Number.isInteger(v) && v >= 1 && v <= MAX_CM ? v : null;
  }

  function readSizes(form) {
    const w = readSize(form, 'w'), l = readSize(form, 'l'), h = readSize(form, 'h');
    return w && l && h ? { w, l, h } : null;
  }

  function problemText(p) {
    if (p.type === 'wall') return t('err.wall.' + p.side, { cm: p.cm });
    if (p.type === 'overlap') return t('err.overlap', { name: nameOf(p.name) });
    if (p.type === 'height') return t('err.height', { cm: p.cm });
    if (p.type === 'winEdge') return t('err.win.edge', { cm: p.cm });
    if (p.type === 'winCeiling') return t('err.win.ceiling', { cm: p.cm });
    if (p.type === 'winOverlap') return t('err.win.overlap', { n: windowNumber(p.id) });
    return '';
  }
  const problemsText = (list) => list.map(problemText).join('; ');
  const placeProblems = (list) => list.filter((p) => p.type !== 'height');

  function noPlaceText(item, reason) {
    const name = label(item);
    if (reason.type === 'height') return t('err.noPlace.height', { name, cm: reason.cm });
    if (reason.type === 'room') {
      const parts = [];
      if (reason.dw) parts.push(t('err.noPlace.roomW', { cm: reason.dw }));
      if (reason.dl) parts.push(t('err.noPlace.roomL', { cm: reason.dl }));
      return t('err.noPlace.room', { name, parts: parts.join(', ') });
    }
    return t('err.noPlace.space', { name, cm: reason.cm });
  }

  function say(kind, build) {
    message = build ? { kind, build } : null;
    renderMessage();
  }

  function renderMessage() {
    const el = $('message');
    el.className = 'message' + (message ? ' ' + message.kind : '');
    el.textContent = message ? message.build() : '';
  }

  const selected = () => state.items.find((i) => i.uid === state.selectedUid) || null;
  const selectedWindow = () => state.windows.find((w) => w.id === state.selectedWindowId) || null;
  const windowNumber = (id) => state.windows.findIndex((w) => w.id === id) + 1;

  function recheck() {
    state.problems = new Map();
    for (const it of state.items) {
      const p = Geometry.checkItem(it, state.room, state.items);
      if (p.length) state.problems.set(it.uid, p);
    }
    state.windowProblems = new Map();
    for (const win of state.windows) {
      const p = Geometry.checkWindow(win, state.room, state.windows);
      if (p.length) state.windowProblems.set(win.id, p);
    }
  }

  function remember(item) {
    item.lastValid = { x: item.x, y: item.y, rot: item.rot };
  }

  function update() {
    recheck();
    renderList();
    renderSelected();
    renderWindows();
    planner.draw();
    sync3d();
  }

  // ---------- 3D view next to / instead of the plan ----------

  const roomTypeOf = () => roomTypes.find((r) => r.id === state.roomType) || null;

  function viewData() {
    const rt = roomTypeOf();
    return {
      room: state.room,
      items: state.items,
      problems: state.problems,
      windows: state.windows.filter((w) => !state.windowProblems.has(w.id)),
      floor: rt && rt.floor,
      wall: rt && rt.wall,
      userHeight: state.userHeight,
      onHeightChange: setUserHeight,
    };
  }

  function sync3d() {
    if (view !== 'plan' && Viewer3D.isShown()) Viewer3D.update(viewData());
  }

  function setView(next) {
    view = next;
    try { localStorage.setItem('view', view); } catch { /* ignore */ }
    $('views').dataset.view = view;
    document.querySelectorAll('.viewSwitch button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    if (view === 'plan') Viewer3D.hide();
    else Viewer3D.show(viewData());
  }

  // ---------- rendering of side panels ----------

  function renderCatalog() {
    const keep = catalogSelect.value;
    catalogSelect.innerHTML = '';
    for (const c of catalog.filter((x) => x.rooms.includes(state.roomType))) {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = `${nameOf(c.name)} — ${c.w}×${c.l}×${c.h}`;
      catalogSelect.append(o);
    }
    const custom = document.createElement('option');
    custom.value = 'custom';
    custom.textContent = t('custom');
    catalogSelect.append(custom);
    if (keep && [...catalogSelect.options].some((o) => o.value === keep)) catalogSelect.value = keep;
  }

  function renderRoomTypes() {
    const sel = $('roomType');
    sel.innerHTML = '';
    for (const r of roomTypes) {
      const o = document.createElement('option');
      o.value = r.id;
      o.textContent = nameOf(r.name);
      sel.append(o);
    }
    sel.value = state.roomType;
  }

  function fillAddForm() {
    const c = catalog.find((x) => x.id === catalogSelect.value);
    const f = addForm.elements;
    if (c) {
      f.name.value = nameOf(c.name);
      f.w.value = c.w; f.l.value = c.l; f.h.value = c.h;
    } else {
      f.name.value = '';
      f.w.value = ''; f.l.value = ''; f.h.value = '';
      f.name.focus();
    }
  }

  function renderList() {
    const ul = $('itemList');
    ul.innerHTML = '';
    if (!state.items.length) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = t('empty');
      li.style.cursor = 'default';
      ul.append(li);
      return;
    }
    for (const it of state.items) {
      const li = document.createElement('li');
      const probs = state.problems.get(it.uid);
      if (it.uid === state.selectedUid) li.classList.add('selected');
      if (probs) li.classList.add('bad');

      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = it.color;
      const title = document.createElement('span');
      title.className = 'title';
      const fp = Geometry.footprint(it);
      title.textContent = `${label(it)} — ${it.w}×${it.l}×${it.h} ${t('cm')} · x ${fp.x}, y ${fp.y}${it.rot ? ` · ${it.rot}°` : ''}`;
      li.append(sw, title);

      const actions = [
        ['↻', 'rotate', () => rotateItem(it)],
        [t('findPlace'), null, () => findPlaceFor(it)],
        ['✕', 'remove', () => removeItem(it)],
      ];
      for (const [text, tip, fn] of actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ghost small';
        b.textContent = text;
        if (tip) b.title = t(tip);
        b.addEventListener('click', (e) => { e.stopPropagation(); select(it.uid); fn(); });
        li.append(b);
      }
      if (probs) {
        const p = document.createElement('div');
        p.className = 'problems';
        p.textContent = problemsText(probs);
        li.append(p);
      }
      li.addEventListener('click', () => select(it.uid));
      ul.append(li);
    }
  }

  function renderSelected() {
    const it = selected();
    $('selectedCard').hidden = !it;
    if (!it) return;
    const f = editForm.elements;
    // do not overwrite what the user is typing
    if (editForm.contains(document.activeElement)) return;
    f.name.value = label(it);
    f.w.value = it.w; f.l.value = it.l; f.h.value = it.h;
    f.rot.value = String(it.rot || 0);
  }

  // ---------- windows panel ----------

  const WIN_FIELDS = ['offset', 'width', 'height', 'sill'];

  function buildWindowRow(win) {
    const row = document.createElement('div');
    row.className = 'winRow';
    row.dataset.id = win.id;

    const head = document.createElement('div');
    head.className = 'winHead';
    const title = document.createElement('strong');
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'ghost small';
    del.textContent = '✕';
    del.dataset.i18nTitle = 'remove';
    del.title = t('remove');
    del.addEventListener('click', (e) => { e.stopPropagation(); removeWindow(win.id); });
    head.append(title, del);

    const grid = document.createElement('div');
    grid.className = 'winGrid';
    const wallLabel = document.createElement('label');
    const wallSpan = document.createElement('span');
    const wallSel = document.createElement('select');
    wallSel.name = 'wall';
    for (const w of Geometry.WALLS) {
      const o = document.createElement('option');
      o.value = w;
      wallSel.append(o);
    }
    wallLabel.append(wallSpan, wallSel);
    grid.append(wallLabel);
    for (const key of WIN_FIELDS) {
      const lab = document.createElement('label');
      const span = document.createElement('span');
      const input = document.createElement('input');
      input.type = 'number';
      input.name = key;
      input.min = key === 'sill' || key === 'offset' ? '0' : String(Geometry.MIN_WINDOW);
      input.max = String(MAX_CM);
      input.step = '1';
      lab.append(span, input);
      grid.append(lab);
    }
    const probs = document.createElement('div');
    probs.className = 'problems';
    row.append(head, grid, probs);

    row.addEventListener('change', () => applyWindowRow(row));
    row.addEventListener('focusin', () => selectWindow(win.id, false));
    row.addEventListener('click', () => selectWindow(win.id, false));
    return row;
  }

  // Fills a row with the window's values and current texts (skips the field being edited).
  function fillWindowRow(row, win, n) {
    row.classList.toggle('selected', win.id === state.selectedWindowId);
    const probs = state.windowProblems.get(win.id) || [];
    row.classList.toggle('bad', probs.length > 0);
    row.querySelector('strong').textContent = t('window.n', { n });
    const spans = row.querySelectorAll('label span');
    spans[0].textContent = t('window.wall');
    WIN_FIELDS.forEach((k, i) => { spans[i + 1].textContent = t('window.' + k); });
    const sel = row.querySelector('select');
    [...sel.options].forEach((o) => { o.textContent = t('wall.' + o.value); });
    if (document.activeElement !== sel) sel.value = win.wall;
    for (const k of WIN_FIELDS) {
      const input = row.querySelector(`input[name=${k}]`);
      if (document.activeElement !== input) input.value = win[k];
    }
    row.querySelector('.problems').textContent = problemsText(probs);
  }

  function renderWindows() {
    const box = $('windowList');
    const rows = [...box.querySelectorAll('.winRow')];
    const same = rows.length === state.windows.length && rows.every((r, i) => Number(r.dataset.id) === state.windows[i].id);
    if (!same) {
      // rebuild only when windows were added or removed, so typing is not interrupted
      box.innerHTML = '';
      for (const win of state.windows) box.append(buildWindowRow(win));
    }
    const fresh = [...box.querySelectorAll('.winRow')];
    state.windows.forEach((win, i) => fillWindowRow(fresh[i], win, i + 1));
    if (!state.windows.length) {
      box.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'muted small';
      p.textContent = t('window.none');
      box.append(p);
    }
  }

  function applyWindowRow(row) {
    const win = state.windows.find((w) => w.id === Number(row.dataset.id));
    if (!win) return;
    const next = { ...win, wall: row.querySelector('select').value };
    for (const k of WIN_FIELDS) {
      const raw = row.querySelector(`input[name=${k}]`).value.trim();
      const v = Number(raw);
      const min = k === 'sill' || k === 'offset' ? 0 : Geometry.MIN_WINDOW;
      if (raw === '' || !Number.isInteger(v) || v < min || v > MAX_CM) {
        say('error', () => t('err.win.size', { min: Geometry.MIN_WINDOW }));
        return renderWindows();
      }
      next[k] = v;
    }
    // switching walls: keep the window on the new wall
    if (next.wall !== win.wall) {
      next.offset = Math.min(next.offset, Math.max(0, Geometry.wallLength(state.room, next.wall) - next.width));
    }
    const probs = Geometry.checkWindow(next, state.room, state.windows);
    if (probs.length) {
      update();
      return say('error', () => t('err.win.item', { n: windowNumber(win.id), reasons: problemsText(probs) }));
    }
    Object.assign(win, next);
    update();
    say('ok', () => t('ok.window', { n: windowNumber(win.id) }));
  }

  function selectWindow(id, redraw = true) {
    if (state.selectedWindowId === id && state.selectedUid === null) return;
    state.selectedWindowId = id;
    state.selectedUid = null;
    if (redraw) update();
    else {
      renderList();
      renderSelected();
      document.querySelectorAll('#windowList .winRow').forEach((r) => {
        r.classList.toggle('selected', Number(r.dataset.id) === id);
      });
      planner.draw();
    }
  }

  function addWindow() {
    const room = state.room;
    const width = Math.min(120, room.w, room.l);
    const height = Math.max(Geometry.MIN_WINDOW, Math.min(140, room.h - 95));
    const sill = Math.max(0, Math.min(85, room.h - height - 10));
    for (const wall of Geometry.WALLS) {
      const len = Geometry.wallLength(room, wall);
      // try the middle of the wall first, then everything from the corner
      const tries = [Math.round((len - width) / 2)];
      for (let o = 0; o + width <= len; o += 10) tries.push(o);
      for (const offset of tries) {
        const win = { id: nextWinId, wall, offset, width, height, sill };
        if (Geometry.checkWindow(win, room, state.windows).length) continue;
        nextWinId++;
        state.windows.push(win);
        state.selectedWindowId = win.id;
        state.selectedUid = null;
        update();
        return say('ok', () => t('ok.windowAdded', { n: windowNumber(win.id) }));
      }
    }
    say('error', () => t('err.win.noPlace'));
  }

  function removeWindow(id) {
    state.windows = state.windows.filter((w) => w.id !== id);
    if (state.selectedWindowId === id) state.selectedWindowId = null;
    update();
    say(null);
  }

  function moveWindowBy(win, d) {
    const next = { ...win, offset: win.offset + d };
    const probs = Geometry.checkWindow(next, state.room, state.windows);
    if (probs.length) return say('error', () => t('err.win.item', { n: windowNumber(win.id), reasons: problemsText(probs) }));
    win.offset = next.offset;
    update();
  }

  // ---------- actions ----------

  function select(uid) {
    if (state.selectedUid === uid && state.selectedWindowId === null) return;
    state.selectedUid = uid;
    state.selectedWindowId = null;
    const ae = document.activeElement;
    if (ae && editForm.contains(ae)) ae.blur();
    update();
  }

  function addItem() {
    const sizes = readSizes(addForm);
    const name = addForm.elements.name.value.trim();
    if (!sizes) return say('error', () => t('err.size'));
    if (!name) return say('error', () => t('err.name'));

    const c = catalog.find((x) => x.id === catalogSelect.value);
    // keep both translations while the user has not renamed a catalogue item
    const itemName = c && name === nameOf(c.name) && sizes.w === c.w && sizes.l === c.l && sizes.h === c.h ? c.name : name;
    const item = {
      uid: nextUid++,
      kind: c ? c.model || c.id : 'custom', // which 3D model to build
      place: c ? c.place || 'corner' : 'corner', // where "find a place" prefers to put it
      name: itemName,
      ...sizes,
      x: 0, y: 0, rot: 0,
      color: c ? c.color : CUSTOM_COLORS[(nextUid - 2) % CUSTOM_COLORS.length],
    };
    const res = Geometry.findPlace(item, state.room, state.items, item.place);
    if (!res.ok) return say('error', () => noPlaceText(item, res.reason));

    Object.assign(item, { x: res.x, y: res.y, rot: res.rot });
    faceTable(item);
    remember(item);
    state.items.push(item);
    state.selectedUid = item.uid;
    update();
    say('ok', () => t('ok.placed', { name: label(item) }));
  }

  // Turns by one step of 90° clockwise, or straight to `rot` (0, 90, 180 or 270).
  function rotateItem(item, rot) {
    if (rot === item.rot) return;
    let next = Geometry.rotated(item, rot);
    // Turning around the centre next to a wall would push the item through it:
    // slide it back inside the room, then check as usual.
    const fp = Geometry.footprint(item, next.rot, next.x, next.y);
    if (fp.w <= state.room.w && fp.l <= state.room.l) {
      next = {
        ...next,
        x: Math.max(0, Math.min(next.x, state.room.w - fp.w)),
        y: Math.max(0, Math.min(next.y, state.room.l - fp.l)),
      };
    }
    const probs = placeProblems(Geometry.checkItem(item, state.room, state.items, next));
    if (probs.length) return say('error', () => t('err.rotate', { name: label(item), reasons: problemsText(probs) }));
    Object.assign(item, next);
    remember(item);
    update();
    summarize();
  }

  function moveBy(item, dx, dy) {
    const next = { x: item.x + dx, y: item.y + dy, rot: item.rot };
    const probs = placeProblems(Geometry.checkItem(item, state.room, state.items, next));
    if (probs.length) return say('error', () => t('err.item', { name: label(item), reasons: problemsText(probs) }));
    Object.assign(item, next);
    remember(item);
    update();
    summarize();
  }

  function findPlaceFor(item) {
    const res = Geometry.findPlace(item, state.room, state.items, item.place);
    if (!res.ok) {
      update();
      return say('error', () => noPlaceText(item, res.reason));
    }
    Object.assign(item, { x: res.x, y: res.y, rot: res.rot });
    remember(item);
    update();
    say('ok', () => t('ok.placed', { name: label(item) }));
  }

  function removeItem(item) {
    state.items = state.items.filter((i) => i !== item);
    if (state.selectedUid === item.uid) state.selectedUid = null;
    update();
    summarize();
  }

  const TABLE_KINDS = ['diningTable', 'coffeeTable', 'desk'];
  const FRONT = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] };

  /*
   * A chair should face its table (or the middle of the room): of the four turns
   * around its centre that still fit, take the one looking most towards it.
   */
  function faceTable(item) {
    if (item.kind !== 'chair') return;
    const fp = Geometry.footprint(item);
    const cx = fp.x + fp.w / 2, cy = fp.y + fp.l / 2;
    let tx = state.room.w / 2, ty = state.room.l / 2, best = Infinity;
    for (const o of state.items) {
      if (o === item || !TABLE_KINDS.includes(o.kind)) continue;
      const ofp = Geometry.footprint(o);
      const ox = ofp.x + ofp.w / 2, oy = ofp.y + ofp.l / 2;
      const d = Math.hypot(ox - cx, oy - cy);
      if (d < best) { best = d; tx = ox; ty = oy; }
    }
    const dot = (r) => FRONT[r][0] * (tx - cx) + FRONT[r][1] * (ty - cy);
    let pick = null;
    for (const r of Geometry.ROTATIONS) {
      const base = r === item.rot ? { x: item.x, y: item.y, rot: r } : Geometry.rotated(item, r);
      // after turning, it may need to back off a little from the table
      for (let back = 0; back <= 15; back++) {
        const next = { x: base.x - FRONT[r][0] * back, y: base.y - FRONT[r][1] * back, rot: r };
        if (Geometry.checkItem(item, state.room, state.items, next).length) continue;
        if (!pick || dot(r) > dot(pick.rot)) pick = next;
        break;
      }
    }
    if (pick) Object.assign(item, pick);
  }

  /*
   * Puts the basic furniture of the chosen room type into the room: wall pieces
   * first (big ones first), then tables and chairs towards the middle.
   */
  function addBasicSet() {
    const rt = roomTypeOf();
    if (!rt) return;
    if (state.items.length && !window.confirm(t('basicSet.confirm'))) return;
    state.items = [];
    state.selectedUid = null;
    const order = rt.basic
      .map((id) => catalog.find((c) => c.id === id))
      .filter(Boolean)
      .sort((a, b) => (a.place === 'center') - (b.place === 'center') || b.w * b.l - a.w * a.l);
    const missed = [];
    for (const c of order) {
      const item = {
        uid: nextUid++, kind: c.model || c.id, place: c.place || 'corner', name: c.name,
        w: c.w, l: c.l, h: c.h, x: 0, y: 0, rot: 0, color: c.color,
      };
      const res = Geometry.findPlace(item, state.room, state.items, item.place);
      if (!res.ok) { missed.push({ item, reason: res.reason }); continue; }
      Object.assign(item, { x: res.x, y: res.y, rot: res.rot });
      faceTable(item);
      remember(item);
      state.items.push(item);
    }
    update();
    const placed = order.length - missed.length;
    if (!missed.length) return say('ok', () => t('ok.basicSet', { n: placed, room: nameOf(rt.name) }));
    say('error', () => t('err.basicSet', { n: placed, total: order.length }) + ' '
      + missed.map((m) => noPlaceText(m.item, m.reason)).join(' '));
  }

  // After a change: show what is still wrong, or that everything fits.
  function summarize() {
    const bad = state.items.filter((i) => state.problems.has(i.uid));
    if (!state.items.length) return say(null);
    if (!bad.length) return say('ok', () => t('ok.allGood'));
    say('error', () => bad
      .map((i) => t('err.item', { name: label(i), reasons: problemsText(state.problems.get(i.uid)) }))
      .join('. '));
  }

  // ---------- planner ----------

  const planner = createPlanner($('plan'), {
    getState: () => state,
    label,
    onSelect: (uid) => select(uid),
    onDragMove(item) {
      const probs = Geometry.checkItem(item, state.room, state.items);
      if (probs.length) state.problems.set(item.uid, probs);
      else state.problems.delete(item.uid);
      if (probs.length) say('error', () => t('err.item', { name: label(item), reasons: problemsText(probs) }));
      else say(null);
      sync3d();
    },
    onDrop(item) {
      const probs = placeProblems(Geometry.checkItem(item, state.room, state.items));
      const moved = item.x !== item.lastValid.x || item.y !== item.lastValid.y;
      if (probs.length && moved) {
        Object.assign(item, item.lastValid);
        update();
        return say('error', () => t('err.dropReverted', { name: label(item), reasons: problemsText(probs) }));
      }
      if (!probs.length) remember(item);
      update();
      summarize();
    },
    onWindowSelect: (id) => selectWindow(id),
    onWindowDrag(win, offset) {
      // slide while the spot is allowed; at a corner or another window it just stops
      const len = Geometry.wallLength(state.room, win.wall);
      const next = { ...win, offset: Math.max(0, Math.min(offset, len - win.width)) };
      if (Geometry.checkWindow(next, state.room, state.windows).some((p) => p.type === 'winOverlap')) return;
      win.offset = next.offset;
      recheck();
      renderWindows();
      sync3d();
    },
    onWindowDrop(win) {
      update();
      say('ok', () => t('ok.window', { n: windowNumber(win.id) }));
    },
  });

  // ---------- events ----------

  roomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const sizes = readSizes(roomForm);
    if (!sizes) return say('error', () => t('err.size'));
    if (!applyUserHeight()) return;
    state.room = sizes;
    // windows follow the room: shift or shrink them to fit the new walls
    state.windows = state.windows.map((w) => Geometry.clampWindow(w, sizes));
    update();
    if (state.problems.size) summarize();
    else say('ok', () => t('ok.roomApplied'));
  });

  function setUserHeight(h) {
    state.userHeight = h;
    roomForm.elements.userHeight.value = h;
    try { localStorage.setItem('userHeight', String(h)); } catch { /* ignore */ }
  }

  function applyUserHeight() {
    const raw = roomForm.elements.userHeight.value.trim();
    const h = Number(raw);
    if (raw === '' || !Number.isInteger(h) || h < 50 || h > 250) {
      say('error', () => t('err.userHeight'));
      return false;
    }
    setUserHeight(h);
    return true;
  }

  roomForm.elements.userHeight.value = state.userHeight;
  roomForm.elements.userHeight.addEventListener('change', applyUserHeight);

  catalogSelect.addEventListener('change', fillAddForm);

  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    addItem();
  });

  editForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const it = selected();
    if (!it) return;
    const sizes = readSizes(editForm);
    const name = editForm.elements.name.value.trim();
    if (!sizes) return say('error', () => t('err.size'));
    if (!name) return say('error', () => t('err.name'));
    if (name !== label(it)) it.name = name;
    Object.assign(it, sizes);
    document.activeElement.blur();
    update();
    if (!placeProblems(state.problems.get(it.uid) || []).length) remember(it);
    summarize();
  });

  $('rotateBtn').addEventListener('click', () => { const it = selected(); if (it) rotateItem(it); });
  editForm.elements.rot.addEventListener('change', () => {
    const it = selected();
    if (!it) return;
    rotateItem(it, Number(editForm.elements.rot.value));
    editForm.elements.rot.value = String(it.rot); // back to the real angle if the turn was refused
  });
  $('addWindowBtn').addEventListener('click', addWindow);
  $('findBtn').addEventListener('click', () => { const it = selected(); if (it) findPlaceFor(it); });
  $('removeBtn').addEventListener('click', () => { const it = selected(); if (it) removeItem(it); });

  document.querySelectorAll('.viewSwitch button').forEach((b) => {
    b.addEventListener('click', () => setView(b.dataset.view));
  });
  $('basicSetBtn').addEventListener('click', addBasicSet);
  $('roomType').addEventListener('change', (e) => {
    state.roomType = e.target.value;
    renderCatalog();
    fillAddForm();
    update();
    say('ok', () => t('ok.roomType', { room: nameOf(roomTypeOf().name) }));
  });

  document.addEventListener('keydown', (e) => {
    if (Viewer3D.hasKeys()) return; // keys belong to the 3D view while it has focus
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (planner.isDragging()) return;
    const step = e.shiftKey ? 10 : 1;
    const win = selectedWindow();
    if (win) {
      // a selected window moves along its wall
      const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
      const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
      if (back || fwd) moveWindowBy(win, back ? -step : step);
      else if (e.key === 'Delete') removeWindow(win.id);
      else return;
      e.preventDefault();
      return;
    }
    const it = selected();
    if (!it) return;
    const keys = {
      ArrowLeft: () => moveBy(it, -step, 0),
      ArrowRight: () => moveBy(it, step, 0),
      ArrowUp: () => moveBy(it, 0, -step),
      ArrowDown: () => moveBy(it, 0, step),
      Delete: () => removeItem(it),
    };
    if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') rotateItem(it);
    else if (keys[e.key]) keys[e.key]();
    else return;
    e.preventDefault();
  });

  $('langBtn').addEventListener('click', () => {
    I18n.setLang(I18n.lang === 'ru' ? 'en' : 'ru');
    const c = catalog.find((x) => x.id === catalogSelect.value);
    renderCatalog();
    renderRoomTypes();
    if (c) addForm.elements.name.value = nameOf(c.name);
    update();
    renderMessage();
    Viewer3D.refreshTexts();
  });

  orderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.items.length) return say('error', () => t('err.order.empty'));
    if (state.problems.size || state.windowProblems.size) return say('error', () => t('err.order.invalid'));
    const f = orderForm.elements;
    const name = f.name.value.trim();
    const phone = f.phone.value.trim();
    if (!name || !/^[\d\s+()\-]{5,30}$/.test(phone)) return say('error', () => t('err.order.contacts'));

    const btn = orderForm.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, phone,
          comment: f.comment.value.trim(),
          roomType: state.roomType,
          room: state.room,
          items: state.items.map((i) => ({ name: label(i), w: i.w, l: i.l, h: i.h, x: i.x, y: i.y, rot: i.rot })),
          windows: state.windows.map(({ wall, offset, width, height, sill }) => ({ wall, offset, width, height, sill })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || res.status);
      orderForm.reset();
      say('ok', () => t('ok.order', { id: data.id }));
    } catch {
      say('error', () => t('err.order.server'));
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- start ----------

  I18n.apply();
  update();
  setView(view);
  fetch('/api/catalog')
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((data) => {
      catalog = data.items;
      roomTypes = data.roomTypes;
      renderRoomTypes();
      renderCatalog();
      fillAddForm();
      update();
    })
    .catch(() => {
      renderCatalog();
      fillAddForm();
      say('error', () => t('err.catalog'));
    });
})();
