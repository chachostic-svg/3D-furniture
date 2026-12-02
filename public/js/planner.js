/*
 * Top-down room plan on Canvas: scaling, drawing, selecting and dragging.
 * The planner does not decide what is allowed — it reports to app.js through callbacks.
 *
 * opts: {
 *   getState(): { room, items, selectedUid, problems: Map<uid, problem[]>,
 *                 windows, selectedWindowId, windowProblems: Map<id, problem[]> },
 *   label(item): string,
 *   onSelect(uid|null), onDragMove(item), onDrop(item),
 *   onWindowSelect(id), onWindowDrag(win, offset), onWindowDrop(win)
 * }
 */
(function () {
  const PAD = 36;        // px around the room for size labels
  const GRID_CM = 50;    // grid step on the plan

  function createPlanner(canvas, opts) {
    const ctx = canvas.getContext('2d');
    let scale = 1, ox = 0, oy = 0, cssW = 0, cssH = 0;
    let drag = null;     // { item, dx, dy, pointerId }
    let frame = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      cssW = rect.width;
      cssH = rect.height;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function layout(room) {
      scale = Math.max(0.05, Math.min((cssW - PAD * 2) / room.w, (cssH - PAD * 2) / room.l));
      ox = (cssW - room.w * scale) / 2;
      oy = (cssH - room.l * scale) / 2;
    }

    const toCm = (px, py) => ({ x: (px - ox) / scale, y: (py - oy) / scale });

    function draw() {
      frame = 0;
      const state = opts.getState();
      const { room, items, selectedUid, problems } = state;
      ctx.clearRect(0, 0, cssW, cssH);
      layout(room);
      const rw = room.w * scale, rl = room.l * scale;

      // floor + grid
      ctx.fillStyle = '#fbfaf7';
      ctx.fillRect(ox, oy, rw, rl);
      ctx.strokeStyle = '#ece7de';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = GRID_CM; x < room.w; x += GRID_CM) {
        const px = Math.round(ox + x * scale) + 0.5;
        ctx.moveTo(px, oy); ctx.lineTo(px, oy + rl);
      }
      for (let y = GRID_CM; y < room.l; y += GRID_CM) {
        const py = Math.round(oy + y * scale) + 0.5;
        ctx.moveTo(ox, py); ctx.lineTo(ox + rw, py);
      }
      ctx.stroke();

      // walls
      ctx.strokeStyle = '#4a4339';
      ctx.lineWidth = 4;
      ctx.strokeRect(ox - 2, oy - 2, rw + 4, rl + 4);

      // windows on the walls
      for (const win of state.windows || []) drawWindow(win, room, win.id === state.selectedWindowId, (state.windowProblems.get(win.id) || []).length > 0);

      // room size labels
      ctx.fillStyle = '#7a756d';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(room.w + ' ' + I18n.t('cm'), ox + rw / 2, oy - 8);
      ctx.save();
      ctx.translate(ox - 10, oy + rl / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(room.l + ' ' + I18n.t('cm'), 0, 0);
      ctx.restore();

      // furniture; the selected one is drawn last so it stays on top
      const ordered = items.filter((i) => i.uid !== selectedUid);
      const sel = items.find((i) => i.uid === selectedUid);
      if (sel) ordered.push(sel);
      for (const item of ordered) drawItem(item, item.uid === selectedUid, (problems.get(item.uid) || []).length > 0);
    }

    function drawItem(item, selected, bad) {
      const fp = Geometry.footprint(item);
      const x = ox + fp.x * scale, y = oy + fp.y * scale;
      const w = fp.w * scale, h = fp.l * scale;

      ctx.globalAlpha = drag && drag.item === item ? 0.85 : 1;
      ctx.fillStyle = bad ? 'rgba(229, 57, 53, 0.45)' : item.color || '#cfc6b8';
      ctx.fillRect(x, y, w, h);
      ctx.lineWidth = bad || selected ? 3 : 1;
      ctx.strokeStyle = bad ? '#c62828' : selected ? '#8a5a2b' : 'rgba(0,0,0,0.45)';
      ctx.strokeRect(x, y, w, h);
      ctx.globalAlpha = 1;

      // "front" mark: a short line on the side the item faces
      // (0° — bottom, 90° — left, 180° — top, 270° — right; each step turns clockwise)
      drawFront(item, x, y, w, h, bad);

      // label, clipped to the item
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 2, y + 2, Math.max(0, w - 4), Math.max(0, h - 4));
      ctx.clip();
      ctx.fillStyle = bad ? '#7f1010' : '#24221f';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 12px system-ui, sans-serif';
      const cx = x + w / 2, cy = y + h / 2;
      const size = item.w + '×' + item.l + '×' + item.h;
      if (h > 34) {
        ctx.fillText(opts.label(item), cx, cy - 8);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(size, cx, cy + 8);
      } else {
        ctx.fillText(opts.label(item), cx, cy);
      }
      ctx.restore();
    }

    // Window segment on the plan, in px: from (x0,y0) to (x1,y1) along the wall line.
    function windowSegment(win, room) {
      const a = win.offset, b = win.offset + win.width;
      switch (win.wall) {
        case 'top': return { x0: ox + a * scale, y0: oy, x1: ox + b * scale, y1: oy, horizontal: true };
        case 'bottom': return { x0: ox + a * scale, y0: oy + room.l * scale, x1: ox + b * scale, y1: oy + room.l * scale, horizontal: true };
        case 'left': return { x0: ox, y0: oy + a * scale, x1: ox, y1: oy + b * scale, horizontal: false };
        default: return { x0: ox + room.w * scale, y0: oy + a * scale, x1: ox + room.w * scale, y1: oy + b * scale, horizontal: false };
      }
    }

    function drawWindow(win, room, selected, bad) {
      const s = windowSegment(win, room);
      const t = 10; // px, drawn wider than the wall line
      const rx = s.horizontal ? s.x0 : s.x0 - t / 2;
      const ry = s.horizontal ? s.y0 - t / 2 : s.y0;
      const rw = s.horizontal ? s.x1 - s.x0 : t;
      const rh = s.horizontal ? t : s.y1 - s.y0;
      ctx.fillStyle = bad ? '#ef9a9a' : '#cfe8fb';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.lineWidth = selected ? 2.5 : 1.5;
      ctx.strokeStyle = bad ? '#c62828' : selected ? '#8a5a2b' : '#4a7fa8';
      ctx.strokeRect(rx, ry, rw, rh);
      // glass line in the middle
      ctx.beginPath();
      ctx.moveTo(s.x0, s.y0);
      ctx.lineTo(s.x1, s.y1);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Window under the pointer: close to its wall line and within its span.
    function hitWindow(px, py) {
      const { room, windows } = opts.getState();
      if (!windows) return null;
      const near = 9;
      return windows.find((win) => {
        const s = windowSegment(win, room);
        if (s.horizontal) return Math.abs(py - s.y0) <= near && px >= s.x0 && px <= s.x1;
        return Math.abs(px - s.x0) <= near && py >= s.y0 && py <= s.y1;
      }) || null;
    }

    /*
     * Shows which way the item faces: a thick line along its front edge and an
     * arrow from the middle towards the front (0° — down, 90° — left, 180° — up, 270° — right).
     */
    function drawFront(item, x, y, w, h, bad) {
      const dir = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] }[item.rot || 0];
      const color = bad ? '#7f1010' : 'rgba(40, 32, 24, 0.75)';
      // front edge
      const inset = 2.5;
      let ax, ay, bx, by;
      if (dir[1] === 1) { ax = x + w * 0.15; bx = x + w * 0.85; ay = by = y + h - inset; }
      else if (dir[1] === -1) { ax = x + w * 0.15; bx = x + w * 0.85; ay = by = y + inset; }
      else if (dir[0] === -1) { ay = y + h * 0.15; by = y + h * 0.85; ax = bx = x + inset; }
      else { ay = y + h * 0.15; by = y + h * 0.85; ax = bx = x + w - inset; }
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.lineCap = 'butt';

      // arrow pointing out of the front, placed between the label and the front edge
      const size = Math.max(5, Math.min(10, Math.min(w, h) * 0.18));
      const cx = x + w / 2, cy = y + h / 2;
      const reach = (dir[0] ? w : h) / 2 - inset - 3;          // centre → front edge
      const tipX = cx + dir[0] * reach, tipY = cy + dir[1] * reach;
      const baseX = tipX - dir[0] * size * 1.3, baseY = tipY - dir[1] * size * 1.3;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX - dir[1] * size, baseY + dir[0] * size);
      ctx.lineTo(baseX + dir[1] * size, baseY - dir[0] * size);
      ctx.closePath();
      ctx.fill();
    }

    function requestDraw() {
      if (!frame) frame = requestAnimationFrame(draw);
    }

    function hit(px, py) {
      const { items, selectedUid } = opts.getState();
      const p = toCm(px, py);
      // the selected item is on top, check it first, then the rest from top to bottom
      const order = [...items].reverse();
      order.sort((a, b) => (b.uid === selectedUid) - (a.uid === selectedUid));
      return order.find((it) => {
        const fp = Geometry.footprint(it);
        return p.x >= fp.x && p.x <= fp.x + fp.w && p.y >= fp.y && p.y <= fp.y + fp.l;
      });
    }

    function localPoint(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const pt = localPoint(e);
      const cm = toCm(pt.x, pt.y);
      // windows sit on the walls; they are picked first when the pointer is on a wall
      const win = hitWindow(pt.x, pt.y);
      if (win) {
        opts.onWindowSelect(win.id);
        const along = win.wall === 'top' || win.wall === 'bottom' ? cm.x : cm.y;
        drag = { win, grab: along - win.offset, pointerId: e.pointerId };
      } else {
        const item = hit(pt.x, pt.y);
        opts.onSelect(item ? item.uid : null);
        if (!item) return;
        drag = { item, dx: cm.x - item.x, dy: cm.y - item.y, pointerId: e.pointerId };
      }
      try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      canvas.style.cursor = 'grabbing';
      e.preventDefault();
    });

    canvas.addEventListener('pointermove', (e) => {
      const pt = localPoint(e);
      if (!drag) {
        const w = hitWindow(pt.x, pt.y);
        canvas.style.cursor = w ? (w.wall === 'top' || w.wall === 'bottom' ? 'ew-resize' : 'ns-resize')
          : hit(pt.x, pt.y) ? 'grab' : 'default';
        return;
      }
      if (e.pointerId !== drag.pointerId) return;
      const cm = toCm(pt.x, pt.y);
      if (drag.win) {
        // a window slides only along its wall, in 1 cm steps
        const along = drag.win.wall === 'top' || drag.win.wall === 'bottom' ? cm.x : cm.y;
        const offset = Math.round(along - drag.grab);
        if (offset !== drag.win.offset) {
          opts.onWindowDrag(drag.win, offset);
          requestDraw();
        }
        return;
      }
      const nx = Math.round(cm.x - drag.dx);   // snap to 1 cm
      const ny = Math.round(cm.y - drag.dy);
      if (nx === drag.item.x && ny === drag.item.y) return;
      drag.item.x = nx;
      drag.item.y = ny;
      opts.onDragMove(drag.item);
      requestDraw();
    });

    function endDrag(e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const d = drag;
      drag = null;
      canvas.style.cursor = 'default';
      if (d.win) opts.onWindowDrop(d.win);
      else opts.onDrop(d.item);
      requestDraw();
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    new ResizeObserver(resize).observe(canvas);
    resize();

    return { draw: requestDraw, isDragging: () => !!drag };
  }

  window.createPlanner = createPlanner;
})();
