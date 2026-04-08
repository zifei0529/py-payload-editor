#!/bin/bash
# PY Payload Editor - 自动更新脚本
# 检查GitHub仓库更新并自动拉取

set -e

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

# 检查git命令
check_git() {
    if ! command -v git &> /dev/null; then
        log_error "git命令未找到，无法检查更新"
        return 1
    fi
    return 0
}

# 检查远程仓库配置
check_remote() {
    local remote_url=$(git remote get-url origin 2>/dev/null || echo "")
    
    if [ -z "$remote_url" ]; then
        log_warning "未配置远程Git仓库"
        echo ""
        echo "请先配置远程仓库:"
        echo "  git remote add origin <repository-url>"
        echo ""
        echo "或者手动设置:"
        echo "  1. 在GitHub上创建仓库"
        echo "  2. 运行: git remote add origin https://github.com/用户名/仓库名.git"
        echo "  3. 运行: git push -u origin master"
        echo ""
        return 1
    fi
    
    log_info "远程仓库: $remote_url"
    return 0
}

# 检查更新
check_for_updates() {
    log_info "检查远程仓库更新..."
    
    # 获取远程最新信息
    if ! git fetch origin 2>/dev/null; then
        log_error "无法获取远程仓库信息"
        return 1
    fi
    
    # 获取本地和远程提交哈希
    local local_commit=$(git rev-parse HEAD 2>/dev/null)
    local remote_commit=$(git rev-parse origin/master 2>/dev/null || git rev-parse origin/main 2>/dev/null)
    
    if [ -z "$local_commit" ] || [ -z "$remote_commit" ]; then
        log_error "无法获取提交哈希"
        return 1
    fi
    
    log_info "本地提交: ${local_commit:0:8}"
    log_info "远程提交: ${remote_commit:0:8}"
    
    if [ "$local_commit" = "$remote_commit" ]; then
        log_success "已是最新版本"
        return 0
    else
        # 检查本地是否领先
        if git merge-base --is-ancestor "$remote_commit" "$local_commit" 2>/dev/null; then
            log_warning "本地版本领先于远程仓库"
            return 0
        else
            log_info "发现新版本可用"
            
            # 获取提交信息
            local commit_count=$(git rev-list --count "$local_commit".."$remote_commit" 2>/dev/null || echo "未知")
            local commit_msg=$(git log --oneline -1 "$remote_commit" 2>/dev/null || echo "无法获取提交信息")
            
            echo ""
            echo "📦 更新信息:"
            echo "  • 更新数量: $commit_count 个提交"
            echo "  • 最新提交: $commit_msg"
            echo ""
            
            return 2  # 有更新可用
        fi
    fi
}

# 执行更新
perform_update() {
    log_info "开始更新..."
    
    # 保存当前状态
    local current_branch=$(git branch --show-current 2>/dev/null || echo "master")
    
    # 停止服务（如果正在运行）
    if [ -f ".service_pids" ]; then
        log_info "停止运行中的服务..."
        source .service_pids 2>/dev/null || true
        
        if [ -n "$BACKEND_PID" ] && ps -p "$BACKEND_PID" > /dev/null 2>&1; then
            kill -TERM "$BACKEND_PID" 2>/dev/null || true
        fi
        
        if [ -n "$FRONTEND_PID" ] && ps -p "$FRONTEND_PID" > /dev/null 2>&1; then
            kill -TERM "$FRONTEND_PID" 2>/dev/null || true
        fi
        
        rm -f .service_pids 2>/dev/null || true
        sleep 2
    fi
    
    # 拉取更新
    log_info "拉取远程更新..."
    if git pull origin "$current_branch"; then
        log_success "代码更新成功"
        
        # 检查是否需要安装依赖
        if git diff --name-only "HEAD@{1}" HEAD | grep -q "package.json\|requirements.txt"; then
            log_info "检测到依赖变更，重新安装..."
            
            # 安装Python依赖
            if [ -f "backend/requirements.txt" ]; then
                log_info "安装Python依赖..."
                pip3 install -r backend/requirements.txt 2>/dev/null || log_warning "Python依赖安装可能失败"
            fi
            
            # 安装前端依赖
            if [ -f "package.json" ]; then
                log_info "安装前端依赖..."
                if command -v pnpm &> /dev/null; then
                    pnpm install --prefer-offline 2>/dev/null || log_warning "前端依赖安装可能失败"
                elif command -v npm &> /dev/null; then
                    npm install 2>/dev/null || log_warning "前端依赖安装可能失败"
                fi
            fi
        fi
        
        # 重启服务
        log_info "重新启动服务..."
        if [ -f "mac-install-run.sh" ]; then
            chmod +x mac-install-run.sh 2>/dev/null || true
            ./mac-install-run.sh --no-install
        else
            log_error "未找到启动脚本，请手动启动"
            echo ""
            echo "手动启动命令:"
            echo "  cd backend && python3 python_server.py &"
            echo "  pnpm dev"
        fi
    else
        log_error "更新失败，请检查网络或仓库权限"
        return 1
    fi
}

