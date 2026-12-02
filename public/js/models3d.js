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

  // Kitchen base cabinet: plinth, body, doors with knobs, worktop.
  function kitchenBase(w, l, h, c, box) {
    const plinth = Math.min(10, h * 0.12);
    const top = Math.min(4, h * 0.05);
    box(2, 0, 2, w - 2, plinth, l - 5, DARK);
    box(0, plinth, 0, w, h - top, l - 2, shade(c, 0.88));
    const n = w >= 70 ? 2 : 1;
    const dw = w / n;
    for (let i = 0; i < n; i++) {
      const x0 = i * dw + 0.5, x1 = (i + 1) * dw - 0.5;
      box(x0, plinth + 1, l - 2, x1, h - top - 1, l - 1, c);
      const hx = n === 2 ? (i === 0 ? x1 - 5 : x0 + 3) : x1 - 6;
      box(hx, h - top - 14, l - 1, hx + 2, h - top - 4, l, METAL);
    }
    box(0, h - top, 0, w, h, l, [0.78, 0.76, 0.72]);                     // worktop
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

    // ----- kitchen -----
    fridge(w, l, h, c, box) {
      box(0, 0, 0, w, h, l - 2, shade(c, 0.92));
      const split = h * 0.62;
      box(1, 2, l - 2, w - 1, split - 0.5, l - 1, c);                    // fridge door
      box(1, split + 0.5, l - 2, w - 1, h - 1, l - 1, c);                // freezer door
      box(w - 7, split - 30, l - 1, w - 5, split - 6, l, METAL);
      box(w - 7, split + 6, l - 1, w - 5, split + 26, l, METAL);
    },

    stove(w, l, h, c, box) {
      box(0, 0, 0, w, h - 3, l - 1, c);
      box(1, h - 3, 1, w - 1, h - 1, l - 1, DARK);                       // hob
      const r = Math.min(9, w / 7);
      for (const [fx, fz] of [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]]) {
        box(w * fx - r, h - 1, l * fz - r, w * fx + r, h, l * fz + r, [0.18, 0.18, 0.19]); // burners
      }
      box(4, 8, l - 1, w - 4, h * 0.62, l, [0.2, 0.21, 0.23]);           // oven door glass
      box(6, h * 0.66, l - 1, w - 6, h * 0.66 + 2, l, METAL);            // handle
      for (let i = 0; i < 4; i++) {                                     // knobs
        const kx = w * (0.2 + i * 0.2);
        box(kx - 2, h * 0.8, l - 1, kx + 2, h * 0.8 + 4, l, DARK);
      }
    },

    counter(w, l, h, c, box) {
      kitchenBase(w, l, h, c, box);
    },

    sink(w, l, h, c, box) {
      kitchenBase(w, l, h, c, box);
      box(w * 0.15, h - 0.5, l * 0.22, w * 0.85, h, l * 0.8, METAL);      // basin
      box(w * 0.2, h - 0.2, l * 0.27, w * 0.8, h, l * 0.75, [0.42, 0.44, 0.47]);
      box(w / 2 - 2, h - 0.5, l * 0.05, w / 2 + 2, h, l * 0.2, METAL);    // tap (flat, stays in size)
    },

    diningTable(w, l, h, c, box) {
      const top = clamp(h * 0.05, 2, 4);
      box(0, h - top, 0, w, h, l, c);
      box(4, h - top - 8, 4, w - 4, h - top, 6, shade(c, 0.8));          // apron
      box(4, h - top - 8, l - 6, w - 4, h - top, l - 4, shade(c, 0.8));
      legs(box, w, l, h - top, 6, 4, shade(c, 0.7));
    },

    // ----- living room -----
    coffeeTable(w, l, h, c, box) {
      const top = clamp(h * 0.08, 2, 4);
      box(0, h - top, 0, w, h, l, c);
      legs(box, w, l, h - top, 4, 3, shade(c, 0.6));
      if (h > 30) box(4, h * 0.25, 4, w - 4, h * 0.25 + 2, l - 4, shade(c, 0.85)); // lower shelf
    },

    tvStand(w, l, h, c, box) {
      const legH = Math.min(6, h * 0.12);
      legs(box, w, l, legH, 4, 3, DARK);
      box(0, legH, 0, w, h, l - 2, shade(c, 0.9));
      const n = w >= 120 ? 3 : 2;
      const dw = w / n;
      for (let i = 0; i < n; i++) {
        const x0 = i * dw + 1, x1 = (i + 1) * dw - 1;
        if (i === Math.floor(n / 2)) {
          box(x0, legH + 2, l - 2, x1, h - 2, l - 1, [0.22, 0.22, 0.24]); // open shelf with a box
        } else {
          box(x0, legH + 2, l - 2, x1, h - 2, l - 1, c);
          box((x0 + x1) / 2 - 6, h - 8, l - 1, (x0 + x1) / 2 + 6, h - 6, l, METAL);
        }
      }
    },

    // ----- bathroom and toilet -----
    bathtub(w, l, h, c, box) {
      const t = Math.min(8, w / 8, l / 6);
      const inner = shade(c, 0.93);
      box(0, 0, 0, w, h * 0.35, l, c);                                   // bottom
      box(0, h * 0.35, 0, w, h, t, c);                                   // back rim
      box(0, h * 0.35, l - t, w, h, l, c);                               // front side
      box(0, h * 0.35, t, t * 1.6, h, l - t, c);                         // end with the tap
      box(w - t, h * 0.35, t, w, h, l - t, c);
      box(t * 1.6, h * 0.35, t, w - t, h * 0.35 + 1, l - t, inner);      // inside floor
      box(t * 0.3, h - 1, l / 2 - 3, t * 1.4, h, l / 2 + 3, METAL);      // tap
    },

    shower(w, l, h, c, box) {
      const tray = Math.min(14, h * 0.08);
      box(0, 0, 0, w, tray, l, c);
      box(0, tray, 0, w, h, 2, shade(c, 0.94));                          // back panel
      box(0, tray, 2, 2, h, l, shade(c, 0.94));                          // side panel
      const post = [0.75, 0.78, 0.82];
      box(w - 3, tray, l - 3, w, h, l, post);                            // glass frame posts
      box(w - 3, tray, 2, w, h, 5, post);
      box(2, tray, l - 3, 5, h, l, post);
      box(2, h - 3, l - 3, w, h, l, post);                               // top rails
      box(w - 3, h - 3, 2, w, h, l, post);
      box(w * 0.45, h - 30, 2, w * 0.55, h - 26, 14, METAL);              // shower head
    },

    washbasin(w, l, h, c, box) {
      const legH = Math.min(8, h * 0.1);
      box(2, 0, 2, w - 2, legH, l - 4, DARK);
      box(0, legH, 0, w, h - 6, l - 2, c);
      box(1, legH + 2, l - 2, w - 1, h - 8, l - 1, shade(c, 1.05));      // door
      box(w / 2 - 6, h - 14, l - 1, w / 2 + 6, h - 12, l, METAL);
      box(0, h - 6, 0, w, h - 1, l, WHITE);                              // countertop basin
      box(w * 0.18, h - 1, l * 0.3, w * 0.82, h, l * 0.85, shade(WHITE, 0.9));
      box(w / 2 - 2, h - 1, l * 0.08, w / 2 + 2, h, l * 0.26, METAL);    // tap
    },

    washer(w, l, h, c, box) {
      box(0, 0, 0, w, h, l - 1, c);
      box(1, h * 0.86, l - 1, w - 1, h - 1, l, shade(c, 0.9));           // control panel
      const s = Math.min(w * 0.62, h * 0.55);
      const cx = w / 2, cy = h * 0.45;
      box(cx - s / 2, cy - s / 2, l - 1, cx + s / 2, cy + s / 2, l, METAL);                       // door ring
      box(cx - s * 0.38, cy - s * 0.38, l - 1, cx + s * 0.38, cy + s * 0.38, l, [0.25, 0.3, 0.36]); // glass
    },

    toilet(w, l, h, c, box) {
      box(w * 0.22, 0, l * 0.35, w * 0.78, h * 0.42, l * 0.85, c);       // foot
      box(w * 0.04, h * 0.32, l * 0.3, w * 0.96, h * 0.5, l, c);         // bowl
      box(w * 0.06, h * 0.5, l * 0.32, w * 0.94, h * 0.53, l - 1, shade(c, 0.9)); // seat
      box(0, h * 0.5, 0, w, h, l * 0.28, c);                             // tank
      box(w / 2 - 3, h - 0.5, l * 0.08, w / 2 + 3, h, l * 0.2, METAL);    // flush button
    },

    // ----- balcony, hallway, kids -----
    plant(w, l, h, c, box) {
      const potH = Math.min(h * 0.32, 40);
      box(w * 0.15, 0, l * 0.15, w * 0.85, potH, l * 0.85, c);           // pot
      box(w * 0.18, potH - 2, l * 0.18, w * 0.82, potH, l * 0.82, [0.33, 0.24, 0.17]); // soil
      const greens = [[0.24, 0.52, 0.25], [0.3, 0.6, 0.28], [0.36, 0.66, 0.3]];
      const layers = 4;
      for (let i = 0; i < layers; i++) {
        const k = 1 - i * 0.18;
        const y0 = potH + ((h - potH) * i) / layers, y1 = potH + ((h - potH) * (i + 1)) / layers;
        box(w * (0.5 - 0.5 * k), y0, l * (0.5 - 0.5 * k), w * (0.5 + 0.5 * k), y1, l * (0.5 + 0.5 * k), greens[i % 3]);
      }
    },

    bench(w, l, h, c, box) {
      const seat = Math.min(6, h * 0.15);
      box(0, h - seat, 0, w, h, l, shade(c, 1.1));                        // cushion
      legs(box, w, l, h - seat, 4, 1, shade(c, 0.6));
      box(3, h * 0.3, 3, w - 3, h * 0.3 + 2, l - 3, c);                  // shoe shelf
    },

    chest(w, l, h, c, box) {
      box(0, 0, 0, w, h * 0.82, l, c);
      box(-0, h * 0.82, 0, w, h, l, shade(c, 0.8));                      // lid
      box(w / 2 - 6, h * 0.65, l - 0.1, w / 2 + 6, h * 0.75, l, METAL);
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
