'use strict';

/** 重置数据库：删除 app.db 并重新建表 + 写入种子数据 */
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_FILE = process.env.DB_FILE ? path.resolve(process.env.DB_FILE) : path.join(DATA_DIR, 'app.db');

for (const f of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) {
  if (fs.existsSync(f)) {
    fs.rmSync(f);
    console.log(`已删除 ${path.basename(f)}`);
  }
}

const { db } = require('../db');
const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
const items = db.prepare('SELECT COUNT(*) AS c FROM menu_items').get().c;
console.log(`重建完成：用户 ${users} 个，菜品 ${items} 个`);
console.log('演示账号：admin/admin123（管理员）、guest/guest123（顾客）');
db.close();
