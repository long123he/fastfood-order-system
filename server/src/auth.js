'use strict';

const jwt = require('jsonwebtoken');

const DEV_SECRET = 'dev-only-secret-change-me-in-production';
const JWT_SECRET = process.env.JWT_SECRET || DEV_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (JWT_SECRET === DEV_SECRET) {
  console.warn('[warn] 未设置 JWT_SECRET，正在使用开发默认密钥，生产环境必须配置 .env');
}

function signToken(user) {
  return jwt.sign({ sub: user.id, username: user.username, role: user.role }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

/** 解析 Bearer token，成功时挂载 req.user */
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return res.status(401).json({ error: '未登录' });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = { id: payload.sub, username: payload.username, role: payload.role };
    next();
  } catch (err) {
    const expired = err.name === 'TokenExpiredError';
    res.status(401).json({ error: expired ? '登录已过期，请重新登录' : '无效的登录凭证' });
  }
}

/** 需要管理员角色 */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: '需要管理员权限' });
  }
  next();
}

/** 极简内存限流：同一 IP 在窗口期内请求上限，防暴力破解 */
const buckets = new Map();
function rateLimit({ windowMs = 15 * 60 * 1000, max = 30 } = {}) {
  return (req, res, next) => {
    const key = `${req.ip}|${req.path}`;
    const now = Date.now();
    const rec = buckets.get(key);
    if (!rec || now > rec.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    rec.count += 1;
    if (rec.count > max) {
      const retry = Math.ceil((rec.resetAt - now) / 1000);
      res.set('Retry-After', String(retry));
      return res.status(429).json({ error: `请求过于频繁，请 ${retry} 秒后再试` });
    }
    next();
  };
}

module.exports = { signToken, authenticate, requireAdmin, rateLimit };
