'use strict';

/**
 * 接口冒烟测试：使用临时数据库启动服务，跑完核心业务流程后自动退出。
 * 运行：npm run smoke
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP_DB = path.join(os.tmpdir(), `ff-smoke-${Date.now()}.db`);
process.env.DB_FILE = TMP_DB;
process.env.JWT_SECRET = 'smoke-test-secret';

const { app } = require('../app');

let passed = 0;
let failed = 0;

function check(name, cond, extra = '') {
  if (cond) {
    passed += 1;
    console.log(`  ✅ ${name}`);
  } else {
    failed += 1;
    console.log(`  ❌ ${name} ${extra}`);
  }
}

async function main() {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const call = async (p, { method = 'GET', body, token } = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  console.log('\n[1] 健康检查与菜单');
  const health = await call('/health');
  check('GET /health 返回 ok', health.status === 200 && health.data.ok === true);

  const menu = await call('/menu');
  check('GET /menu 返回菜品', menu.status === 200 && menu.data.items.length > 0);
  const burger = menu.data.items[0];
  const drink = menu.data.items.find((i) => i.category === '饮品') || menu.data.items[1];

  console.log('\n[2] 用户认证');
  const uname = `tester_${Date.now().toString().slice(-6)}`;
  const reg = await call('/auth/register', { method: 'POST', body: { username: uname, password: 'pass1234' } });
  check('注册成功并返回 token', reg.status === 201 && !!reg.data.token);
  const userToken = reg.data.token;

  const dup = await call('/auth/register', { method: 'POST', body: { username: uname, password: 'pass1234' } });
  check('重复用户名返回 409', dup.status === 409);

  const weak = await call('/auth/register', { method: 'POST', body: { username: 'ab', password: '1' } });
  check('非法用户名/弱密码返回 400', weak.status === 400);

  const badLogin = await call('/auth/login', { method: 'POST', body: { username: uname, password: 'wrong' } });
  check('错误密码返回 401', badLogin.status === 401);

  const me = await call('/auth/me', { token: userToken });
  check('GET /auth/me 返回当前用户', me.status === 200 && me.data.user.username === uname);

  const noToken = await call('/auth/me');
  check('无 token 访问受保护接口返回 401', noToken.status === 401);

  console.log('\n[3] 下单流程');
  const expectTotal = burger.priceCents * 2 + drink.priceCents;
  const order = await call('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ menuItemId: burger.id, qty: 2 }, { menuItemId: drink.id, qty: 1 }], type: 'takeaway', note: '不要辣' },
  });
  check('下单成功', order.status === 201 && !!order.data.orderNo);
  check('总价由服务端计算正确', order.data.totalCents === expectTotal, `期望 ${expectTotal} 实际 ${order.data.totalCents}`);
  check('初始状态为 pending', order.data.status === 'pending');

  const empty = await call('/orders', { method: 'POST', token: userToken, body: { items: [] } });
  check('空购物车下单返回 400', empty.status === 400);

  const hugeQty = await call('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ menuItemId: burger.id, qty: 999 }] },
  });
  check('超量下单返回 400', hugeQty.status === 400);

  const mine = await call('/orders/mine', { token: userToken });
  check('我的订单包含刚创建的订单', mine.status === 200 && mine.data.orders.some((o) => o.id === order.data.id));

  console.log('\n[4] 权限与状态流转');
  const forbidden = await call('/orders', { token: userToken });
  check('普通用户访问管理员订单列表返回 403', forbidden.status === 403);

  const adminLogin = await call('/auth/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  check('管理员登录成功', adminLogin.status === 200 && adminLogin.data.user.role === 'admin');
  const adminToken = adminLogin.data.token;

  const stats = await call('/orders/stats/today', { token: adminToken });
  check('今日统计可读取', stats.status === 200 && stats.data.orders >= 1);

  const toPreparing = await call(`/orders/${order.data.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'preparing' },
  });
  check('管理员推进状态 pending -> preparing', toPreparing.status === 200 && toPreparing.data.status === 'preparing');

  const illegal = await call(`/orders/${order.data.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'pending' },
  });
  check('非法状态回退被拒绝 (409)', illegal.status === 409);

  const cancelAfter = await call(`/orders/${order.data.id}/cancel`, { method: 'POST', token: userToken });
  check('制作中订单无法取消 (409)', cancelAfter.status === 409);

  const otherUser = await call('/auth/register', {
    method: 'POST',
    body: { username: `other_${Date.now().toString().slice(-5)}`, password: 'pass1234' },
  });
  const otherToken = otherUser.data.token;
  const crossUser = await call(`/orders/${order.data.id}/cancel`, { method: 'POST', token: otherToken });
  check('越权取消他人订单被拒绝', crossUser.status === 403 || crossUser.status === 404);

  console.log('\n[5] 菜品管理');
  const off = await call(`/menu/${burger.id}`, { method: 'PATCH', token: adminToken, body: { available: 0 } });
  check('管理员下架菜品', off.status === 200 && off.data.available === false);

  const orderOff = await call('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ menuItemId: burger.id, qty: 1 }] },
  });
  check('下架菜品不可下单 (400)', orderOff.status === 400);

  const userPatch = await call(`/menu/${burger.id}`, { method: 'PATCH', token: userToken, body: { available: 1 } });
  check('普通用户不能改菜品 (403)', userPatch.status === 403);

  server.close();
  const { db } = require('../db');
  db.close();
  for (const f of [TMP_DB, `${TMP_DB}-wal`, `${TMP_DB}-shm`]) fs.existsSync(f) && fs.rmSync(f);

  console.log(`\n结果：通过 ${passed} 项，失败 ${failed} 项\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('冒烟测试异常：', err);
  process.exit(1);
});
