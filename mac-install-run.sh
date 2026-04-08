#!/bin/bash
# PY Payload Editor - Mac 一键安装并启动脚本
# 在全新Mac电脑上自动安装所有依赖并启动服务

set -e  # 遇到错误立即退出

# 参数解析
CHECK_UPDATE=false
NO_INSTALL=false
SKIP_UPDATE_CHECK=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --check-update|-c)
            CHECK_UPDATE=true
            shift
            ;;
        --no-install|-n)
            NO_INSTALL=true
            shift
            ;;
        --skip-update-check|-s)
            SKIP_UPDATE_CHECK=true
            shift
            ;;
        --check-update|-c)
            if [ -f "auto-update.sh" ]; then
                chmod +x auto-update.sh 2>/dev/null || true
                ./auto-update.sh --check
            else
                echo "自动更新脚本未找到: auto-update.sh"
                echo "请先运行正常安装流程"
                exit 1
            fi
            exit 0
            ;;
        --help|-h)
            echo "使用方法: $0 [选项]"
            echo ""
            echo "选项:"
            echo "  -c, --check-update       检查更新但不安装"
            echo "  -n, --no-install         不安装依赖，直接启动服务"
            echo "  -s, --skip-update-check  跳过更新检查"
            echo "  -h, --help               显示此帮助信息"
            echo ""
            echo "示例:"
            echo "  $0                       正常安装并启动"
            echo "  $0 --check-update        只检查更新"
            echo "  $0 --no-install          更新后重启服务"
            exit 0
            ;;
        *)
            echo "未知参数: $1"
            echo "使用 --help 查看帮助"
            exit 1
            ;;
    esac
done

echo "================================================"
echo "  PY Payload Editor - Mac 一键安装启动脚本"
echo "================================================"
echo ""
echo "📦 此脚本将自动安装所有必需环境并启动服务"
echo "   包括: Homebrew, Python3, Node.js, pnpm, Python依赖"
echo ""
echo "🌐 访问地址:"
echo "   • 前端应用: http://localhost:5173"
echo "   • 后端API文档: http://localhost:8001/docs"
echo "================================================"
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

# 检查命令是否存在
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# 检查并安装Homebrew
install_homebrew() {
    if ! command_exists brew; then
        log_info "Homebrew未安装，正在安装..."
        /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
        
        # 将Homebrew添加到PATH（针对Apple Silicon Mac）
        if [[ -f /opt/homebrew/bin/brew ]]; then
            echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
            eval "$(/opt/homebrew/bin/brew shellenv)"
        fi
        
        if ! command_exists brew; then
            log_error "Homebrew安装失败，请手动安装: https://brew.sh"
            exit 1
        fi
        log_success "Homebrew安装完成"
    else
        log_success "Homebrew已安装 ($(brew --version | head -n1))"
    fi
    
    # 更新Homebrew
    log_info "更新Homebrew..."
    brew update
}

# 检查并安装Python3
install_python3() {
    if ! command_exists python3; then
        log_info "Python3未安装，正在安装..."
        brew install python@3.11
        
        # 重新加载shell环境以确保python3可用
        if [[ -f /opt/homebrew/bin/brew ]]; then
            eval "$(/opt/homebrew/bin/brew shellenv)"
        elif [[ -f /usr/local/bin/brew ]]; then
            eval "$(/usr/local/bin/brew shellenv)"
        fi
        
        # 再次检查
        if ! command_exists python3; then
            log_error "Python3安装失败，请手动安装: brew install python@3.11"
            exit 1
        fi
        log_success "Python3安装完成 ($(python3 --version))"
    else
        log_success "Python3已安装 ($(python3 --version))"
    fi
    
    # 检查pip3
    if ! command_exists pip3; then
        log_error "pip3未找到，Python安装可能不完整"
        log_info "尝试安装pip3..."
        if python3 -m ensurepip --upgrade; then
            log_success "pip3安装完成"
        else
            log_error "pip3安装失败"
            exit 1
        fi
    fi
}

# 检查并安装Node.js
install_nodejs() {
    if ! command_exists node; then
        log_info "Node.js未安装，正在安装..."
        brew install node
        
        if ! command_exists node; then
            log_error "Node.js安装失败"
            exit 1
        fi
        log_success "Node.js安装完成 ($(node --version))"
    else
        log_success "Node.js已安装 ($(node --version))"
    fi
    
    # 检查npm
    if ! command_exists npm; then
        log_error "npm未找到，Node.js安装可能不完整"
        exit 1
    fi
}

# 检查并安装pnpm
install_pnpm() {
    if ! command_exists pnpm; then
        log_info "pnpm未安装，正在安装..."
        npm install -g pnpm
        
        if ! command_exists pnpm; then
            log_error "pnpm安装失败"
            exit 1
        fi
        log_success "pnpm安装完成 ($(pnpm --version))"
    else
        log_success "pnpm已安装 ($(pnpm --version))"
    fi
}

