'use strict';

/* ============ 全局状态 ============ */
const state = {
  token: localStorage.getItem('ff_token') || '',
  user: JSON.parse(localStorage.getItem('ff_user') || 'null'),
  menu: [],
  categories: [],
  cart: new Map(), // menuItemId -> qty
  activeCategory: '',
  orders: [],
  adminOrders: [],
  authMode: 'login',
};

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yuan = (cents) => `¥${(cents / 100).toFixed(2)}`;
const STATUS_CLASS = {
  pending: 'st-pending',
  preparing: 'st-preparing',
  ready: 'st-ready',
  completed: 'st-completed',
  cancelled: 'st-cancelled',
};
const STATUS_TEXT = {
  pending: '待接单',
  preparing: '制作中',
  ready: '待取餐',
  completed: '已完成',
  cancelled: '已取消',
};
const NEXT_ACTION = {
  pending: { label: '开始制作', to: 'preparing' },
  preparing: { label: '出餐完成', to: 'ready' },
  ready: { label: '确认取餐', to: 'completed' },
};

/* ============ 工具 ============ */
let toastTimer;
function toast(msg, isError = false) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = {};
  try {
    data = await res.json();
  } catch (_) {
    /* 忽略非 JSON 响应 */
  }
  if (!res.ok) {
    if (res.status === 401 && state.token) signOut();
    throw new Error(data.error || `请求失败（${res.status}）`);
  }
  return data;
}

/* ============ 登录态 ============ */
function applyAuthUI() {
  const loggedIn = Boolean(state.user && state.token);
  $('userChip').textContent = loggedIn
    ? `${state.user.username}${state.user.role === 'admin' ? ' · 管理员' : ''}`
    : '未登录';
  $('btnAuth').classList.toggle('hidden', loggedIn);
  $('btnLogout').classList.toggle('hidden', !loggedIn);
  $('navAdmin').classList.toggle('hidden', !loggedIn || state.user.role !== 'admin');
}

function saveAuth(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('ff_token', token);
  localStorage.setItem('ff_user', JSON.stringify(user));
  applyAuthUI();
}

function signOut() {
  state.token = '';
  state.user = null;
  localStorage.removeItem('ff_token');
  localStorage.removeItem('ff_user');
  state.cart.clear();
  applyAuthUI();
  renderCart();
  switchView('menu');
}

/* ============ 视图切换 ============ */
function switchView(view) {
  if (view === 'admin' && (!state.user || state.user.role !== 'admin')) view = 'menu';
  document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
  const target = $(`view-${view}`);
  if (target) target.classList.remove('hidden');
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'orders') loadMyOrders();
  if (view === 'admin') loadAdmin();
}

/* ============ 菜单 ============ */
function renderFilters() {
  const html = ['<button class="chip active" data-cat="">全部</button>']
    .concat(state.categories.map((c) => `<button class="chip" data-cat="${esc(c)}">${esc(c)}</button>`))
    .join('');
  $('categoryFilters').innerHTML = html;
  $('categoryFilters').querySelectorAll('.chip').forEach((chip) => {
    chip.onclick = () => {
      state.activeCategory = chip.dataset.cat;
      $('categoryFilters').querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderMenuGrid();
    };
  });
}

function renderMenuGrid() {
  const list = state.activeCategory
    ? state.menu.filter((m) => m.category === state.activeCategory)
    : state.menu;

  if (!list.length) {
    $('menuGrid').innerHTML = '<div class="empty" style="grid-column:1/-1">该分类暂无菜品</div>';
    return;
  }

  $('menuGrid').innerHTML = list
    .map(
      (m) => `
      <article class="card">
        <div class="card-emoji">${esc(m.emoji)}</div>
        <h3>${esc(m.name)}</h3>
        <p class="desc">${esc(m.description || '　')}</p>
        <div class="card-foot">
          <span class="price">${yuan(m.priceCents)}</span>
          <button class="add-btn" data-add="${m.id}" ${m.available ? '' : 'disabled'}>
            ${m.available ? '加入购物车' : '已售罄'}
          </button>
        </div>
      </article>`
    )
    .join('');
}