# 交互式更新
interactive_update() {
    echo ""
    echo "========================================"
    echo "  PY Payload Editor - 自动更新"
    echo "========================================"
    echo ""
    
    # 检查git
    if ! check_git; then
        echo "请先安装git: https://git-scm.com/"
        exit 1
    fi
    
    # 检查远程仓库
    if ! check_remote; then
        exit 1
    fi
    
    # 检查更新
    check_for_updates
    local update_status=$?
    
    case $update_status in
        0)
            # 已是最新
            echo ""
            echo "✅ 您的版本已是最新，无需更新"
            exit 0
            ;;
        1)
            # 检查失败
            echo ""
            echo "❌ 更新检查失败"
            exit 1
            ;;
        2)
            # 有更新可用
            echo ""
            echo "是否立即更新？"
            echo ""
            echo "注意：更新将:"
            echo "  1. 停止当前运行的服务"
            echo "  2. 拉取最新代码"
            echo "  3. 重新安装依赖（如有必要）"
            echo "  4. 重新启动服务"
            echo ""
            read -p "确认更新？ (y/N): " -n 1 -r
            echo ""
            
            if [[ $REPLY =~ ^[Yy]$ ]]; then
                perform_update
            else
                echo "更新已取消"
                exit 0
            fi
            ;;
    esac
}

# 静默检查（用于定时任务）
silent_check() {
    if check_git && check_remote; then
        check_for_updates
        local update_status=$?
        
        if [ $update_status -eq 2 ]; then
            # 有更新可用，记录日志
            echo "$(date): 发现新版本可用" >> update.log
            return 0
        fi
    fi
    return 1
}

# 显示帮助
show_help() {
    echo "使用方法: $0 [选项]"
    echo ""
    echo "选项:"
    echo "  -h, --help     显示此帮助信息"
    echo "  -c, --check    只检查更新，不执行"
    echo "  -s, --silent   静默模式，只返回状态码"
    echo "  -i, --install  安装自动更新定时任务"
    echo ""
    echo "示例:"
    echo "  $0             交互式更新"
    echo "  $0 --check     只检查更新"
    echo "  $0 --silent    静默检查（用于定时任务）"
}

# 安装定时任务
install_cron_job() {
    log_info "安装自动更新定时任务..."
    
    local script_path="$(cd "$(dirname "$0")" && pwd)/auto-update.sh"
    
    # 添加执行权限
    chmod +x "$script_path"
    
    # 创建cron任务（每天凌晨3点检查）
    local cron_job="0 3 * * * cd '$(pwd)' && '$script_path' --silent >> update.log 2>&1"
    
    echo ""
    echo "将添加以下cron任务:"
    echo "  $cron_job"
    echo ""
    echo "这将在每天凌晨3点自动检查更新"
    echo ""
    
    read -p "确认安装定时任务？ (y/N): " -n 1 -r
    echo ""
    
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        # 添加到crontab
        (crontab -l 2>/dev/null | grep -v "auto-update.sh"; echo "$cron_job") | crontab -
        
        if [ $? -eq 0 ]; then
            log_success "定时任务安装成功"
            echo ""
            echo "📅 已安装的定时任务:"
            crontab -l | grep "auto-update.sh"
        else
            log_error "定时任务安装失败"
            exit 1
        fi
    else
        echo "安装取消"
    fi
}

# 主函数
main() {
    local mode="interactive"
    
    # 解析参数
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -c|--check)
                mode="check"
                shift
                ;;
            -s|--silent)
                mode="silent"
                shift
                ;;
            -i|--install)
                mode="install"
                shift
                ;;
            *)
                echo "未知参数: $1"
                show_help
                exit 1
                ;;
        esac
    done
    
    case $mode in
        interactive)
            interactive_update
            ;;
        check)
            check_git && check_remote && check_for_updates
            exit $?
            ;;
        silent)
            silent_check
            exit $?
            ;;
        install)
            install_cron_job
            ;;
    esac
}

# 运行主函数
main "$@"