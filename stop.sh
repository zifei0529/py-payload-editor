#!/bin/bash
# PY Payload Editor 停止服务脚本 (Mac/Linux)

echo "========================================"
echo "   PY Payload Editor 停止服务脚本"
echo "========================================"
echo ""

# 查找后端进程 (python_server.py)
BACKEND_PIDS=$(ps aux | grep python_server.py | grep -v grep | awk '{print $2}')

# 查找前端进程 (pnpm dev)
FRONTEND_PIDS=$(ps aux | grep "pnpm dev" | grep -v grep | awk '{print $2}')

if [ -z "$BACKEND_PIDS" ] && [ -z "$FRONTEND_PIDS" ]; then
    echo "✅ 未找到运行中的服务"
    exit 0
fi

echo "找到以下进程:"
if [ -n "$BACKEND_PIDS" ]; then
    echo "后端服务 (python_server.py):"
    ps aux | grep python_server.py | grep -v grep
    echo ""
fi

if [ -n "$FRONTEND_PIDS" ]; then
    echo "前端服务 (pnpm dev):"
    ps aux | grep "pnpm dev" | grep -v grep
    echo ""
fi

echo "您想要:"
echo "1. 停止所有服务"
echo "2. 仅停止后端服务"
echo "3. 仅停止前端服务"
echo "4. 取消"
echo ""
read -p "请选择 (1/2/3/4): " choice

case $choice in
    1)
        echo "停止所有服务..."
        if [ -n "$BACKEND_PIDS" ]; then
            kill $BACKEND_PIDS 2>/dev/null
            echo "✅ 后端服务已停止"
        fi
        if [ -n "$FRONTEND_PIDS" ]; then
            kill $FRONTEND_PIDS 2>/dev/null
            echo "✅ 前端服务已停止"
        fi
        ;;
    2)
        echo "停止后端服务..."
        if [ -n "$BACKEND_PIDS" ]; then
            kill $BACKEND_PIDS 2>/dev/null
            echo "✅ 后端服务已停止"
        else
            echo "⚠️  未找到后端服务进程"
        fi
        ;;
    3)
        echo "停止前端服务..."
        if [ -n "$FRONTEND_PIDS" ]; then
            kill $FRONTEND_PIDS 2>/dev/null
            echo "✅ 前端服务已停止"
        else
            echo "⚠️  未找到前端服务进程"
        fi
        ;;
    4)
        echo "操作取消"
        ;;
    *)
        echo "无效选择，操作取消"
        ;;
esac

echo ""
echo "服务状态:"
echo "后端进程: $(ps aux | grep python_server.py | grep -v grep | wc -l)"
echo "前端进程: $(ps aux | grep "pnpm dev" | grep -v grep | wc -l)"