async function loadMenu() {
  const data = await api('/menu?all=1');
  state.menu = data.items;
  state.categories = [...new Set(data.items.map((i) => i.category))];
  renderFilters();
  renderMenuGrid();
}

/* ============ 购物车 ============ */
function cartLines() {
  const lines = [];
  for (const [id, qty] of state.cart) {
    const item = state.menu.find((m) => m.id === id);
    if (!item) continue;
    lines.push({ item, qty, subtotal: item.priceCents * qty });
  }
  return lines;
}

function cartTotal() {
  return cartLines().reduce((sum, l) => sum + l.subtotal, 0);
}

function renderCart() {
  const lines = cartLines();
  $('cartCount').textContent = lines.reduce((n, l) => n + l.qty, 0);

  if (!lines.length) {
    $('cartItems').innerHTML = '<div class="empty">购物车还是空的 🍟<br/>去挑几样吧</div>';
  } else {
    $('cartItems').innerHTML = lines
      .map(
        (l) => `
      <div class="cart-line">
        <div class="ce">${esc(l.item.emoji)}</div>
        <div class="info">
          <strong>${esc(l.item.name)}</strong>
          <span>${yuan(l.item.priceCents)} × ${l.qty} = ${yuan(l.subtotal)}</span>
        </div>
        <div class="qty">
          <button data-qty="-1" data-id="${l.item.id}">−</button>
          <span>${l.qty}</span>
          <button data-qty="1" data-id="${l.item.id}">＋</button>
        </div>
      </div>`
      )
      .join('');
  }
  $('cartTotal').textContent = yuan(cartTotal());
  $('btnSubmitOrder').disabled = !lines.length;
}

function addToCart(id) {
  const item = state.menu.find((m) => m.id === id);
  if (!item) return;
  const next = (state.cart.get(id) || 0) + 1;
  if (next > 99) return toast('单个菜品最多 99 份', true);
  state.cart.set(id, next);
  renderCart();
  toast(`已加入 ${item.name}`);
}

function changeQty(id, delta) {
  const next = (state.cart.get(id) || 0) + delta;
  if (next <= 0) state.cart.delete(id);
  else state.cart.set(id, Math.min(next, 99));
  renderCart();
}

/* ============ 下单 ============ */
async function submitOrder() {
  if (!state.user) {
    openAuth('login');
    return toast('请先登录后再下单', true);
  }
  const items = cartLines().map((l) => ({ menuItemId: l.item.id, qty: l.qty }));
  if (!items.length) return;

  const btn = $('btnSubmitOrder');
  btn.disabled = true;
  btn.textContent = '提交中…';
  try {
    const order = await api('/orders', {
      method: 'POST',
      body: { items, type: $('orderType').value, note: $('orderNote').value },
    });
    state.cart.clear();
    $('orderNote').value = '';
    renderCart();
    closeCart();
    toast(`下单成功！订单号 ${order.orderNo}`);
    switchView('orders');
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = '提交订单';
  }
}

/* ============ 我的订单 ============ */
function orderCardHtml(o, { admin = false } = {}) {
  const items = o.items
    .map(
      (i) =>
        `<div class="line"><span>${esc(i.name)} × ${i.qty}</span><span>${yuan(i.subtotalCents)}</span></div>`
    )
    .join('');

  const action = NEXT_ACTION[o.status];
  const canCancel = !admin && o.status === 'pending';
  const adminAction = admin && action ? `<button class="small-btn primary" data-advance="${o.id}" data-to="${action.to}">${action.label}</button>` : '';

  return `
    <article class="order">
      <div class="order-head">
        <span class="order-no">${esc(o.orderNo)}</span>
        <span class="status ${STATUS_CLASS[o.status] || ''}">${esc(o.statusText)}</span>
        <span class="pill-off">${o.type === 'takeaway' ? '外带' : '堂食'}</span>
        <span class="order-time">${esc(o.createdAt)}</span>
      </div>
      <div class="order-items">${items}</div>
      ${o.note ? `<div class="note">备注：${esc(o.note)}</div>` : ''}
      <div class="order-foot">
        ${adminAction}
        ${canCancel ? `<button class="small-btn danger" data-cancel="${o.id}">取消订单</button>` : ''}
        <span class="total">${yuan(o.totalCents)}</span>
      </div>
    </article>`;
}

