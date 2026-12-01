#!/usr/bin/env bash
# 一键启动脚本（Linux / macOS / Windows Git Bash）
set -e

cd "$(dirname "$0")/server"

if ! command -v node >/dev/null 2>&1; then
  echo "未检测到 Node.js，请先安装 Node.js 18.17+：https://nodejs.org/"
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "当前 Node.js 版本为 $(node -v)，请升级到 18.17 或更高版本"
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "首次启动，正在安装依赖..."
  npm install --no-audit --no-fund
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "已生成 server/.env（默认配置，生产环境请修改 JWT_SECRET）"
fi

echo "正在启动快餐店点餐系统..."
exec npm start
