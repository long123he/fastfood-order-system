# 快点点 · 快餐店点餐系统

一个可以直接跑起来的全栈点餐系统：顾客扫码/打开网页点餐下单，店员（管理员）在后台接单、推进状态、管理菜品。

- **前端**：原生 HTML + CSS + JavaScript（零构建），浏览器打开即用，Windows / macOS / Linux / 手机 / 平板通用
- **后端**：Node.js + Express，RESTful API，JWT 认证
- **数据库**：SQLite 单文件（零安装、零运维，备份就是复制一个文件）

> 数据库驱动做了自动适配：优先用 `better-sqlite3`（性能最好），如果这个原生模块在你的机器上编译失败，会自动回退到 Node 22+ 内置的 `node:sqlite`，服务照样能跑（启动日志会打印实际使用的驱动）。

---

## 一、功能清单

**顾客端**
- 注册 / 登录 / 退出（JWT，密码 bcrypt 哈希存储）
- 浏览菜单，按分类筛选，查看价格与描述
- 购物车增减改数量，选择堂食 / 外带，填写备注
- 提交订单（价格由服务端计算，前端改价无效）
- 查看我的订单、取消「待接单」状态的订单

**管理端**（`admin` 角色）
- 今日订单数、营业额、待接单数统计
- 订单看板：`待接单 → 制作中 → 待取餐 → 已完成` 状态推进（含非法流转拦截）
- 菜品管理：上架 / 下架 / 删除（有历史订单时自动转为下架，保证订单可追溯）

**工程层面**
- 参数化 SQL（防注入）、前端统一转义（防 XSS）、登录接口限流（防爆破）
- 下单使用数据库事务，订单与明细原子写入
- 金额统一以「分」为整数存储，避免浮点误差
- 统一错误处理，不向前端泄露堆栈
- 自带接口冒烟测试：`npm run smoke`

---

## 二、目录结构

```
fastfood-order-system/
├── server/                     # 后端
│   ├── src/
│   │   ├── app.js              # Express 应用（路由、静态托管、错误处理）
│   │   ├── server.js           # 启动入口
│   │   ├── db.js               # 数据库连接、建表、种子数据
│   │   ├── auth.js             # JWT 签发/校验、角色校验、限流
│   │   ├── routes/
│   │   │   ├── auth.routes.js  # /api/auth
│   │   │   ├── menu.routes.js  # /api/menu
│   │   │   └── orders.routes.js# /api/orders
│   │   └── scripts/
│   │       ├── reset-db.js     # 重置数据库
│   │       └── smoke-test.js   # 冒烟测试
│   ├── data/app.db             # SQLite 数据文件（自动生成，已 gitignore）
│   ├── .env.example            # 环境变量模板
│   └── package.json
├── web/                        # 前端（由后端同端口托管）
│   ├── index.html
│   └── assets/{styles.css, app.js}
├── docs/GIT_GUIDE.md           # Git / GitHub 上传图文步骤
├── start.bat                   # Windows 双击启动
├── start.sh                    # Linux / macOS / Git Bash 启动
├── .gitattributes              # 统一换行符（防止脚本在 Linux 出现 ^M）
├── .gitignore
└── README.md
```

> 前端不单独起服务，`server` 启动后直接托管 `web/` 目录，所以只需要一个端口、一条命令。

---

## 三、快速开始

### 前置条件

| 依赖 | 版本要求 | 检查命令 |
| --- | --- | --- |
| Node.js | ≥ 18.17（推荐 20 LTS 或 22） | `node -v` |
| npm | 随 Node 安装 | `npm -v` |

Linux 安装 Node（Ubuntu / Debian）：

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

### 1. 安装依赖

```bash
cd fastfood-order-system/server
npm install
```

### 2. 配置环境变量（可选，但生产必须）