async function loadMyOrders() {
  if (!state.user) {
    $('ordersList').innerHTML = '<div class="empty">请先登录查看订单</div>';
    return;
  }
  try {
    const data = await api('/orders/mine');
    state.orders = data.orders;
    $('ordersList').innerHTML = data.orders.length
      ? data.orders.map((o) => orderCardHtml(o)).join('')
      : '<div class="empty">还没有订单，去点一份吧 🍔</div>';
  } catch (err) {
    $('ordersList').innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

/* ============ 管理后台 ============ */
async function loadAdmin() {
  if (!state.user || state.user.role !== 'admin') return;
  try {
    const [stats, orders] = await Promise.all([api('/orders/stats/today'), api('/orders')]);
    state.adminOrders = orders.orders;

    $('adminStats').innerHTML = `
      <div class="stat"><span>今日订单</span><strong>${stats.orders}</strong></div>
      <div class="stat hi"><span>今日营业额</span><strong>${yuan(stats.revenueCents)}</strong></div>
      <div class="stat"><span>待接单</span><strong>${stats.pending}</strong></div>
      <div class="stat"><span>菜品数量</span><strong>${state.menu.length}</strong></div>`;

    $('adminOrders').innerHTML = orders.orders.length
      ? orders.orders.map((o) => orderCardHtml(o, { admin: true })).join('')
      : '<div class="empty">今天还没有订单</div>';

    renderAdminMenu();
  } catch (err) {
    toast(err.message, true);
  }
}

function renderAdminMenu() {
  $('adminMenu').innerHTML = state.menu
    .map(
      (m) => `
    <div class="admin-row">
      <span class="ce">${esc(m.emoji)}</span>
      <div class="info">
        <strong>${esc(m.name)}</strong>
        <span>${esc(m.category)} · ${yuan(m.priceCents)} ${m.available ? '' : '<span class="pill-off">已下架</span>'}</span>
      </div>
      <button class="small-btn" data-toggle="${m.id}" data-available="${m.available ? 0 : 1}">
        ${m.available ? '下架' : '上架'}
      </button>
      <button class="small-btn danger" data-del="${m.id}">删除</button>
    </div>`
    )
    .join('');
}

/* ============ 弹窗控制 ============ */
function openCart() {
  $('cartMask').classList.remove('hidden');
  $('cartDrawer').classList.add('open');
}
function closeCart() {
  $('cartMask').classList.add('hidden');
  $('cartDrawer').classList.remove('open');
}
function openAuth(mode = 'login') {
  state.authMode = mode;
  $('authTitle').textContent = mode === 'login' ? '登录' : '注册新账号';
  $('authSubmit').textContent = mode === 'login' ? '登录' : '注册并登录';
  $('authHint').textContent =
    mode === 'login'
      ? '演示账号：admin / admin123（管理员）或 guest / guest123'
      : '用户名 3-20 位，密码至少 6 位';
  document.querySelectorAll('[data-auth]').forEach((t) => t.classList.toggle('active', t.dataset.auth === mode));
  $('authMask').classList.remove('hidden');
  setTimeout(() => $('authUsername').focus(), 50);
}
function closeAuth() {
  $('authMask').classList.add('hidden');
  $('authForm').reset();
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const username = $('authUsername').value.trim();
  const password = $('authPassword').value;
  const btn = $('authSubmit');
  btn.disabled = true;
  try {
    const data = await api(`/auth/${state.authMode}`, { method: 'POST', body: { username, password } });
    saveAuth(data.token, data.user);
    closeAuth();
    toast(`欢迎，${data.user.username}`);
    if (data.user.role === 'admin') switchView('admin');
    else if (state.authMode === 'login') switchView('menu');
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

/* ============ 事件绑定 ============ */
document.addEventListener('click', async (e) => {
  const t = e.target;

  const navBtn = t.closest('.nav-btn');
  if (navBtn) return switchView(navBtn.dataset.view);

  const addBtn = t.closest('[data-add]');
  if (addBtn) return addToCart(Number(addBtn.dataset.add));

  const qbtn = t.closest('[data-qty]');
  if (qbtn) return changeQty(Number(qbtn.dataset.id), Number(qbtn.dataset.qty));

  const cancelBtn = t.closest('[data-cancel]');
  if (cancelBtn) {
    try {
      await api(`/orders/${cancelBtn.dataset.cancel}/cancel`, { method: 'POST' });
      toast('订单已取消');
      loadMyOrders();
    } catch (err) {
      toast(err.message, true);
    }
    return;
  }

  const advBtn = t.closest('[data-advance]');
  if (advBtn) {
    try {
      await api(`/orders/${advBtn.dataset.advance}/status`, {
        method: 'PATCH',
        body: { status: advBtn.dataset.to },
      });
      toast('状态已更新');
      loadAdmin();
    } catch (err) {
      toast(err.message, true);
    }
    return;
  }

  const toggleBtn = t.closest('[data-toggle]');
  if (toggleBtn) {
    try {
      await api(`/menu/${toggleBtn.dataset.toggle}`, {
        method: 'PATCH',
        body: { available: Number(toggleBtn.dataset.available) },
      });
      await loadMenu();
      loadAdmin();
      toast('已更新');
    } catch (err) {
      toast(err.message, true);
    }
    return;
  }

  const delBtn = t.closest('[data-del]');
  if (delBtn) {
    if (!confirm('确认删除该菜品？若已有历史订单将自动改为下架。')) return;
    try {
      const r = await api(`/menu/${delBtn.dataset.del}`, { method: 'DELETE' });
      await loadMenu();
      loadAdmin();
      toast(r.softDeleted ? '已下架（存在历史订单）' : '已删除');
    } catch (err) {
      toast(err.message, true);
    }
    return;
  }

  const tab = t.closest('[data-tab]');
  if (tab) {
    document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b === tab));
    $('adminOrders').classList.toggle('hidden', tab.dataset.tab !== 'orders');
    $('adminMenu').classList.toggle('hidden', tab.dataset.tab !== 'menu');
    return;
  }

  const authTab = t.closest('[data-auth]');
  if (authTab) return openAuth(authTab.dataset.auth);
});

$('btnCart').onclick = () => {
  if (!state.user) {
    openAuth('login');
    return toast('登录后即可下单', true);
  }
  openCart();
};
$('btnCloseCart').onclick = closeCart;
$('cartMask').onclick = closeCart;
$('btnSubmitOrder').onclick = submitOrder;
$('btnAuth').onclick = () => openAuth('login');
$('btnCloseAuth').onclick = closeAuth;
$('authMask').onclick = (e) => {
  if (e.target === $('authMask')) closeAuth();
};
$('authForm').onsubmit = handleAuthSubmit;
$('btnLogout').onclick = () => {
  signOut();
  toast('已退出登录');
};
$('btnRefreshOrders').onclick = loadMyOrders;
$('btnRefreshAdmin').onclick = loadAdmin;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeCart();
    closeAuth();
  }
});

/* ============ 启动 ============ */
(async function init() {
  applyAuthUI();
  renderCart();
  try {
    await loadMenu();
  } catch (err) {
    toast(`菜单加载失败：${err.message}`, true);
  }
  if (state.token) {
    try {
      const { user } = await api('/auth/me');
      state.user = user;
      localStorage.setItem('ff_user', JSON.stringify(user));
      applyAuthUI();
    } catch (_) {
      signOut();
    }
  }
})();
