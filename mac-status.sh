#!/bin/bash
# PY Payload Editor - Mac 服务状态检查脚本

echo "========================================"
echo "  PY Payload Editor - 服务状态检查"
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

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 检查进程
check_processes() {
    echo "📊 进程检查:"
    echo "----------"
    
    # 从文件读取进程ID
    if [ -f .service_pids ]; then
        source .service_pids
        echo "从.service_pids文件读取:"
        echo "  后端进程ID: ${BACKEND_PID:-未记录}"
        echo "  前端进程ID: ${FRONTEND_PID:-未记录}"
        echo ""
    fi
    
    # 查找后端进程
    BACKEND_PROCESSES=$(ps aux | grep python_server.py | grep -v grep)
    BACKEND_COUNT=$(echo "$BACKEND_PROCESSES" | grep -c python_server.py || true)
    
    if [ "$BACKEND_COUNT" -gt 0 ]; then
        log_success "后端服务运行中 ($BACKEND_COUNT 个进程)"
        echo "进程详情:"
        echo "$BACKEND_PROCESSES" | head -5
    else
        log_error "后端服务未运行"
    fi
    echo ""
    
    # 查找前端进程
    FRONTEND_PROCESSES=$(ps aux | grep "pnpm dev" | grep -v grep)
    FRONTEND_COUNT=$(echo "$FRONTEND_PROCESSES" | grep -c "pnpm dev" || true)
    
    if [ "$FRONTEND_COUNT" -gt 0 ]; then
        log_success "前端服务运行中 ($FRONTEND_COUNT 个进程)"
        echo "进程详情:"
        echo "$FRONTEND_PROCESSES" | head -5
    else
        log_error "前端服务未运行"
    fi
    echo ""
}

# 检查端口
check_ports() {
    echo "🔌 端口检查:"
    echo "----------"
    
    # 检查8001端口（后端）
    if lsof -ti:8001 >/dev/null 2>&1; then
        log_success "端口 8001 被占用（后端服务）"
        echo "占用详情:"
        lsof -i:8001 | head -3
    else
        log_error "端口 8001 空闲（后端服务可能未运行）"
    fi
    echo ""
    
    # 检查5173端口（前端）
    if lsof -ti:5173 >/dev/null 2>&1; then
        log_success "端口 5173 被占用（前端服务）"
        echo "占用详情:"
        lsof -i:5173 | head -3
    else
        log_error "端口 5173 空闲（前端服务可能未运行）"
    fi
    echo ""
}

# 检查服务可访问性
check_connectivity() {
    echo "🌐 服务可访问性检查:"
    echo "------------------"
    
    # 检查后端健康端点
    echo "后端健康检查 (http://localhost:8001/health):"
    if curl -s --max-time 3 http://localhost:8001/health >/dev/null 2>&1; then
        RESPONSE=$(curl -s --max-time 3 http://localhost:8001/health 2>/dev/null || echo "{}")
        if echo "$RESPONSE" | grep -q "healthy"; then
            log_success "后端健康检查通过"
            echo "响应: $RESPONSE" | head -100
        else
            log_warning "后端服务响应异常"
            echo "响应: $RESPONSE" | head -100
        fi
    else
        log_error "后端服务不可访问"
    fi
    echo ""
    
    # 检查前端
    echo "前端服务检查 (http://localhost:5173):"
    if curl -s --max-time 3 http://localhost:5173 >/dev/null 2>&1; then
        STATUS_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 http://localhost:5173 2>/dev/null || echo "000")
        if [ "$STATUS_CODE" = "200" ]; then
            log_success "前端服务可访问 (HTTP $STATUS_CODE)"
        else
            log_warning "前端服务响应异常 (HTTP $STATUS_CODE)"
        fi
    else
        log_error "前端服务不可访问"
    fi
    echo ""
}

# 检查日志文件
check_logs() {
    echo "📝 日志文件检查:"
    echo "--------------"
    
    # 检查后端日志
    if [ -f "backend/backend.log" ]; then
        LOG_SIZE=$(du -h "backend/backend.log" | cut -f1)
        LOG_LINES=$(wc -l < "backend/backend.log")
        log_info "后端日志: backend/backend.log"
        echo "  大小: $LOG_SIZE, 行数: $LOG_LINES"
        echo "  最后10行:"
        tail -10 "backend/backend.log" 2>/dev/null || echo "  无法读取日志"
    else
        log_warning "后端日志文件不存在"
    fi
    echo ""
    
    # 检查前端日志
    if [ -f "frontend.log" ]; then
        LOG_SIZE=$(du -h "frontend.log" | cut -f1)
        LOG_LINES=$(wc -l < "frontend.log")
        log_info "前端日志: frontend.log"
        echo "  大小: $LOG_SIZE, 行数: $LOG_LINES"
        echo "  最后10行:"
        tail -10 "frontend.log" 2>/dev/null || echo "  无法读取日志"
    else
        log_warning "前端日志文件不存在"
    fi
    echo ""
}

# 显示总结
show_summary() {
    echo "========================================"
    echo "  状态检查总结"
    echo "========================================"
    echo ""
    
    # 进程状态
    BACKEND_COUNT=$(ps aux | grep -c "[p]ython_server.py" || true)
    FRONTEND_COUNT=$(ps aux | grep -c "[p]npm dev" || true)
    
    if [ "$BACKEND_COUNT" -gt 0 ] && [ "$FRONTEND_COUNT" -gt 0 ]; then
        echo "✅ 所有服务正常运行"
    elif [ "$BACKEND_COUNT" -eq 0 ] && [ "$FRONTEND_COUNT" -eq 0 ]; then
        echo "❌ 所有服务未运行"
    else
        echo "⚠️  服务运行状态不完整"
        echo "   后端: $BACKEND_COUNT 个进程"
        echo "   前端: $FRONTEND_COUNT 个进程"
    fi
    echo ""
    
    # 端口状态
    PORT_8001=$(lsof -ti:8001 2>/dev/null | wc -l)
    PORT_5173=$(lsof -ti:5173 2>/dev/null | wc -l)
    
    echo "端口占用情况:"
    echo "  8001 (后端): $PORT_8001 个连接"
    echo "  5173 (前端): $PORT_5173 个连接"
    echo ""
    
    # 建议
    echo "💡 建议:"
    if [ "$BACKEND_COUNT" -eq 0 ]; then
        echo "  • 后端服务未运行，启动命令: cd backend && python3 python_server.py"
    fi
    if [ "$FRONTEND_COUNT" -eq 0 ]; then
        echo "  • 前端服务未运行，启动命令: pnpm dev"
    fi
    if [ "$BACKEND_COUNT" -gt 0 ] && [ "$FRONTEND_COUNT" -gt 0 ]; then
        echo "  • 所有服务正常，访问 http://localhost:5173 使用应用"
    fi
    echo ""
    
    echo "🛠️  管理命令:"
    echo "  • 启动: ./mac-install-run.sh"
    echo "  • 停止: ./mac-stop.sh"
    echo "  • 状态: ./mac-status.sh"
    echo ""
}

# 主函数
main() {
    check_processes
    check_ports
    check_connectivity
    check_logs
    show_summary
}

# 运行主函数
main "$@"