```bash
cp .env.example .env
# 编辑 .env，把 JWT_SECRET 换成随机字符串：
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

未配置 `.env` 时使用开发默认密钥，服务仍可启动（终端会打印警告）。

### 3. 启动

**最简单的方式**：在项目根目录双击 `start.bat`（Windows）—— 自动装依赖、生成配置、启动服务并打开浏览器。
关闭那个黑色窗口 = 停止服务。

其他方式：

```bash
# Windows：双击 start.bat，或在 Git Bash 中
./start.sh

# Linux / macOS
./start.sh

# 手动启动（三平台通用）
cd server
npm install
npm start          # 生产/演示
npm run dev        # 开发模式，改文件自动重启
```

> ⚠️ **不要双击 `start.sh`**：Windows 默认不关联 `.sh` 文件，双击要么用记事本打开、要么窗口一闪而过。
> Windows 用户请双击 `start.bat`；`start.sh` 是给 Linux / macOS / Git Bash 用的。

看到下面的输出即成功：

```
  快餐店点餐系统已启动
  本机访问:  http://localhost:3000
  演示账号:  admin / admin123（管理员）  guest / guest123（顾客）
```

浏览器打开 <http://localhost:3000> 即可点餐。

### 4. 默认账号

| 账号 | 密码 | 角色 | 能做什么 |
| --- | --- | --- | --- |
| `admin` | `admin123` | 管理员 | 点餐 + 订单看板 + 菜品管理 |
| `guest` | `guest123` | 顾客 | 点餐、查看/取消自己的订单 |

> 首次启动会自动建表并写入 14 道菜品种子数据。想恢复初始状态：`npm run reset-db`（会删除所有订单数据）。

### 5. 局域网 / 手机访问

服务默认监听 `0.0.0.0`。查看本机 IP：

```bash
# Linux / macOS
ip addr | grep "inet "        # 或 ifconfig
# Windows
ipconfig
```

同一 Wi-Fi 下手机浏览器访问 `http://<你电脑的IP>:3000` 即可。
若打不开，检查防火墙是否放行 3000 端口：

```bash
sudo ufw allow 3000/tcp       # Ubuntu
sudo firewall-cmd --add-port=3000/tcp --permanent && sudo firewall-cmd --reload  # CentOS
```

---

## 四、接口一览

所有响应均为 JSON。除标注「公开」外，需要在请求头携带 `Authorization: Bearer <token>`。

### 认证 `/api/auth`

| 方法 | 路径 | 说明 | 权限 |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | 注册，body: `{username, password}` | 公开 |
| POST | `/api/auth/login` | 登录，返回 `{token, user}` | 公开 |
| GET | `/api/auth/me` | 当前登录用户 | 登录 |

### 菜单 `/api/menu`

| 方法 | 路径 | 说明 | 权限 |
| --- | --- | --- | --- |
| GET | `/api/menu?category=汉堡` | 菜单列表（含分类），`all=1` 可含下架菜品 | 公开 |
| POST | `/api/menu` | 新增菜品，body: `{name, category, priceCents, description, emoji}` | 管理员 |
| PATCH | `/api/menu/:id` | 修改菜品（含 `available` 上下架） | 管理员 |
| DELETE | `/api/menu/:id` | 删除菜品（被订单引用时自动改为下架） | 管理员 |

### 订单 `/api/orders`

| 方法 | 路径 | 说明 | 权限 |
| --- | --- | --- | --- |
| POST | `/api/orders` | 下单，body: `{items:[{menuItemId, qty}], type:'dine_in'\|'takeaway', note}` | 登录 |
| GET | `/api/orders/mine` | 我的订单（最近 50 条） | 登录 |
| POST | `/api/orders/:id/cancel` | 取消自己的待接单订单 | 登录 |
| GET | `/api/orders?status=pending` | 全部订单（管理员看板） | 管理员 |
| PATCH | `/api/orders/:id/status` | 推进状态，body: `{status}` | 管理员 |
| GET | `/api/orders/stats/today` | 今日订单数 / 营业额 / 待接单数 | 管理员 |

### 调用示例

