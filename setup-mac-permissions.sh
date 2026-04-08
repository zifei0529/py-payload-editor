#!/bin/bash
# PY Payload Editor - Mac 权限设置脚本
# 为所有Mac脚本添加执行权限

echo "========================================"
echo "  PY Payload Editor - Mac 权限设置"
echo "========================================"
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "📁 当前目录: $SCRIPT_DIR"
echo ""

# 需要设置权限的文件
SCRIPTS=(
    "mac-install-run.sh"
    "mac-stop.sh"
    "mac-status.sh"
    "mac-launch.command"
    "start.sh"
    "stop.sh"
    "setup-mac-permissions.sh"
)

echo "🔧 正在设置执行权限..."
echo ""

for script in "${SCRIPTS[@]}"; do
    if [ -f "$script" ]; then
        if chmod +x "$script"; then
            echo "✅ $script - 权限设置成功"
        else
            echo "❌ $script - 权限设置失败"
        fi
    else
        echo "⚠️  $script - 文件不存在"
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
echo "💡 提示: 如果双击无法运行，请右键点击文件 → 显示简介"
echo "        → 打开方式 → 选择'终端.app'"
echo ""