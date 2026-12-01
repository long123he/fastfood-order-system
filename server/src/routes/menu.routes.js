'use strict';

const express = require('express');
const { db } = require('../db');
const { authenticate, requireAdmin } = require('../auth');

const router = express.Router();

const toApi = (row) => ({
  id: row.id,
  name: row.name,
  category: row.category,
  priceCents: row.price_cents,
  description: row.description,
  emoji: row.emoji,
  available: Boolean(row.available),
});

// 菜单列表（公开，未登录也可浏览）
router.get('/', (req, res) => {
  const category = String(req.query.category ?? '').trim();
  const onlyAvailable = req.query.all !== '1';

  let sql = 'SELECT * FROM menu_items';
  const cond = [];
  const params = [];
  if (category) {
    cond.push('category = ?');
    params.push(category);
  }
  if (onlyAvailable) cond.push('available = 1');
  if (cond.length) sql += ` WHERE ${cond.join(' AND ')}`;
  sql += ' ORDER BY sort_order, id';

  const items = db.prepare(sql).all(...params).map(toApi);
  const categories = db
    .prepare('SELECT DISTINCT category FROM menu_items ORDER BY sort_order')
    .all()
    .map((r) => r.category);
  res.json({ items, categories });
});

// —— 以下为管理员维护接口 ——
router.post('/', authenticate, requireAdmin, (req, res) => {
  const { name, category, priceCents, description = '', emoji = '🍔', available = 1 } = req.body ?? {};
  if (!name || !category || !Number.isInteger(priceCents) || priceCents <= 0) {
    return res.status(400).json({ error: '菜品名称、分类、价格（正整数，单位分）必填' });
  }
  const info = db
    .prepare(
      `INSERT INTO menu_items (name, category, price_cents, description, emoji, available, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order),0)+10 FROM menu_items))`
    )
    .run(String(name).trim(), String(category).trim(), priceCents, String(description), String(emoji), available ? 1 : 0);
  res.status(201).json(toApi(db.prepare('SELECT * FROM menu_items WHERE id = ?').get(info.lastInsertRowid)));
});

router.patch('/:id', authenticate, requireAdmin, (req, res) => {
  const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: '菜品不存在' });

  const body = req.body ?? {};
  const next = {
    name: body.name ?? item.name,
    category: body.category ?? item.category,
    price_cents: body.priceCents ?? item.price_cents,
    description: body.description ?? item.description,
    emoji: body.emoji ?? item.emoji,
    available: body.available === undefined ? item.available : body.available ? 1 : 0,
  };
  if (!Number.isInteger(next.price_cents) || next.price_cents <= 0) {
    return res.status(400).json({ error: '价格必须为正整数（单位分）' });
  }
  db.prepare(
    'UPDATE menu_items SET name=?, category=?, price_cents=?, description=?, emoji=?, available=? WHERE id=?'
  ).run(next.name, next.category, next.price_cents, next.description, next.emoji, next.available, item.id);
  res.json(toApi(db.prepare('SELECT * FROM menu_items WHERE id = ?').get(item.id)));
});

router.delete('/:id', authenticate, requireAdmin, (req, res) => {
  const used = db.prepare('SELECT 1 FROM order_items WHERE menu_item_id = ? LIMIT 1').get(req.params.id);
  if (used) {
    // 有历史订单引用时只下架，不物理删除，保证订单可追溯
    db.prepare('UPDATE menu_items SET available = 0 WHERE id = ?').run(req.params.id);
    return res.json({ ok: true, softDeleted: true, message: '该菜品已被历史订单引用，已下架处理' });
  }
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(req.params.id);
  res.json({ ok: true, softDeleted: false });
});

module.exports = { router };
