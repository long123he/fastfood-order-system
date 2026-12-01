'use strict';

require('dotenv').config();

const path = require('node:path');
const express = require('express');
const cors = require('cors');

const { router: authRouter } = require('./routes/auth.routes');
const { router: menuRouter } = require('./routes/menu.routes');
const { router: orderRouter } = require('./routes/orders.routes');
const { DB_FILE } = require('./db');

const app = express();

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '200kb' }));

// 简单访问日志
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api')) {
      console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
    }
  });
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString(), db: path.basename(DB_FILE) });
});

app.use('/api/auth', authRouter);
app.use('/api/menu', menuRouter);
app.use('/api/orders', orderRouter);

// 前端静态资源（同一端口提供，浏览器跨平台直接访问）
const WEB_DIR = path.resolve(__dirname, '..', '..', 'web');
app.use(express.static(WEB_DIR, { extensions: ['html'] }));

app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }));

// 未命中的页面回落到首页（SPA 路由友好）
app.get('*', (req, res) => res.sendFile(path.join(WEB_DIR, 'index.html')));

// 统一错误处理：不把堆栈泄露给客户端
app.use((err, req, res, next) => {
  console.error('[error]', err);
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: '请求体不是合法 JSON' });
  }
  res.status(500).json({ error: '服务器内部错误' });
});

module.exports = { app };