```bash
# 登录拿 token
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"guest","password":"guest123"}'

# 下单（把 TOKEN 替换为上面返回的 token）
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"items":[{"menuItemId":1,"qty":2}],"type":"takeaway","note":"不要辣"}'
```

### 状态流转规则

```
pending(待接单) ──► preparing(制作中) ──► ready(待取餐) ──► completed(已完成)
      │                    │
      └────► cancelled(已取消) ◄────┘
```

- 顾客只能取消 `pending` 状态的订单
- 已取消 / 已完成的订单不可再变更

---

## 五、数据库设计

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `users` | `id, username(唯一), password_hash, role, created_at` | `role` 为 `user` 或 `admin` |
| `menu_items` | `id, name, category, price_cents, description, emoji, available, sort_order` | `price_cents` 单位：分 |
| `orders` | `id, order_no(唯一), user_id, type, note, total_cents, status, created_at, updated_at` | 订单主表 |
| `order_items` | `id, order_id, menu_item_id, name_snapshot, price_cents, qty` | 明细快照，菜品改名/改价不影响历史订单 |

外键已开启（`PRAGMA foreign_keys = ON`），删除订单时明细级联删除。`orders.user_id` 与 `order_items.order_id` 建了索引。

直接用 sqlite3 命令行查看数据：

```bash
sqlite3 server/data/app.db "SELECT order_no, status, total_cents FROM orders ORDER BY id DESC LIMIT 5;"
```

---

## 六、测试

```bash
cd server
npm run smoke
```

会用临时数据库启动一个随机端口实例，自动跑完「健康检查 → 注册/登录 → 下单 → 权限校验 → 状态流转 → 菜品管理」共 20 项断言，输出通过/失败数量，结束后清理临时库，不影响你的真实数据。

---

## 七、部署到 Linux 服务器（可选）

1. 上传代码或用 git 拉取到服务器，`cd server && npm install --omit=dev`
2. 配置 `.env`（务必改 `JWT_SECRET`）
3. 用进程守护工具常驻：

```bash
sudo npm i -g pm2
pm2 start src/server.js --name fastfood
pm2 save && pm2 startup     # 开机自启
```

4. 用 Nginx 反代（可选，便于绑定域名 / 80 端口）：

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

数据备份只需定时复制 `server/data/app.db`：

```bash
0 2 * * * cp /path/to/server/data/app.db /backup/app-$(date +\%F).db
```

---

## 八、常见问题

**Q：`npm install` 卡在 `better-sqlite3` 编译？**
A：该包优先下载预编译二进制，失败才本地编译。若长期卡住，改用 Node 20 LTS 或安装编译工具：

```bash
sudo apt install -y python3 make g++    # Ubuntu / Debian
sudo yum install -y gcc-c++ make python3 # CentOS
```

**Q：端口 3000 被占用？**
A：`PORT=4000 npm start` 换端口，或 `lsof -i:3000` / `sudo kill -9 <PID>` 结束占用进程。

**Q：忘记管理员密码？**
A：`npm run reset-db` 重置数据库（会清空订单），默认账号恢复为 `admin/admin123`。

**Q：前端页面是空白？**
A：确认是在 `http://localhost:3000` 访问（由后端托管），而不是直接双击 `web/index.html`（`file://` 下无法调用 API）。打开浏览器控制台看是否有报错。

**Q：想换 MySQL / PostgreSQL？**
A：数据访问集中在 `server/src/db.js`，把建表语句与 `prepare` 调用替换为对应驱动即可，路由层无需改动。

---

## 九、安全说明（生产必读）

- 默认账号密码仅用于演示，上线前请删除或修改
- 必须设置强随机 `JWT_SECRET`，泄露等于所有账号可被伪造
- 生产环境务必启用 HTTPS（Nginx + Let's Encrypt），否则 token 可能被中间人截获
- 当前登录限流为单机内存实现，多实例部署请换成 Redis 计数

---

## 十、许可

MIT License，可自由用于学习、课程设计与商业项目。
