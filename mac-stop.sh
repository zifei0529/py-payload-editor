#!/bin/bash
# PY Payload Editor - Mac 停止服务脚本

echo "========================================"
echo "  PY Payload Editor - 停止服务脚本"
echo "========================================"
echo ""

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 日志函数
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 检查是否正在运行
check_services() {
    echo "检查运行中的服务..."
    echo ""
    
    # 从文件读取进程ID
    if [ -f .service_pids ]; then
        source .service_pids
        echo "从.service_pids文件读取的进程ID:"
        echo "  后端进程ID: $BACKEND_PID"
        echo "  前端进程ID: $FRONTEND_PID"
        echo ""
    fi
    
    # 查找后端进程
    BACKEND_PROCESSES=$(ps aux | grep python_server.py | grep -v grep)
    BACKEND_PIDS=$(echo "$BACKEND_PROCESSES" | awk '{print $2}')
    
    # 查找前端进程
    FRONTEND_PROCESSES=$(ps aux | grep "pnpm dev" | grep -v grep)
    FRONTEND_PIDS=$(echo "$FRONTEND_PROCESSES" | awk '{print $2}')
    
    if [ -n "$BACKEND_PROCESSES" ]; then
        echo "后端服务运行中:"
        echo "$BACKEND_PROCESSES"
        echo ""
    else
        echo "后端服务未运行"
        echo ""
    fi
    
    if [ -n "$FRONTEND_PROCESSES" ]; then
        echo "前端服务运行中:"
        echo "$FRONTEND_PROCESSES"
        echo ""
    else
        echo "前端服务未运行"
        echo ""
    fi
    
    if [ -z "$BACKEND_PROCESSES" ] && [ -z "$FRONTEND_PROCESSES" ]; then
        echo "✅ 所有服务都已停止"
        exit 0
    fi
}

# 停止服务
stop_services() {
    echo "请选择停止方式:"
    echo "1. 优雅停止（推荐）"
    echo "2. 强制停止"
    echo "3. 取消"
    echo ""
    read -p "请选择 (1/2/3): " stop_method
    
    case $stop_method in
        1)
            stop_gracefully
            ;;
        2)
            stop_forcefully
            ;;
        3)
            echo "操作取消"
            exit 0
            ;;
        *)
            echo "无效选择，操作取消"
            exit 1
            ;;
    esac
}

# 优雅停止
stop_gracefully() {
    echo ""
    echo "优雅停止服务..."
    
    # 停止前端服务
    if [ -n "$FRONTEND_PIDS" ]; then
        echo "停止前端服务..."
        for pid in $FRONTEND_PIDS; do
            if kill -TERM $pid 2>/dev/null; then
                echo "  进程 $pid: 发送TERM信号"
            fi
        done
        
        # 等待进程结束
        echo "等待前端服务停止..."
        sleep 3
        
        # 检查是否还有进程
        REMAINING_FRONTEND=$(ps aux | grep "pnpm dev" | grep -v grep | awk '{print $2}')
        if [ -n "$REMAINING_FRONTEND" ]; then
            echo "前端服务未完全停止，尝试强制停止..."
            kill -9 $REMAINING_FRONTEND 2>/dev/null
        fi
        echo "✅ 前端服务已停止"
    fi
    
    # 停止后端服务
    if [ -n "$BACKEND_PIDS" ]; then
        echo "停止后端服务..."
        for pid in $BACKEND_PIDS; do
            if kill -TERM $pid 2>/dev/null; then
                echo "  进程 $pid: 发送TERM信号"
            fi
        done
        
        # 等待进程结束
        echo "等待后端服务停止..."
        sleep 3
        
        # 检查是否还有进程
        REMAINING_BACKEND=$(ps aux | grep python_server.py | grep -v grep | awk '{print $2}')
        if [ -n "$REMAINING_BACKEND" ]; then
            echo "后端服务未完全停止，尝试强制停止..."
            kill -9 $REMAINING_BACKEND 2>/dev/null
        fi
        echo "✅ 后端服务已停止"
    fi
    
    # 清理进程ID文件
    if [ -f .service_pids ]; then
        rm .service_pids
        echo "✅ 清理进程ID文件"
    fi
}

# 强制停止
stop_forcefully() {
    echo ""
    echo "⚠️ 强制停止服务（可能丢失数据）..."
    
    # 停止前端服务
    if [ -n "$FRONTEND_PIDS" ]; then
        echo "强制停止前端服务..."
        kill -9 $FRONTEND_PIDS 2>/dev/null
        echo "✅ 前端服务已强制停止"
    fi
    
    # 停止后端服务
    if [ -n "$BACKEND_PIDS" ]; then
        echo "强制停止后端服务..."
        kill -9 $BACKEND_PIDS 2>/dev/null
        echo "✅ 后端服务已强制停止"
    fi
    
    # 清理进程ID文件
    if [ -f .service_pids ]; then
        rm .service_pids
        echo "✅ 清理进程ID文件"
    fi
}

# 检查端口占用
check_ports() {
    echo ""
    echo "检查端口占用情况:"
    
    # 检查8001端口
    if lsof -ti:8001 >/dev/null 2>&1; then
        echo "⚠️  端口 8001 被占用:"
        lsof -i:8001
    else
        echo "✅ 端口 8001 空闲"
    fi
    
    # 检查5173端口
    if lsof -ti:5173 >/dev/null 2>&1; then
        echo "⚠️  端口 5173 被占用:"
        lsof -i:5173
    else
        echo "✅ 端口 5173 空闲"
    fi
}

# 主函数
main() {
    # 检查服务状态
    check_services
    
    # 如果服务正在运行，提供停止选项
    if [ -n "$BACKEND_PROCESSES" ] || [ -n "$FRONTEND_PROCESSES" ]; then
        stop_services
    fi
    
    # 再次检查状态
    echo ""
    echo "最终服务状态:"
    check_services
    
    # 检查端口
    check_ports
    
    echo ""
    echo "🔄 如需重新启动服务，运行: ./mac-install-run.sh"
}

# 运行主函数
main "$@"