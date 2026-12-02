# Git 与 GitHub 上传操作手册

本手册覆盖：**从本地文件夹 → 本地 git 仓库 → GitHub 远程仓库 → 服务器拉取部署** 的完整流程。
命令在 Linux / macOS 的终端、Windows 的 Git Bash 中完全一致（Windows CMD/PowerShell 用法见文末附注）。

---

## 0. 前置准备（只做一次）

### 0.1 安装 Git

```bash
# Ubuntu / Debian
sudo apt update && sudo apt install -y git

# CentOS / RHEL / Fedora
sudo dnf install -y git        # 老版本用 sudo yum install -y git

# macOS
brew install git

# Windows：下载 https://git-scm.com/download/win 一路下一步安装
```

验证：

```bash
git --version      # 应输出 git version 2.x.x
```

### 0.2 配置提交身份（必须，否则 commit 会报错）

```bash
git config --global user.name  "你的名字"
git config --global user.email "你的邮箱@example.com"
```

> 邮箱建议与 GitHub 账号一致，这样提交记录才会正确关联到你的头像。
> 检查是否已配置：`git config --global --list`

---

## 1. 本地仓库初始化

进入项目根目录（**就是包含 README.md 和 server/ 的那一层**）：

```bash
cd fastfood-order-system
```

### 1.1 初始化仓库

```bash
git init
git branch -M main          # 把默认分支名改成 main，与 GitHub 保持一致
```

### 1.2 确认忽略规则生效

项目已自带 `.gitignore`，会排除 `node_modules/`、`server/data/*.db`、`.env` 等不该上传的内容。先检查一遍：

```bash
git status
```

**预期结果**：只看到 `README.md`、`server/`、`web/`、`docs/`、`.gitignore` 这些，**不应出现 `node_modules`、`app.db`、`.env`**。
如果出现了，说明 `.gitignore` 没生效（通常是被别处的规则覆盖，或文件此前已被 git 跟踪），用 `git check-ignore -v server/data/app.db` 排查。

### 1.3 首次提交

```bash
git add .
git commit -m "feat: 快餐店点餐系统初始版本（前后端 + SQLite + JWT 认证）"
```

查看提交结果：

```bash
git log --oneline
```

---

## 2. 在 GitHub 上创建远程仓库

### 方式 A：网页创建（推荐新手）

1. 登录 <https://github.com>
2. 右上角 `+` → **New repository**
3. 填写：
   - **Repository name**：`fastfood-order-system`
   - **Description**：快餐店点餐系统（Node.js + Express + SQLite + JWT）
   - **Visibility**：Public（公开，适合课程/答辩展示）或 Private（私有）
   - **Initialize this repository with**：**三个选项全部不要勾选**
     （不要加 README、不要加 .gitignore、不要选 License —— 本地已经有了，勾了会导致推送冲突）
4. 点击 **Create repository**
5. 复制页面上的仓库地址，形如：
   - HTTPS：`https://github.com/<你的用户名>/fastfood-order-system.git`
   - SSH：`git@github.com:<你的用户名>/fastfood-order-system.git`

### 方式 B：命令行创建（需要 GitHub CLI）

```bash
# 安装 gh：Ubuntu 用 sudo apt install gh；macOS 用 brew install gh；Windows 用 winget install GitHub.cli
gh auth login                    # 按提示选择 GitHub.com → HTTPS → 浏览器授权
gh repo create fastfood-order-system --public --source=. --remote=origin --push
```

执行完这一步，代码就已经推送上去了，可直接跳到第 4 节。

---

## 3. 关联远程仓库并推送

### 3.1 添加远程地址

```bash
git remote add origin https://github.com/<你的用户名>/fastfood-order-system.git
git remote -v            # 确认 origin 已指向你的仓库
```

#### ⚠️ URL 格式只有这一种，格式错必然 push 失败

GitHub 地址的结构是 `https://github.com/{用户名}/{仓库名}.git`，**用户名是路径的一段，不是域名的一部分**：

| 写法 | 结果 | 说明 |
| --- | --- | --- |
| `https://github.com/zhangsan/my-app.git` | ✅ 正确 | |
| `https://github.com.zhangsan/my-app.git` | ❌ 错误 | 把用户名拼成了子域名，`.com` 后面必须是 `/` |
| `https://github.com/zhangsan` | ❌ 错误 | 少了仓库名 |
| `git remote add orign ...` | ❌ 错误 | 名字必须是 `origin`（拼错后 `git push origin` 找不到它） |

**最保险的做法**：在仓库网页点绿色的 **Code** 按钮 → 复制 HTTPS 地址 → 原样粘贴，不要手打。

地址写错了不用删仓库，直接改：

```bash
git remote set-url origin https://github.com/你的用户名/你的仓库名.git
git remote -v          # 复核，应输出 origin  +  正确地址（fetch 和 push 各一行）
```

