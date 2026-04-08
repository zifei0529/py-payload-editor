@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

:: PY Payload Editor - GitHub仓库设置脚本 (Windows版本)
:: 帮助用户创建GitHub仓库并推送代码

echo.
echo ========================================
echo   PY Payload Editor - GitHub仓库设置
echo ========================================
echo.
echo 此脚本将帮助您创建GitHub仓库并推送代码
echo 以便使用自动更新功能
echo.

:: 检查git
where git >nul 2>nul
if errorlevel 1 (
    echo [错误] git未安装，请先安装git
    echo.
    echo 下载地址: https://git-scm.com/download/win
    pause
    exit /b 1
)

for /f "tokens=*" %%i in ('git --version') do set git_version=%%i
echo [成功] git已安装 (!git_version!)

:: 获取仓库名称
set default_repo=py-payload-editor
set /p repo_name="输入仓库名称 [!default_repo!]: "
if "!repo_name!"=="" set repo_name=!default_repo!

:: 获取GitHub用户名
set github_username=
for /f "tokens=*" %%i in ('git config github.user 2^>nul') do set github_username=%%i

if "!github_username!"=="" (
    set /p github_username="请输入GitHub用户名: "
)

if "!github_username!"=="" (
    echo [错误] 必须提供GitHub用户名
    pause
    exit /b 1
)

echo [信息] GitHub用户名: !github_username!

:: 选择可见性
echo.
echo 选择仓库可见性:
echo 1. 公开 (Public) - 所有人可见
echo 2. 私有 (Private) - 仅自己可见
echo.
set /p visibility_choice="请选择 (1/2): "

if "!visibility_choice!"=="2" (
    set visibility=private
) else (
    set visibility=public
)

echo.
echo 正在设置仓库...
echo.

:: 检查是否已配置远程仓库
git remote get-url origin >nul 2>nul
if not errorlevel 1 (
    for /f "tokens=*" %%i in ('git remote get-url origin') do set current_url=%%i
    echo [信息] 已配置远程仓库: !current_url!
    echo.
    set /p reconfirm="是否重新配置远程仓库？ (y/N): "
    
    if /i not "!reconfirm!"=="y" (
        echo 跳过远程仓库配置
        goto :push_code
    )
    
    git remote remove origin
    if errorlevel 1 (
        echo [错误] 移除旧远程仓库失败
        pause
        exit /b 1
    )
)

:: 选择协议
echo.
echo 选择远程仓库协议:
echo 1. HTTPS (推荐，无需SSH配置)
echo 2. SSH (需要配置SSH密钥)
echo.
set /p protocol_choice="请选择 (1/2): "

if "!protocol_choice!"=="2" (
    set remote_url=git@github.com:!github_username!/!repo_name!.git
) else (
    set remote_url=https://github.com/!github_username!/!repo_name!.git
)

:: 添加远程仓库
echo [信息] 添加远程仓库: !remote_url!
git remote add origin "!remote_url!"
if errorlevel 1 (
    echo [错误] 远程仓库配置失败
    pause
    exit /b 1
)

echo [成功] 远程仓库配置成功

:push_code
:: 推送代码
echo [信息] 推送代码到远程仓库...

:: 获取当前分支
for /f "tokens=*" %%i in ('git branch --show-current 2^>nul') do set branch_name=%%i
if "!branch_name!"=="" set branch_name=master

echo [信息] 分支: !branch_name!

:: 首次推送
git push -u origin !branch_name!
if errorlevel 1 (
    echo [错误] 代码推送失败
    echo.
    echo 可能的原因:
    echo   • 网络问题
    echo   • 认证失败
    echo   • 权限不足
    echo   • 仓库不存在
    echo.
    echo 解决方法:
    echo   • 检查网络连接
    echo   • 确认GitHub账号权限
    echo   • 如果使用HTTPS，可能需要输入用户名密码
    echo   • 如果使用SSH，确保SSH密钥已添加到GitHub
    echo   • 确保仓库已创建: https://github.com/!github_username!/!repo_name!
    echo.
    echo 创建仓库后，重新运行此脚本
    pause
    exit /b 1
)

echo [成功] 代码推送成功

:: 显示仓库信息
for /f "tokens=*" %%i in ('git remote get-url origin') do set remote_url=%%i
echo.
echo 🌐 仓库地址: !remote_url!
echo 🌿 分支: !branch_name!
echo.

echo ✅ GitHub仓库设置完成!
echo.
echo 💡 下一步:
echo   • 运行 auto-update.sh 测试自动更新
echo   • 运行 mac-install-run.sh --check-update 检查更新
echo   • 访问 https://github.com/!github_username!/!repo_name! 查看仓库
echo.
echo 提示: 如果 auto-update.sh 无法运行，请安装 Git Bash 或 WSL
echo.
pause