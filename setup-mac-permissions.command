#!/bin/bash
# PY Payload Editor - Mac 权限设置（双击版）
# 用户可以直接双击此文件来设置所有脚本的执行权限

clear

echo ""
echo "========================================"
echo "  PY Payload Editor - Mac 权限设置"
echo "========================================"
echo ""
echo "🔧 正在为所有脚本设置执行权限..."
echo "⏳ 请稍候..."
echo "========================================"
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# 首先给自己添加执行权限
chmod +x "$0" 2>/dev/null || true

# 需要设置权限的文件
SCRIPTS=(
    "mac-install-run.sh"
    "mac-stop.sh"
    "mac-status.sh"
    "mac-launch.command"
    "start.sh"
    "stop.sh"
    "setup-mac-permissions.sh"
    "setup-mac-permissions.command"
)

echo "📁 当前目录: $SCRIPT_DIR"
echo ""
echo "正在设置以下文件的执行权限:"
echo "----------------------------------------"

for script in "${SCRIPTS[@]}"; do
    if [ -f "$script" ]; then
        if chmod +x "$script" 2>/dev/null; then
            echo "✅ $script"
        else
            echo "❌ $script (需要管理员权限)"
        fi
    else
        echo "⚠️  $script (未找到)"
    fi
done

echo ""
echo "✅ 权限设置完成!"
echo ""
echo "现在你可以:"
echo ""
echo "1. 双击运行: mac-launch.command"
echo "2. 或在终端中运行: ./mac-install-run.sh"
echo ""
echo "📋 检查权限:"
ls -la *.sh *.command 2>/dev/null | grep -E "\.(sh|command)$" || true
echo ""
echo "💡 如果双击仍无法运行，请尝试:"
echo "   1. 右键点击文件 → 显示简介"
echo "   2. 在'打开方式'中选择'终端.app'"
echo "   3. 勾选'所有类似文件都用此应用打开'"
echo ""
echo "按 Enter 键退出..."
read