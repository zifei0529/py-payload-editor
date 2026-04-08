#!/bin/bash
# PY Payload Editor - GitHub仓库设置脚本
# 帮助用户创建GitHub仓库并推送代码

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

# 检查git
check_git() {
    if ! command -v git &> /dev/null; then
        log_error "git未安装，请先安装git"
        echo ""
        echo "安装git:"
        echo "  • Mac: brew install git"
        echo "  • Ubuntu/Debian: sudo apt install git"
        echo "  • CentOS/Fedora: sudo yum install git"
        exit 1
    fi
    log_success "git已安装 ($(git --version))"
}

# 检查GitHub CLI
check_gh() {
    if command -v gh &> /dev/null; then
        log_success "GitHub CLI已安装 ($(gh --version 2>/dev/null | head -n1))"
        
        # 检查登录状态
        if gh auth status &>/dev/null; then
            log_success "GitHub CLI已登录"
            return 0
        else
            log_warning "GitHub CLI未登录"
            echo ""
            echo "请运行以下命令登录:"
            echo "  gh auth login"
            echo ""
            return 1
        fi
    else
        log_warning "GitHub CLI未安装"
        return 2
    fi
}

# 使用GitHub CLI创建仓库
create_repo_with_gh() {
    local repo_name="$1"
    local description="PY Payload Editor - Web application for editing PY file base_payload content"
    local visibility="$2"
    
    log_info "创建GitHub仓库: $repo_name"
    
    # 检查仓库是否已存在
    if gh repo view "$repo_name" &>/dev/null; then
        log_warning "仓库已存在: $repo_name"
        return 1
    fi
    
    # 创建仓库
    if gh repo create "$repo_name" --description "$description" --"$visibility" --source=. --remote=origin --push; then
        log_success "仓库创建成功并已推送代码"
        return 0
    else
        log_error "仓库创建失败"
        return 1
    fi
}

# 手动创建仓库指南
manual_repo_guide() {
    local repo_name="$1"
    
    echo ""
    echo "📝 手动创建GitHub仓库指南"
    echo "=============================="
    echo ""
    echo "1. 访问 https://github.com/new"
    echo "2. 填写仓库信息:"
    echo "   • 仓库名称: $repo_name"
    echo "   • 描述: PY Payload Editor - Web application for editing PY file base_payload content"
    echo "   • 可见性: 公开 或 私有"
    echo "   • 不初始化 README、.gitignore 或 license"
    echo ""
    echo "3. 创建仓库后，运行以下命令:"
    echo ""
    echo "   # 添加远程仓库"
    echo "   git remote add origin https://github.com/你的用户名/$repo_name.git"
    echo ""
    echo "   # 推送代码"
    echo "   git push -u origin master"
    echo ""
    echo "4. 如果需要使用SSH:"
    echo "   git remote set-url origin git@github.com:你的用户名/$repo_name.git"
    echo "   git push -u origin master"
    echo ""
}

# 设置远程仓库
setup_remote() {
    local repo_name="$1"
    local github_username="$2"
    
    # 检查是否已配置远程仓库
    if git remote get-url origin &>/dev/null; then
        local current_url=$(git remote get-url origin)
        log_info "已配置远程仓库: $current_url"
        
        read -p "是否重新配置远程仓库？ (y/N): " -n 1 -r
        echo ""
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            return 0
        fi
        git remote remove origin
    fi
    
    # 选择协议
    echo ""
    echo "选择远程仓库协议:"
    echo "1. HTTPS (推荐，无需SSH配置)"
    echo "2. SSH (需要配置SSH密钥)"
    echo ""
    read -p "请选择 (1/2): " -n 1 -r
    echo ""
    
    local remote_url=""
    if [[ $REPLY == "2" ]]; then
        remote_url="git@github.com:$github_username/$repo_name.git"
    else
        remote_url="https://github.com/$github_username/$repo_name.git"
    fi
    
    # 添加远程仓库
    log_info "添加远程仓库: $remote_url"
    git remote add origin "$remote_url"
    
    if [ $? -eq 0 ]; then
        log_success "远程仓库配置成功"
        return 0
    else
        log_error "远程仓库配置失败"
        return 1
    fi
}

