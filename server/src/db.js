'use strict';

const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_FILE = process.env.DB_FILE
  ? path.resolve(process.env.DB_FILE)
  : path.join(DATA_DIR, 'app.db');

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

/**
 * 打开数据库，统一封装成 better-sqlite3 风格的接口：
 *   db.exec(sql) / db.prepare(sql).get|all|run(...) / db.transaction(fn) / db.close()
 * 优先使用 better-sqlite3（Node 18+ 通用），不可用时回退到 Node 22+ 内置的 node:sqlite，
 * 这样既能在服务器上获得最佳性能，也不会因为原生模块编译失败而跑不起来。
 */
function openDatabase(file) {
  try {
    const Database = require('better-sqlite3');
    const raw = new Database(file);
    raw.pragma('journal_mode = WAL');
    raw.pragma('foreign_keys = ON');
    return {
      driver: 'better-sqlite3',
      exec: (sql) => raw.exec(sql),
      prepare: (sql) => raw.prepare(sql),
      transaction: (fn) => raw.transaction(fn),
      pragma: (p) => raw.pragma(p),
      close: () => raw.close(),
    };
  } catch (err) {
    let DatabaseSync;
    try {
      ({ DatabaseSync } = require('node:sqlite'));
    } catch (_) {
      throw new Error(
        '未找到可用的 SQLite 驱动：请执行 npm install 安装 better-sqlite3，或升级到 Node.js 22+ 使用内置 node:sqlite。'
      );
    }
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA journal_mode = WAL');
    raw.exec('PRAGMA foreign_keys = ON');
    return {
      driver: 'node:sqlite',
      exec: (sql) => raw.exec(sql),
      prepare: (sql) => {
        const stmt = raw.prepare(sql);
        return {
          get: (...args) => stmt.get(...args),
          all: (...args) => stmt.all(...args),
          run: (...args) => {
            const r = stmt.run(...args);
            return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
          },
        };
      },
      transaction: (fn) => (...args) => {
        raw.exec('BEGIN');
        try {
          const result = fn(...args);
          raw.exec('COMMIT');
          return result;
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      },
      pragma: (p) => raw.exec(`PRAGMA ${p}`),
      close: () => raw.close(),
    };
  }
}

const db = openDatabase(DB_FILE);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS menu_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  category    TEXT    NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  description TEXT    NOT NULL DEFAULT '',
  emoji       TEXT    NOT NULL DEFAULT '🍔',
  available   INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no    TEXT    NOT NULL UNIQUE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  type        TEXT    NOT NULL DEFAULT 'dine_in' CHECK (type IN ('dine_in','takeaway')),
  note        TEXT    NOT NULL DEFAULT '',
  total_cents INTEGER NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','preparing','ready','completed','cancelled')),
  created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id  INTEGER NOT NULL REFERENCES menu_items(id),
  name_snapshot TEXT    NOT NULL,
  price_cents   INTEGER NOT NULL,
  qty           INTEGER NOT NULL CHECK (qty > 0)
);

CREATE INDEX IF NOT EXISTS idx_orders_user   ON orders(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, id DESC);
CREATE INDEX IF NOT EXISTS idx_items_order   ON order_items(order_id);
`;

db.exec(SCHEMA);

const SEED_MENU = [
  ['香辣鸡腿堡', '汉堡', 1800, '整块鸡腿肉，微辣酥脆', '🍔', 1, 10],
  ['经典牛肉堡', '汉堡', 2200, '100% 牛肉饼 + 芝士 + 生菜', '🍔', 1, 20],
  ['双层芝士堡', '汉堡', 2600, '双层牛肉饼，双片芝士', '🧀', 1, 30],
  ['脆皮炸鸡（2块）', '炸物', 2400, '现炸脆皮，外酥里嫩', '🍗', 1, 40],
  ['黄金薯条（中）', '小食', 1000, '现炸薯条，附番茄酱', '🍟', 1, 50],
  ['洋葱圈（6个）', '小食', 1200, '酥脆洋葱圈', '🧅', 1, 60],
  ['劲爆鸡米花', '小食', 1400, '一口一个，椒盐味', '🍿', 1, 70],
  ['可乐（中杯）', '饮品', 800, '冰镇可口可乐', '🥤', 1, 80],
  ['柠檬红茶', '饮品', 900, '现泡红茶 + 鲜柠檬', '🍹', 1, 90],
  ['香草奶昔', '饮品', 1300, '浓郁香草口味', '🥛', 1, 100],
  ['超值单人餐', '套餐', 3900, '汉堡 + 炸鸡 + 薯条 + 可乐', '🍱', 1, 110],
  ['家庭分享桶', '套餐', 8900, '炸鸡 8 块 + 薯条 2 份 + 可乐 2 杯', '🪣', 1, 120],
  ['田园沙拉', '小食', 1100, '生菜、玉米、圣女果', '🥗', 1, 130],
  ['冰淇淋甜筒', '甜品', 600, '香草冰淇淋', '🍦', 1, 140],
];

function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (!userCount) {
    const insertUser = db.prepare(
      'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)'
    );
    insertUser.run('admin', bcrypt.hashSync('admin123', 10), 'admin');
    insertUser.run('guest', bcrypt.hashSync('guest123', 10), 'user');
  }

  const menuCount = db.prepare('SELECT COUNT(*) AS c FROM menu_items').get().c;
  if (!menuCount) {
    const insertItem = db.prepare(
      `INSERT INTO menu_items (name, category, price_cents, description, emoji, available, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const tx = db.transaction((rows) => rows.forEach((r) => insertItem.run(...r)));
    tx(SEED_MENU);
  }
}

seed();

module.exports = { db, DB_FILE };
