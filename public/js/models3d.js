/*
 * Furniture models made of boxes, sized to the item's real w × l × h.
 *
 * Local space of an item: x ∈ [0, w] (width), z ∈ [0, l] (depth), y ∈ [0, h] (height).
 * The FRONT of the item is the z = l side (the bottom edge on the plan at rotation 0,
 * marked with a short line there). Every part stays inside the item's box, so the
 * size checks on the plan stay true for the 3D model.
 *
 * build(kind, w, l, h, color, box) calls box(x0, y0, z0, x1, y1, z1, color) for each part.
 */
(function () {
  const WHITE = [0.95, 0.94, 0.91];
  const METAL = [0.62, 0.63, 0.66];
  const DARK = [0.28, 0.24, 0.21];
  const BOOKS = [
    [0.62, 0.22, 0.2], [0.2, 0.36, 0.55], [0.85, 0.7, 0.3], [0.27, 0.5, 0.35],
    [0.5, 0.3, 0.5], [0.9, 0.88, 0.82], [0.35, 0.3, 0.28], [0.75, 0.45, 0.25],
  ];

  const shade = (c, k) => c.map((v) => Math.max(0, Math.min(1, v * k)));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function legs(box, w, l, y1, size, inset, color) {
    const s = Math.min(size, w / 3, l / 3);
    box(inset, 0, inset, inset + s, y1, inset + s, color);
    box(w - inset - s, 0, inset, w - inset, y1, inset + s, color);
    box(inset, 0, l - inset - s, inset + s, y1, l - inset, color);
    box(w - inset - s, 0, l - inset - s, w - inset, y1, l - inset, color);
  }

  // Drawer fronts on the z1 face: fronts take z1-2 … z1-1, knobs z1-1 … z1.
  function drawers(box, x0, x1, y0, y1, z1, n, color) {
    const gap = 1;
    const dh = (y1 - y0 - gap * (n + 1)) / n;
    if (dh <= 2) return;
    const cx = (x0 + x1) / 2;
    const kw = Math.min(8, (x1 - x0) / 4);
    for (let i = 0; i < n; i++) {
      const y = y0 + gap + i * (dh + gap);
      box(x0 + gap, y, z1 - 2, x1 - gap, y + dh, z1 - 1, color);
      const ky = y + dh / 2;
      box(cx - kw / 2, ky - 1, z1 - 1, cx + kw / 2, ky + 1, z1, METAL);
    }
  }

  const models = {
    bed(w, l, h, c, box) {
      const legH = Math.min(8, h * 0.18);
      const frameTop = h * 0.55;
      const matTop = h * 0.85;
      const head = Math.min(6, l * 0.05);
      legs(box, w, l, legH, 6, 2, DARK);
      box(0, legH, head, w, frameTop, l, shade(c, 0.72));                // frame
      box(0, 0, 0, w, h, head, shade(c, 0.6));                            // headboard
      box(2, frameTop, head + 1, w - 2, matTop, l - 2, WHITE);            // mattress
      // blanket over the lower part of the mattress
      box(1, (frameTop + matTop) / 2, l * 0.4, w - 1, matTop + (h - matTop) * 0.35, l - 1, c);
      // pillows at the head
      const pz0 = head + 3, pz1 = head + 3 + Math.min(40, l * 0.18);
      if (w >= 110) {
        box(6, matTop, pz0, w / 2 - 3, h, pz1, WHITE);
        box(w / 2 + 3, matTop, pz0, w - 6, h, pz1, WHITE);
      } else {
        box(5, matTop, pz0, w - 5, h, pz1, WHITE);
      }
    },

    sofa(w, l, h, c, box) {
      const legH = Math.min(8, h * 0.1);
      const seatTop = h * 0.5;
      const arm = Math.min(22, w * 0.12);
      const backD = Math.min(25, l * 0.27);
      const frame = shade(c, 0.8);
      legs(box, w, l, legH, 4, 3, DARK);
      box(0, legH, 0, w, h, backD, shade(c, 0.88));                       // backrest
      box(0, legH, backD, arm, h * 0.72, l, frame);                       // left arm
      box(w - arm, legH, backD, w, h * 0.72, l, frame);                   // right arm
      box(arm, legH, backD, w - arm, seatTop - 10, l, frame);             // base
      const inner = w - 2 * arm;
      const n = inner > 150 ? 3 : inner > 70 ? 2 : 1;
      const cw = inner / n;
      for (let i = 0; i < n; i++) {
        const x0 = arm + i * cw + 0.5, x1 = arm + (i + 1) * cw - 0.5;
        box(x0, seatTop - 10, backD, x1, seatTop, l - 1, c);                    // seat cushion
        box(x0, seatTop, backD, x1, h - 6, backD + Math.min(14, l * 0.15), shade(c, 1.08)); // back cushion
      }
    },

    wardrobe(w, l, h, c, box) {
      const plinth = Math.min(8, h * 0.05);
      box(2, 0, 2, w - 2, plinth, l - 4, DARK);
      box(0, plinth, 0, w, h, l - 3, shade(c, 0.82));                     // body
      const n = w >= 150 ? 3 : w >= 70 ? 2 : 1;
      const dw = w / n;
      for (let i = 0; i < n; i++) {
        const x0 = i * dw + 0.5, x1 = (i + 1) * dw - 0.5;
        box(x0, plinth + 1, l - 3, x1, h - 1, l - 1, c);                  // door
        // handle on the edge closest to the middle
        const hx = (x0 + x1) / 2 < w / 2 ? x1 - 5 : x0 + 3;
        const hy = clamp(h * 0.5, plinth + 15, h - 15);
        box(hx, hy - 12, l - 1, hx + 2, hy + 12, l, METAL);
      }
    },

    desk(w, l, h, c, box) {
      const top = clamp(h * 0.05, 2, 4);
      box(0, h - top, 0, w, h, l, c);                                     // table top
      legs(box, w, l, h - top, 5, 2, shade(c, 0.55));
      box(6, h * 0.45, 3, w - 6, h - top, 5, shade(c, 0.8));              // back panel
      if (w >= 100 && l >= 40) {
        const x0 = w - 42, x1 = w - 4;
        box(x0, h * 0.3, 4, x1, h - top, l - 5, shade(c, 0.9));           // drawer unit
        drawers(box, x0, x1, h * 0.3, h - top, l - 3, 3, c);
      }
    },

    chair(w, l, h, c, box) {
      const seatH = Math.min(46, h * 0.5);
      const seatT = Math.min(4, seatH * 0.2);
      legs(box, w, l, seatH - seatT, 4, 1, shade(c, 0.55));
      box(0, seatH - seatT, 0, w, seatH, l, c);                            // seat
      box(2, seatH, 0, w - 2, h, Math.min(4, l * 0.1), shade(c, 0.9));     // back
    },

    nightstand(w, l, h, c, box) {
      const legH = Math.min(6, h * 0.1);
      legs(box, w, l, legH, 4, 2, DARK);
      box(0, legH, 0, w, h, l - 2, shade(c, 0.85));
      drawers(box, 0, w, legH, h - 2, l, h - legH > 45 ? 2 : 1, c);
    },

    dresser(w, l, h, c, box) {
      const legH = Math.min(8, h * 0.08);
      legs(box, w, l, legH, 5, 2, DARK);
      box(0, legH, 0, w, h, l - 2, shade(c, 0.85));
      drawers(box, 0, w, legH, h - 3, l, clamp(Math.round((h - legH) / 22), 1, 6), c);
    },

    shelf(w, l, h, c, box) {
      const t = Math.min(2, w / 10);
      const base = Math.min(6, h * 0.05);
      box(0, 0, 0, t, h, l, c);
      box(w - t, 0, 0, w, h, l, c);
      box(t, h - t, 0, w - t, h, l, c);
      box(t, 0, 0, w - t, base, l, shade(c, 0.8));
      box(t, base, 0, w - t, h - t, 1, shade(c, 0.85));                   // back panel
      const levels = Math.max(1, Math.round((h - base - t) / 35));
      const step = (h - base - t) / levels;
      let k = 0;
      for (let i = 0; i < levels; i++) {
        const y0 = base + i * step;
        if (i > 0) box(t, y0, 1, w - t, y0 + t, l, c);                     // shelf board
        const floor = i > 0 ? y0 + t : y0;
        const room = y0 + step - floor - 2;
        if (room < 6 || l < 8) continue;
        // a row of books, leaving a little space at the end
        let x = t + 1;
        while (true) {
          const bw = 3 + ((k * 7) % 4);
          const bh = Math.min(room, 16 + ((k * 5) % 10));
          if (x + bw > w - t - 6) break;
          box(x, floor, 2, x + bw, floor + bh, Math.min(l - 2, 24), BOOKS[k % BOOKS.length]);
          x += bw + 0.3;
          k++;
        }
      }
    },

    custom(w, l, h, c, box) {
      const plinth = Math.min(6, h * 0.06);
      const lid = Math.min(3, h * 0.05);
      box(2, 0, 2, w - 2, plinth, l - 2, DARK);
      box(0, plinth, 0, w, h - lid, l, c);
      box(0, h - lid, 0, w, h, l, shade(c, 0.78));
    },
  };

  function build(kind, w, l, h, color, box) {
    (models[kind] || models.custom)(w, l, h, color, box);
  }

  window.FurnitureModels = { build };
})();
