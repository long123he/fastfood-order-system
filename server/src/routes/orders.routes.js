'use strict';

const express = require('express');
const { db } = require('../db');
const { authenticate, requireAdmin } = require('../auth');

const router = express.Router();

const STATUS_FLOW = {
  pending: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed'],
  completed: [],
  cancelled: [],
};
const STATUS_TEXT = {
  pending: '待接单',
  preparing: '制作中',
  ready: '待取餐',
  completed: '已完成',
  cancelled: '已取消',
};

function genOrderNo() {
  const d = new Date();
  const stamp =
    d.getFullYear().toString() +
    String(d.getMonth() + 1).padStart(2, '0') +
    String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `FF${stamp}${rand}`;
}

function loadOrder(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(orderId);
  return {
    id: order.id,
    orderNo: order.order_no,
    userId: order.user_id,
    type: order.type,
    note: order.note,
    totalCents: order.total_cents,
    status: order.status,
    statusText: STATUS_TEXT[order.status] ?? order.status,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    items: items.map((i) => ({
      menuItemId: i.menu_item_id,
      name: i.name_snapshot,
      priceCents: i.price_cents,
      qty: i.qty,
      subtotalCents: i.price_cents * i.qty,
    })),
  };
}

// 下单
router.post('/', authenticate, (req, res) => {
  const { items, type = 'dine_in', note = '' } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: '购物车为空' });
  }
  if (!['dine_in', 'takeaway'].includes(type)) {
    return res.status(400).json({ error: '取餐方式不合法' });
  }
  if (typeof note !== 'string' || note.length > 200) {
    return res.status(400).json({ error: '备注不能超过 200 字' });
  }

  // 合并重复菜品，并校验数量
  const merged = new Map();
  for (const raw of items) {
    const id = Number(raw?.menuItemId);
    const qty = Number(raw?.qty);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(qty) || qty <= 0 || qty > 99) {
      return res.status(400).json({ error: '商品或数量不合法（数量 1-99）' });
    }
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }

  const stmtItem = db.prepare('SELECT * FROM menu_items WHERE id = ? AND available = 1');
  const lines = [];
  let totalCents = 0;
  for (const [id, qty] of merged) {
    const menuItem = stmtItem.get(id);
    if (!menuItem) return res.status(400).json({ error: `菜品 ID ${id} 不存在或已下架` });
    if (qty > 99) return res.status(400).json({ error: '单个菜品数量不能超过 99' });
    totalCents += menuItem.price_cents * qty;
    lines.push({ menuItem, qty });
  }

  // 事务保证订单与明细原子写入
  const create = db.transaction(() => {
    let orderNo = genOrderNo();
    while (db.prepare('SELECT 1 FROM orders WHERE order_no = ?').get(orderNo)) {
      orderNo = genOrderNo();
    }
    const info = db
      .prepare(
        `INSERT INTO orders (order_no, user_id, type, note, total_cents, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .run(orderNo, req.user.id, type, note.trim(), totalCents);

    const insertLine = db.prepare(
      `INSERT INTO order_items (order_id, menu_item_id, name_snapshot, price_cents, qty)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const l of lines) {
      insertLine.run(info.lastInsertRowid, l.menuItem.id, l.menuItem.name, l.menuItem.price_cents, l.qty);
    }
    return info.lastInsertRowid;
  });

  const orderId = create();
  res.status(201).json(loadOrder(orderId));
});

// 我的订单
router.get('/mine', authenticate, (req, res) => {
  const rows = db
    .prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.user.id);
  res.json({ orders: rows.map((r) => loadOrder(r.id)) });
});

// 用户取消自己的待接单订单
router.post('/:id/cancel', authenticate, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (order.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权操作该订单' });
  }
  if (order.status !== 'pending') {
    return res.status(409).json({ error: '订单已开始制作，无法取消' });
  }
  db.prepare("UPDATE orders SET status='cancelled', updated_at=datetime('now','localtime') WHERE id=?").run(
    order.id
  );
  res.json(loadOrder(order.id));
});

// —— 管理员看板 ——
router.get('/', authenticate, requireAdmin, (req, res) => {
  const status = String(req.query.status ?? '');
  const sql = status
    ? 'SELECT id FROM orders WHERE status = ? ORDER BY id DESC LIMIT 100'
    : 'SELECT id FROM orders ORDER BY id DESC LIMIT 100';
  const rows = status ? db.prepare(sql).all(status) : db.prepare(sql).all();
  res.json({ orders: rows.map((r) => loadOrder(r.id)) });
});

router.patch('/:id/status', authenticate, requireAdmin, (req, res) => {
  const next = String(req.body?.status ?? '');
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (!STATUS_FLOW[order.status].includes(next)) {
    return res
      .status(409)
      .json({ error: `状态不能从 ${STATUS_TEXT[order.status]} 变更为 ${STATUS_TEXT[next] ?? next}` });
  }
  db.prepare("UPDATE orders SET status=?, updated_at=datetime('now','localtime') WHERE id=?").run(
    next,
    order.id
  );
  res.json(loadOrder(order.id));
});

router.get('/stats/today', authenticate, requireAdmin, (req, res) => {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS orders,
              COALESCE(SUM(total_cents),0) AS revenue,
              COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) AS pending
       FROM orders
       WHERE date(created_at) = date('now','localtime') AND status <> 'cancelled'`
    )
    .get();
  res.json({ orders: row.orders, revenueCents: row.revenue, pending: row.pending });
});

module.exports = { router, STATUS_TEXT };