# 推送代码
push_code() {
    local branch_name=$(git branch --show-current 2>/dev/null || echo "master")
    
    log_info "推送代码到远程仓库..."
    
    # 首次推送
    if git push -u origin "$branch_name"; then
        log_success "代码推送成功"
        
        # 显示仓库信息
        local remote_url=$(git remote get-url origin)
        echo ""
        echo "🌐 仓库地址: $remote_url"
        echo "🌿 分支: $branch_name"
        echo ""
        
        return 0
    else
        log_error "代码推送失败"
        echo ""
        echo "可能的原因:"
        echo "  • 网络问题"
        echo "  • 认证失败"
        echo "  • 权限不足"
        echo ""
        echo "解决方法:"
        echo "  • 检查网络连接"
        echo "  • 确认GitHub账号权限"
        echo "  • 如果使用HTTPS，可能需要输入用户名密码"
        echo "  • 如果使用SSH，确保SSH密钥已添加到GitHub"
        return 1
    fi
}

# 获取GitHub用户名
get_github_username() {
    # 尝试从git配置获取
    local username=$(git config github.user 2>/dev/null)
    
    if [ -z "$username" ]; then
        # 尝试从GitHub CLI获取
        if command -v gh &>/dev/null && gh auth status &>/dev/null; then
            username=$(gh api user --jq '.login' 2>/dev/null)
        fi
    fi
    
    if [ -z "$username" ]; then
        echo ""
        read -p "请输入GitHub用户名: " username
    fi
    
    echo "$username"
}

# 主函数
main() {
    echo ""
    echo "========================================"
    echo "  PY Payload Editor - GitHub仓库设置"
    echo "========================================"
    echo ""
    echo "此脚本将帮助您创建GitHub仓库并推送代码"
    echo "以便使用自动更新功能"
    echo ""
    
    # 检查git
    check_git
    
    # 获取仓库名称
    local default_repo="py-payload-editor"
    echo ""
    read -p "输入仓库名称 [$default_repo]: " repo_name
    repo_name=${repo_name:-$default_repo}
    
    # 获取GitHub用户名
    local github_username=$(get_github_username)
    log_info "GitHub用户名: $github_username"
    
    # 选择可见性
    echo ""
    echo "选择仓库可见性:"
    echo "1. 公开 (Public) - 所有人可见"
    echo "2. 私有 (Private) - 仅自己可见"
    echo ""
    read -p "请选择 (1/2): " -n 1 -r
    echo ""
    
    local visibility="public"
    if [[ $REPLY == "2" ]]; then
        visibility="private"
    fi
    
    # 检查GitHub CLI
    check_gh
    local gh_status=$?
    
    # 创建仓库
    echo ""
    echo "🔄 正在设置仓库..."
    echo ""
    
    if [ $gh_status -eq 0 ]; then
        log_info "使用GitHub CLI创建仓库..."
        if create_repo_with_gh "$repo_name" "$visibility"; then
            log_success "仓库设置完成!"
            exit 0
        else
            log_warning "GitHub CLI创建失败，尝试手动方法"
        fi
    fi
    
    # 手动设置
    log_info "使用手动方法..."
    
    # 显示手动指南
    manual_repo_guide "$repo_name"
    
    # 等待用户创建仓库
    echo ""
    read -p "已在浏览器中创建仓库？按 Enter 继续..." -n 1 -r
    echo ""
    
    # 设置远程仓库
    if setup_remote "$repo_name" "$github_username"; then
        # 推送代码
        push_code
    fi
    
    echo ""
    echo "✅ GitHub仓库设置完成!"
    echo ""
    echo "💡 下一步:"
    echo "  • 运行 ./auto-update.sh 测试自动更新"
    echo "  • 运行 ./mac-install-run.sh --check-update 检查更新"
    echo "  • 访问 https://github.com/$github_username/$repo_name 查看仓库"
    echo ""
}

# 运行主函数
main "$@"