@echo off
chcp 65001 >nul
title 快餐店点餐系统
setlocal

cd /d "%~dp0server"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js
  echo 请先安装 Node.js 18.17 或更高版本：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo 首次启动，正在安装依赖，请稍候（约 1-3 分钟）...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络后重新双击本文件
    echo.
    pause
    exit /b 1
  )
)

if not exist .env (
  copy /y .env.example .env >nul
  echo 已生成 server\.env（默认配置，生产环境请修改 JWT_SECRET）
)

echo.
echo ============================================
echo   快餐店点餐系统启动中...
echo   浏览器地址：http://localhost:3000
echo   管理员账号：admin / admin123
echo   顾客账号：  guest / guest123
echo   关闭此窗口即停止服务
echo ============================================
echo.

start "" http://localhost:3000
call npm start

echo.
echo 服务已停止。
pause
