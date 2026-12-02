/*
 * Top-down room plan on Canvas: scaling, drawing, selecting and dragging.
 * The planner does not decide what is allowed — it reports to app.js through callbacks.
 *
 * opts: {
 *   getState(): { room, items, selectedUid, problems: Map<uid, problem[]> },
 *   label(item): string,
 *   onSelect(uid|null), onDragMove(item), onDrop(item)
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
      const { room, items, selectedUid, problems } = opts.getState();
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

      // "front" mark: a short line on the side that was the bottom edge before rotation
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (item.rot === 90) { ctx.moveTo(x + 3, y + h * 0.3); ctx.lineTo(x + 3, y + h * 0.7); }
      else { ctx.moveTo(x + w * 0.3, y + h - 3); ctx.lineTo(x + w * 0.7, y + h - 3); }
      ctx.stroke();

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
      const item = hit(pt.x, pt.y);
      opts.onSelect(item ? item.uid : null);
      if (!item) return;
      const cm = toCm(pt.x, pt.y);
      drag = { item, dx: cm.x - item.x, dy: cm.y - item.y, pointerId: e.pointerId };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      canvas.style.cursor = 'grabbing';
      e.preventDefault();
    });

    canvas.addEventListener('pointermove', (e) => {
      const pt = localPoint(e);
      if (!drag) {
        canvas.style.cursor = hit(pt.x, pt.y) ? 'grab' : 'default';
        return;
      }
      if (e.pointerId !== drag.pointerId) return;
      const cm = toCm(pt.x, pt.y);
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
      const item = drag.item;
      drag = null;
      canvas.style.cursor = 'grab';
      opts.onDrop(item);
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