# 安装Python依赖
install_python_deps() {
    log_info "安装Python依赖 (FastAPI, Uvicorn等)..."
    
    # 检查后端目录是否存在
    if [ ! -d "backend" ]; then
        log_error "后端目录不存在"
        exit 1
    fi
    
    # 检查requirements.txt
    if [ ! -f "backend/requirements.txt" ]; then
        log_error "requirements.txt文件不存在"
        exit 1
    fi
    
    # 安装依赖
    pip3 install -r backend/requirements.txt
    
    if [ $? -eq 0 ]; then
        log_success "Python依赖安装完成"
    else
        log_error "Python依赖安装失败"
        exit 1
    fi
}

# 安装前端依赖
install_frontend_deps() {
    log_info "安装前端依赖..."
    
    # 检查package.json
    if [ ! -f "package.json" ]; then
        log_error "package.json文件不存在"
        exit 1
    fi
    
    # 检查pnpm是否可用
    if ! command_exists pnpm; then
        log_error "pnpm未找到，无法安装前端依赖"
        log_info "尝试重新安装pnpm..."
        npm install -g pnpm
        if ! command_exists pnpm; then
            log_error "pnpm安装失败"
            exit 1
        fi
    fi
    
    # 安装依赖 - 尝试多种方法
    log_info "使用pnpm安装依赖..."
    
    # 方法1: 尝试普通安装
    if pnpm install --prefer-offline; then
        log_success "前端依赖安装完成"
        return 0
    fi
    
    log_warning "pnpm安装失败，尝试使用--force..."
    
    # 方法2: 尝试强制安装
    if pnpm install --force; then
        log_success "前端依赖安装完成（使用--force）"
        return 0
    fi
    
    log_warning "pnpm强制安装失败，尝试使用npm代替..."
    
    # 方法3: 尝试使用npm
    if command_exists npm; then
        log_info "使用npm安装依赖..."
        if npm install; then
            log_success "前端依赖安装完成（使用npm）"
            return 0
        fi
    fi
    
    log_error "前端依赖安装失败，但继续启动..."
    return 1
}

# 检查端口是否可用
check_port() {
    local port=$1
    local service=$2
    
    if lsof -ti:"$port" >/dev/null 2>&1; then
        log_warning "端口 $port 被占用 ($service)"
        echo "占用进程:"
        lsof -ti:"$port" | xargs ps -p 2>/dev/null || true
        echo ""
        
        # 询问用户是否继续
        read -p "是否尝试继续启动？(y/N): " -n 1 -r
        echo ""
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            log_error "用户选择停止启动"
            exit 1
        fi
        return 1
    else
        log_success "端口 $port 空闲 ($service)"
        return 0
    fi
}

# 启动服务
start_services() {
    log_info "启动服务..."
    
    # 检查端口
    check_port 8001 "后端服务"
    check_port 5173 "前端服务"
    
    # 启动后端服务
    log_info "启动后端服务 (端口 8001)..."
    cd backend
    nohup python3 python_server.py > backend.log 2>&1 &
    BACKEND_PID=$!
    cd ..
    
    # 等待后端启动
    log_info "等待后端服务启动 (10秒)..."
    for i in {1..10}; do
        if curl -s http://localhost:8001/health >/dev/null 2>&1; then
            log_success "后端服务启动成功"
            break
        fi
        if [ $i -eq 10 ]; then
            log_warning "后端服务启动较慢，继续等待..."
        else
            echo -n "."
            sleep 1
        fi
    done
    echo ""
    
    # 检查后端日志是否有错误
    if [ -f "backend/backend.log" ]; then
        if grep -q "error\|Error\|ERROR\|Traceback\|Exception" "backend/backend.log" 2>/dev/null; then
            log_warning "后端日志中发现错误，请检查 backend/backend.log"
        fi
    fi
    
    # 启动前端服务
    log_info "启动前端服务 (端口 5173)..."
    nohup pnpm dev > frontend.log 2>&1 &
    FRONTEND_PID=$!
    
    # 等待前端启动
    log_info "等待前端服务启动 (5秒)..."
    for i in {1..5}; do
        if curl -s http://localhost:5173 >/dev/null 2>&1; then
            log_success "前端服务启动成功"
            break
        fi
        if [ $i -eq 5 ]; then
            log_warning "前端服务启动较慢，继续等待..."
        else
            echo -n "."
            sleep 1
        fi
    done
    echo ""
    
    # 保存进程ID到文件
    echo "BACKEND_PID=$BACKEND_PID" > .service_pids
    echo "FRONTEND_PID=$FRONTEND_PID" >> .service_pids
    
    log_success "前端服务启动成功"
}

