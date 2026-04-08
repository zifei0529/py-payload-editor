#!/bin/bash
# PY Payload Editor 启动脚本 (Mac/Linux)
# 一键启动前端和后端服务

echo "========================================"
echo "   PY Payload Editor 启动脚本 (Mac/Linux)"
echo "========================================"
echo ""

# 检查Python
if ! command -v python3 &> /dev/null; then
    echo "❌ 未找到Python3，请先安装Python 3.8+"
    echo "   下载地址: https://www.python.org/downloads/"
    exit 1
fi

echo "🔍 检查环境..."

# 检查Node.js
if ! command -v node &> /dev/null; then
    echo "❌ 未找到Node.js，请先安装Node.js"
    echo "   下载地址: https://nodejs.org/"
    exit 1
fi
echo "✅ Node.js版本: $(node --version)"

# 检查pnpm
if ! command -v pnpm &> /dev/null; then
    echo "⚠️  未找到pnpm，尝试安装..."
    npm install -g pnpm
    if [ $? -ne 0 ]; then
        echo "❌ 安装pnpm失败，请手动安装"
        echo "   命令: npm install -g pnpm"
        exit 1
    fi
fi
echo "✅ pnpm版本: $(pnpm --version)"

# 检查Python依赖
echo "检查Python依赖..."
if ! python3 -c "import fastapi" &> /dev/null; then
    echo "⚠️  Python依赖未安装，正在安装..."
    pip3 install -r backend/requirements.txt
    if [ $? -ne 0 ]; then
        echo "❌ Python依赖安装失败"
        echo "   请手动运行: pip3 install -r backend/requirements.txt"
        exit 1
    fi
    echo "✅ Python依赖安装完成"
else
    echo "✅ Python依赖已安装"
fi

echo ""
echo "✅ 所有环境检查通过"
echo ""

# 启动后端服务
echo "🚀 启动后端服务 (端口 8001)..."
cd backend
nohup python3 python_server.py > backend.log 2>&1 &
BACKEND_PID=$!
cd ..

# 等待后端启动
echo "⏳ 等待后端服务启动 (5秒)..."
sleep 5

# 启动前端服务
echo "🚀 启动前端服务 (端口 5173)..."
echo "📦 安装前端依赖..."
pnpm install --prefer-offline

nohup pnpm dev > frontend.log 2>&1 &
FRONTEND_PID=$!

echo ""
echo "========================================"
echo "  服务启动完成!"
echo "========================================"
echo ""
echo "🌐 访问地址:"
echo "  • 前端应用: http://localhost:5173"
echo "  • 后端API文档: http://localhost:8001/docs"
echo "  • 健康检查: http://localhost:8001/health"
echo ""
echo "📝 日志文件:"
echo "  • 后端日志: backend/backend.log"
echo "  • 前端日志: frontend.log"
echo ""
echo "🛑 停止服务:"
echo "  运行: ./stop.sh"
echo "  或手动结束进程: kill $BACKEND_PID $FRONTEND_PID"
echo ""
echo "按 Ctrl+C 不会停止服务，服务在后台运行"
echo "如需停止服务，请运行上述命令"