### 3.2 选择认证方式

#### 方式一：HTTPS + 个人访问令牌（PAT）

GitHub 从 2021 年起**不再支持账号密码**，必须用 Personal Access Token。

1. GitHub 头像 → **Settings** → 左侧最下方 **Developer settings**
2. **Personal access tokens** → **Tokens (classic)** → **Generate new token (classic)**
3. Note 随便填，Expiration 选 30 天或 90 天，勾选 **repo** 权限
4. 生成后**立即复制**（页面关掉就再也看不到）
5. 推送时：
   - `Username`：你的 GitHub 用户名
   - `Password`：**粘贴刚才的 token**（不是登录密码）

想免输入，可让 git 记住凭证：

```bash
git config --global credential.helper store      # Linux（明文存于 ~/.git-credentials）
# macOS 用：git config --global credential.helper osxkeychain
# Windows 用：git config --global credential.helper manager
```

#### 方式二：SSH 密钥（推荐长期使用）

> 💡 **中国大陆网络优先选 SSH**：HTTPS 访问 GitHub 常被干扰，表现为 `curl` 超时、
> `git push` 报 `fatal: expected flush after ref listing` 或 `Failed to connect to github.com port 443`。
> 而 SSH 的 22 端口通常可用。遇到上述报错别再反复改 URL，直接换 SSH 即可。

```bash
# 1. 生成密钥（邮箱换成你的）
ssh-keygen -t ed25519 -C "你的邮箱@example.com"
# 一路回车即可（密码可留空）

# 2. 查看公钥并复制全部内容
cat ~/.ssh/id_ed25519.pub
```

3. 打开 GitHub → **Settings** → **SSH and GPG keys** → **New SSH key** → 粘贴 → 保存
4. 测试连接：

```bash
ssh -T git@github.com
# 首次会问 yes/no，输入 yes
# 成功提示：Hi <用户名>! You've successfully authenticated...
```

5. 远程地址改用 SSH：

```bash
git remote set-url origin git@github.com:<你的用户名>/fastfood-order-system.git
```

### 3.3 推送

```bash
git push -u origin main
```

`-u` 的作用是把本地 `main` 与远程 `origin/main` 绑定，之后直接 `git push` 即可。

推送成功会看到：

```
 * [new branch]      main -> main
branch 'main' set up to track 'origin/main'.
```

刷新 GitHub 页面，代码就上去了。

---

## 4. 验证与后续日常操作

### 4.1 确认上传内容正确

在 GitHub 页面上检查：

- ✅ 有 `server/`、`web/`、`README.md`
- ❌ 没有 `node_modules/`
- ❌ 没有 `server/data/app.db`
- ❌ 没有 `server/.env`（只有 `.env.example`）

### 4.2 日常修改后的提交三部曲

```bash
git status                    # 看改了什么
git add .                     # 暂存（或 git add 指定文件）
git commit -m "fix: 修复购物车数量为 0 时按钮未禁用的问题"
git push
```

### 4.3 提交信息规范（建议）

| 前缀 | 用途 | 例子 |
| --- | --- | --- |
| `feat:` | 新功能 | `feat: 增加订单状态看板` |
| `fix:` | 修 bug | `fix: 修复重复下单总价错误` |
| `docs:` | 文档 | `docs: 补充接口说明` |
| `refactor:` | 重构 | `refactor: 抽出订单服务层` |
| `chore:` | 杂项 | `chore: 升级依赖` |

### 4.4 常用查看命令

```bash
git log --oneline --graph      # 提交历史
git diff                       # 未暂存的改动
git remote -v                  # 远程地址
git branch -a                  # 本地与远程分支
```

---

## 5. 在 Linux 服务器上拉取并运行（部署）

```bash
# 1. 服务器安装 git 与 node（见 README）
# 2. 克隆代码
git clone https://github.com/<你的用户名>/fastfood-order-system.git
cd fastfood-order-system/server

# 3. 安装依赖（跳过开发依赖）
npm install --omit=dev

# 4. 配置环境变量
cp .env.example .env
vi .env          # 修改 JWT_SECRET 为随机字符串

# 5. 启动
npm start
# 或用守护进程
sudo npm i -g pm2
pm2 start src/server.js --name fastfood && pm2 save
```

后续更新代码：

```bash
cd fastfood-order-system
git pull
cd server && npm install --omit=dev
pm2 restart fastfood
```

---

## 6. 常见问题排查

### ⚠️ 先看这两条（Windows + 中文路径用户最容易踩）

#### A. `fatal: 'origin' does not appear to be a git repository`

完整报错：

```
fatal: 'origin' does not appear to be a git repository
fatal: could not read from remote repository.
```

三种原因，按顺序排查：

```bash
git remote -v
```