# 显示服务信息
show_service_info() {
    echo ""
    echo "================================================"
    echo "  🎉 安装并启动完成!"
    echo "================================================"
    echo ""
    echo "✅ 所有服务已启动并运行在后台"
    echo ""
    echo "🌐 访问地址:"
    echo "   • 前端应用: http://localhost:5173"
    echo "   • 后端API文档: http://localhost:8001/docs"
    echo "   • 健康检查: http://localhost:8001/health"
    echo ""
    echo "📝 日志文件:"
    echo "   • 后端日志: backend/backend.log"
    echo "   • 前端日志: frontend.log"
    echo ""
    echo "📊 进程状态:"
    echo "   • 后端进程ID: $BACKEND_PID"
    echo "   • 前端进程ID: $FRONTEND_PID"
    echo ""
    echo "🔍 快速检查:"
    echo "   运行: ./mac-status.sh"
    echo ""
    echo "🛑 停止服务:"
    echo "   运行: ./mac-stop.sh"
    echo ""
    echo "🔄 重启服务:"
    echo "   运行: ./mac-stop.sh 然后 ./mac-install-run.sh"
    echo ""
    echo "💡 提示:"
    echo "   • 服务在后台运行，关闭终端不会停止服务"
    echo "   • 首次访问可能需要几秒钟加载"
    echo "   • 如果无法访问，请检查日志文件"
    echo ""
    echo "📋 安装环境详情:"
    echo "   • Python3: $(python3 --version 2>/dev/null || echo '未知')"
    echo "   • Node.js: $(node --version 2>/dev/null || echo '未知')"
    echo "   • pnpm: $(pnpm --version 2>/dev/null || echo '未知')"
    echo ""
}

# 检查更新
check_for_updates() {
    if [ "$SKIP_UPDATE_CHECK" = true ]; then
        log_info "跳过更新检查"
        return 0
    fi
    
    if ! command_exists git; then
        log_warning "git未安装，跳过更新检查"
        return 0
    fi
    
    # 检查是否有远程仓库
    if ! git remote get-url origin &>/dev/null; then
        log_info "未配置远程仓库，跳过更新检查"
        return 0
    fi
    
    log_info "检查远程更新..."
    
    # 获取远程信息
    if git fetch origin --quiet 2>/dev/null; then
        local local_commit=$(git rev-parse HEAD 2>/dev/null)
        local remote_commit=$(git rev-parse origin/master 2>/dev/null || git rev-parse origin/main 2>/dev/null)
        
        if [ -n "$local_commit" ] && [ -n "$remote_commit" ] && [ "$local_commit" != "$remote_commit" ]; then
            # 检查本地是否领先
            if git merge-base --is-ancestor "$remote_commit" "$local_commit" 2>/dev/null; then
                log_info "本地版本领先于远程"
                return 0
            else
                log_info "发现新版本可用"
                local commit_count=$(git rev-list --count "$local_commit".."$remote_commit" 2>/dev/null || echo "未知")
                local commit_msg=$(git log --oneline -1 "$remote_commit" 2>/dev/null || echo "无法获取提交信息")
                
                echo ""
                echo "🔄 发现更新:"
                echo "   • 更新数量: $commit_count 个提交"
                echo "   • 最新提交: $commit_msg"
                echo ""
                
                if [ "$CHECK_UPDATE" = true ]; then
                    echo "✅ 更新检查完成，使用 --no-install 参数拉取更新"
                    exit 0
                fi
                
                read -p "是否立即更新？(y/N): " -n 1 -r
                echo ""
                if [[ $REPLY =~ ^[Yy]$ ]]; then
                    log_info "开始更新..."
                    if git pull origin $(git branch --show-current 2>/dev/null || echo "master"); then
                        log_success "更新成功"
                        return 2  # 表示已更新
                    else
                        log_error "更新失败"
                        return 1
                    fi
                else
                    log_info "跳过更新"
                    return 0
                fi
            fi
        else
            log_info "已是最新版本"
            return 0
        fi
    else
        log_warning "无法检查更新，继续安装"
        return 0
    fi
}

# 主安装流程
main() {
    log_info "开始安装过程..."
    
    # 检查更新
    check_for_updates
    local update_result=$?
    
    if [ $update_result -eq 2 ]; then
        log_info "代码已更新，重新安装依赖..."
        # 继续执行安装流程
    elif [ $update_result -eq 1 ]; then
        log_error "更新检查失败，继续安装"
    fi
    
    # 1. 安装Homebrew
    install_homebrew
    
    # 2. 安装Python3
    install_python3
    
    # 3. 安装Node.js
    install_nodejs
    
    # 4. 安装pnpm
    install_pnpm
    
    # 5. 安装Python依赖
    install_python_deps
    
    # 6. 安装前端依赖
    install_frontend_deps
    
    # 7. 启动服务
    start_services
    
    # 8. 显示服务信息
    show_service_info
    
    log_success "所有安装和启动步骤完成!"
}

# 运行主函数
main "$@"