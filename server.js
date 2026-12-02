const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const CATALOG_FILE = path.join(__dirname, 'catalog.json');
// On Vercel the project folder is read-only; only /tmp can be written, and it is
// wiped when the server instance is recycled, so orders there are not kept for long.
const ORDERS_FILE = process.env.VERCEL ? path.join('/tmp', 'orders.json') : path.join(__dirname, 'orders.json');
const MAX_CM = 3000;

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/catalog', (req, res) => {
  fs.readFile(CATALOG_FILE, 'utf8', (err, text) => {
    if (err) return res.status(500).json({ error: 'catalog_unavailable' });
    try {
      res.json(JSON.parse(text));
    } catch {
      res.status(500).json({ error: 'catalog_broken' });
    }
  });
});

const isSize = (v) => Number.isInteger(v) && v >= 1 && v <= MAX_CM;
const isStr = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function validateOrder(body) {
  if (!body || typeof body !== 'object') return 'bad_body';
  if (!isStr(body.name, 100)) return 'bad_name';
  if (!isStr(body.phone, 30) || !/^[\d\s+()\-]{5,30}$/.test(body.phone)) return 'bad_phone';
  if (body.comment != null && (typeof body.comment !== 'string' || body.comment.length > 1000)) return 'bad_comment';
  const r = body.room;
  if (!r || !isSize(r.w) || !isSize(r.l) || !isSize(r.h)) return 'bad_room';
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) return 'bad_items';
  for (const it of body.items) {
    if (!it || !isStr(it.name, 100)) return 'bad_items';
    if (!isSize(it.w) || !isSize(it.l) || !isSize(it.h)) return 'bad_items';
    if (!Number.isInteger(it.x) || !Number.isInteger(it.y)) return 'bad_items';
    if (![0, 90, 180, 270].includes(it.rot)) return 'bad_items';
  }
  if (body.roomType != null && (typeof body.roomType !== 'string' || !/^[a-z]{1,30}$/i.test(body.roomType))) return 'bad_room_type';
  if (body.windows != null) {
    if (!Array.isArray(body.windows) || body.windows.length > 20) return 'bad_windows';
    for (const w of body.windows) {
      if (!w || !['top', 'bottom', 'left', 'right'].includes(w.wall)) return 'bad_windows';
      if (!isSize(w.width) || !isSize(w.height)) return 'bad_windows';
      if (!Number.isInteger(w.offset) || w.offset < 0 || !Number.isInteger(w.sill) || w.sill < 0) return 'bad_windows';
    }
  }
  return null;
}

// Simple in-process queue so two requests never write the file at the same time.
let writeChain = Promise.resolve();

function appendOrder(order) {
  const job = writeChain.then(async () => {
    let orders = [];
    try {
      orders = JSON.parse(await fs.promises.readFile(ORDERS_FILE, 'utf8'));
      if (!Array.isArray(orders)) orders = [];
    } catch {
      orders = [];
    }
    orders.push(order);
    const tmp = ORDERS_FILE + '.tmp';
    await fs.promises.writeFile(tmp, JSON.stringify(orders, null, 2), 'utf8');
    await fs.promises.rename(tmp, ORDERS_FILE);
  });
  writeChain = job.catch(() => {}); // a failed write must not block the next ones
  return job;
}

app.post('/api/orders', async (req, res) => {
  const error = validateOrder(req.body);
  if (error) return res.status(400).json({ ok: false, error });
  const b = req.body;
  const order = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    createdAt: new Date().toISOString(),
    name: b.name.trim(),
    phone: b.phone.trim(),
    comment: (b.comment || '').trim(),
    roomType: b.roomType || null,
    room: { w: b.room.w, l: b.room.l, h: b.room.h },
    items: b.items.map((it) => ({ name: it.name.trim(), w: it.w, l: it.l, h: it.h, x: it.x, y: it.y, rot: it.rot })),
    windows: (b.windows || []).map((w) => ({ wall: w.wall, offset: w.offset, width: w.width, height: w.height, sill: w.sill })),
  };
  try {
    await appendOrder(order);
    res.json({ ok: true, id: order.id });
  } catch (e) {
    console.error('Failed to save order:', e);
    res.status(500).json({ ok: false, error: 'save_failed' });
  }
});

// `npm start` runs the server; Vercel imports the app and serves it itself.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Room planner: http://localhost:${PORT}`);
  });
}

module.exports = app;