1. **远程名字拼错了**。如果输出是 `orgin` / `orign` / `oring` 之类，说明 `git remote add` 时打错了，git 里就没有叫 `origin` 的远程：

```bash
git remote remove orgin                                     # 删掉拼错的那个（换成你实际的名字）
git remote add origin https://github.com/用户名/仓库名.git     # 重新添加
```

2. **根本没添加过远程**（`git remote -v` 无任何输出）：

```bash
git remote add origin https://github.com/用户名/仓库名.git
```

3. **URL 格式写错**，例如 `https://github.com.用户名/仓库名.git`（用户名被写成了子域名）。见 3.1 的格式对照表，用 `set-url` 改正。

> 判断技巧：`git push origin main` 报 "does not appear to be a git repository"，说明 git **把 `origin` 当成了一个本地目录路径**去找，即远程名不存在。

#### B. Git Bash 里 `cd` 到中文路径失败

```
bash: cd: D:workbuddy缓存全栈开发测试fastfood-order-system: No such file or directory
bash: cd: too many arguments
```

- **原因 1：反斜杠被吃掉**。bash 中 `\` 是转义符，`cd D:\workbuddy\...` 里每个 `\` 都会消失，路径变成连在一起的 `D:workbuddy...`。
- **原因 2：行尾 `\` 是续行符**。`cd ...\` 回车后 bash 等待你继续输入，下一行 `git init` 就被当成了 `cd` 的第二个参数 → `too many arguments`。

**正确写法（三选一）**：

```bash
# ① 推荐：Git Bash 风格，D 盘写作 /d
cd /d/workbuddy缓存/全栈开发测试/fastfood-order-system

# ② 正斜杠 + 引号
cd "D:/workbuddy缓存/全栈开发测试/fastfood-order-system"

# ③ 用 Tab 补全，不用手打中文
cd /d/work          # 按 Tab 键自动补全
```

记住：**Git Bash 里路径用 `/`，绝不要用 `\`；路径结尾也不要加 `\`**。

---

### ① `remote: Support for password authentication was removed`

用了登录密码当凭证。改用 **Personal Access Token**（见 3.2 方式一）或 SSH。

### ② `! [rejected] main -> main (fetch first)`

远程仓库里有你本地没有的提交（通常是创建仓库时勾选了 README）。

```bash
# 保留远程内容，合并后重推
git pull --rebase origin main
git push -u origin main
```

### ③ `error: remote origin already exists`

```bash
git remote set-url origin <新的仓库地址>
```

### ④ 不小心把 `node_modules` 提交了

```bash
git rm -r --cached node_modules
git commit -m "chore: 移除误提交的 node_modules"
git push
```

> `.gitignore` 只对**未被跟踪**的文件生效，已提交过的文件必须先 `git rm --cached` 移出索引。

### ⑤ 不小心把 `.env` 或数据库文件传上去了

`.env` 里的密钥一旦公开就等于泄露，务必：

1. 立即在 GitHub 上更换/作废相关密钥（`JWT_SECRET` 等）
2. 从版本库移除：

```bash
git rm --cached server/.env
git commit -m "chore: 移除误提交的环境变量文件"
git push
```

3. 若历史提交里也有，需要用 `git filter-repo` 清理历史（或直接删除仓库重建）

### ⑥ `fatal: not a git repository`

当前目录不对，`cd` 到项目根目录（能看到 `.git` 的那一层）再执行。

### ⑦ 中文文件名显示为乱码 / 转义字符

```bash
git config --global core.quotepath false
```

### ⑧ Windows 换行符警告 `LF will be replaced by CRLF`

```bash
git config --global core.autocrlf true      # Windows 推荐
git config --global core.autocrlf input     # Linux / macOS 推荐
```

### ⑨ 推送大文件失败 `file is 105.00 MB; this exceeds GitHub's file size limit`

GitHub 单文件上限 100 MB。本项目不会出现（数据库与依赖均已忽略）。若确实需要，用 [Git LFS](https://git-lfs.com/)。

### ⑩ 想撤销还没推送的最近一次提交

```bash
git reset --soft HEAD~1     # 撤销提交，改动保留在工作区
```

---

## 附：Windows CMD / PowerShell 差异

命令本身相同，只是：

- 路径分隔符用 `\` 或 `/` 均可
- 查看公钥：`type %USERPROFILE%\.ssh\id_ed25519.pub`（CMD）
- 建议直接使用 **Git Bash**（安装 Git 时自带），命令与 Linux 完全一致

---

## 一页速查版

```bash
# 本地 → GitHub
git init
git branch -M main
git add .
git commit -m "feat: 初始化项目"
git remote add origin https://github.com/<用户名>/<仓库名>.git
git push -u origin main

# 之后每次更新
git add .
git commit -m "fix: 描述改动"
git push

# 服务器拉取更新
git pull && cd server && npm install --omit=dev && pm2 restart fastfood
```
