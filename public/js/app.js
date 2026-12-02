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
  };
  try {
    const h = Number(localStorage.getItem('userHeight'));
    if (Number.isInteger(h) && h >= 50 && h <= 250) state.userHeight = h;
  } catch { /* storage unavailable */ }
  let catalog = [];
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

  function recheck() {
    state.problems = new Map();
    for (const it of state.items) {
      const p = Geometry.checkItem(it, state.room, state.items);
      if (p.length) state.problems.set(it.uid, p);
    }
  }

  function remember(item) {
    item.lastValid = { x: item.x, y: item.y, rot: item.rot };
  }

  function update() {
    recheck();
    renderList();
    renderSelected();
    planner.draw();
  }

  // ---------- rendering of side panels ----------

  function renderCatalog() {
    const keep = catalogSelect.value;
    catalogSelect.innerHTML = '';
    for (const c of catalog) {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = `${nameOf(c.name)} — ${c.w}×${c.l}×${c.h}`;
      catalogSelect.append(o);
    }
    const custom = document.createElement('option');
    custom.value = 'custom';
    custom.textContent = t('custom');
    catalogSelect.append(custom);
    if (keep) catalogSelect.value = keep;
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
      title.textContent = `${label(it)} — ${it.w}×${it.l}×${it.h} ${t('cm')} · x ${fp.x}, y ${fp.y}${it.rot ? ' · 90°' : ''}`;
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
  }

  // ---------- actions ----------

  function select(uid) {
    if (state.selectedUid === uid) return;
    state.selectedUid = uid;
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
      kind: c ? c.id : 'custom', // which 3D model to build
      name: itemName,
      ...sizes,
      x: 0, y: 0, rot: 0,
      color: c ? c.color : CUSTOM_COLORS[(nextUid - 2) % CUSTOM_COLORS.length],
    };
    const res = Geometry.findPlace(item, state.room, state.items);
    if (!res.ok) return say('error', () => noPlaceText(item, res.reason));

    Object.assign(item, { x: res.x, y: res.y, rot: res.rot });
    remember(item);
    state.items.push(item);
    state.selectedUid = item.uid;
    update();
    say('ok', () => t('ok.placed', { name: label(item) }));
  }

  function rotateItem(item) {
    const next = Geometry.rotated(item);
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
    const res = Geometry.findPlace(item, state.room, state.items);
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
  });

  // ---------- events ----------

  roomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const sizes = readSizes(roomForm);
    if (!sizes) return say('error', () => t('err.size'));
    if (!applyUserHeight()) return;
    state.room = sizes;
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
  $('findBtn').addEventListener('click', () => { const it = selected(); if (it) findPlaceFor(it); });
  $('removeBtn').addEventListener('click', () => { const it = selected(); if (it) removeItem(it); });

  $('view3dBtn').addEventListener('click', () => {
    recheck();
    Viewer3D.open({
      room: state.room,
      items: state.items,
      problems: state.problems,
      userHeight: state.userHeight,
      onHeightChange: setUserHeight,
    });
  });

  document.addEventListener('keydown', (e) => {
    if (Viewer3D.isOpen()) return; // keys belong to the 3D walk
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const it = selected();
    if (!it || planner.isDragging()) return;
    const step = e.shiftKey ? 10 : 1;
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
    if (c) addForm.elements.name.value = nameOf(c.name);
    update();
    renderMessage();
  });

  orderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.items.length) return say('error', () => t('err.order.empty'));
    if (state.problems.size) return say('error', () => t('err.order.invalid'));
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
          room: state.room,
          items: state.items.map((i) => ({ name: label(i), w: i.w, l: i.l, h: i.h, x: i.x, y: i.y, rot: i.rot })),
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
  fetch('/api/catalog')
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((list) => {
      catalog = list;
      renderCatalog();
      fillAddForm();
    })
    .catch(() => {
      renderCatalog();
      fillAddForm();
      say('error', () => t('err.catalog'));
    });
})();
