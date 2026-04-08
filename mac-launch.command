#!/bin/bash
# PY Payload Editor - Mac 双击启动脚本
# 用户可以直接在Finder中双击此文件来启动应用

# 获取脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# 清屏
clear

# 显示标题
echo ""
echo "================================================"
echo "  PY Payload Editor - Mac 一键启动器"
echo "================================================"
echo ""
echo "📦 正在启动 PY Payload Editor..."
echo "🌐 启动完成后可以访问: http://localhost:5173"
echo ""
echo "⏳ 此过程可能需要几分钟，请稍候..."
echo "================================================"
echo ""

# 检查是否已安装基本环境
if ! command -v python3 &> /dev/null; then
    echo "⚠️  检测到全新Mac环境"
    echo "   需要自动安装所有依赖..."
    echo "   （包括Homebrew、Python3、Node.js、pnpm等）"
    echo ""
    
    # 检查是否有mac-install-run.sh
    if [ -f "mac-install-run.sh" ]; then
        echo "✅ 找到一键安装脚本，开始自动安装..."
        echo ""
        
        # 给脚本添加执行权限
        chmod +x mac-install-run.sh mac-stop.sh mac-status.sh
        
        # 运行安装脚本
        echo "🚀 正在运行安装脚本..."
        echo "----------------------------------------"
        ./mac-install-run.sh
        
        # 安装脚本完成后会显示所有信息，直接退出
        exit 0
    else
        echo "❌ 未找到一键安装脚本"
        echo ""
        echo "请按照以下步骤手动安装:"
        echo ""
        echo "1. 打开终端 (应用程序 → 实用工具 → 终端)"
        echo "2. 运行以下命令:"
        echo "   xcode-select --install"
        echo "   /bin/bash -c \"\$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\""
        echo "   brew install python@3.11 node"
        echo "   npm install -g pnpm"
        echo "   cd \"$SCRIPT_DIR\""
        echo "   pip3 install -r backend/requirements.txt"
        echo ""
        echo "3. 安装完成后，再次双击此文件启动"
        echo ""
        echo "按 Enter 键退出..."
        read
        exit 1
    fi
else
    echo "✅ 检测到已安装Python3，尝试直接启动..."
    echo ""
    
    # 检查是否有mac-install-run.sh
    if [ -f "mac-install-run.sh" ]; then
        echo "✅ 找到启动脚本，开始启动服务..."
        echo ""
        
        # 给脚本添加执行权限（如果尚未添加）
        chmod +x mac-install-run.sh mac-stop.sh mac-status.sh 2>/dev/null || true
        
        # 运行安装脚本（会检查依赖并启动）
        echo "🚀 正在启动服务..."
        echo "----------------------------------------"
        ./mac-install-run.sh
        exit 0
    elif [ -f "start.py" ]; then
        echo "✅ 找到Python启动脚本，开始启动服务..."
        echo ""
        python3 start.py
    else
        echo "❌ 未找到启动脚本"
        echo ""
        echo "请手动启动:"
        echo "1. 打开终端"
        echo "2. 进入项目目录:"
        echo "   cd \"$SCRIPT_DIR\""
        echo "3. 启动后端服务:"
        echo "   python3 backend/python_server.py &"
        echo "4. 启动前端服务:"
        echo "   pnpm dev"
        echo ""
        echo "按 Enter 键退出..."
        read
        exit 1
    fi
fi