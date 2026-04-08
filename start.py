#!/usr/bin/env python3
"""
PY Payload Editor 启动脚本
解决中文路径问题，一键启动前端和后端服务
"""

import os
import sys
import subprocess
import time
import platform
import shutil

def check_python():
    """检查Python版本"""
    try:
        import fastapi
        print("✅ Python依赖已安装")
        return True
    except ImportError:
        print("⚠️  Python依赖未安装，尝试安装...")
        try:
            subprocess.run([sys.executable, "-m", "pip", "install", "-r", "backend/requirements.txt"], 
                          check=True, capture_output=True, text=True)
            print("✅ Python依赖安装完成")
            return True
        except subprocess.CalledProcessError as e:
            print(f"❌ Python依赖安装失败: {e.stderr}")
            return False

def check_nodejs():
    """检查Node.js和pnpm"""
    import shutil
    
    print("🔍 检查Node.js和pnpm...")
    
    # 检查Node.js
    node_path = shutil.which("node")
    if node_path:
        try:
            result = subprocess.run(["node", "--version"], capture_output=True, text=True, shell=True)
            print(f"✅ Node.js版本: {result.stdout.strip()} (路径: {node_path})")
        except Exception as e:
            print(f"⚠️  Node.js检查异常: {e}")
            return False
    else:
        print("❌ 未找到Node.js可执行文件")
        return False
    
    # 检查pnpm
    pnpm_path = shutil.which("pnpm")
    if pnpm_path:
        try:
            result = subprocess.run(["pnpm", "--version"], capture_output=True, text=True, shell=True)
            print(f"✅ pnpm版本: {result.stdout.strip()} (路径: {pnpm_path})")
        except Exception as e:
            print(f"⚠️  pnpm检查异常: {e}")
            return False
    else:
        print("❌ 未找到pnpm可执行文件")
        return False
    
    return True

def start_backend():
    """启动后端服务"""
    print("\n🚀 启动后端服务 (端口 8001)...")
    backend_dir = os.path.join(os.path.dirname(__file__), "backend")
    
    # Windows上使用新控制台窗口
    if platform.system() == "Windows":
        # 使用start命令打开新cmd窗口并执行命令
        cmd = f'cd /d "{backend_dir}" && python python_server.py'
        subprocess.Popen(f'start cmd /k "{cmd}"', shell=True)
    else:
        # Linux/Mac - 使用当前Python解释器
        subprocess.Popen([sys.executable, 'python_server.py'], cwd=backend_dir)
    
    print("✅ 后端服务已启动")
    return True

def start_frontend():
    """启动前端服务"""
    print("\n🚀 启动前端服务 (端口 5173)...")
    frontend_dir = os.path.dirname(__file__)
    
    # 获取pnpm可执行文件路径
    pnpm_path = shutil.which('pnpm')
    
    # 先安装依赖
    print("📦 安装前端依赖...")
    try:
        if pnpm_path:
            print(f"   使用pnpm路径: {pnpm_path}")
            subprocess.run([pnpm_path, "install", "--prefer-offline"], 
                          cwd=frontend_dir, check=True, capture_output=True, text=True)
        else:
            # 回退到使用shell=True
            print("   ⚠️ 未找到pnpm路径，使用shell模式")
            subprocess.run(["pnpm", "install", "--prefer-offline"], 
                          cwd=frontend_dir, check=True, capture_output=True, text=True, shell=True)
    except subprocess.CalledProcessError as e:
        print(f"⚠️  前端依赖安装失败: {e.stderr}")
        # 继续尝试启动
    
    # Windows上使用新控制台窗口
    if platform.system() == "Windows":
        # 使用start命令打开新cmd窗口并执行命令
        cmd = f'cd /d "{frontend_dir}" && pnpm dev'
        subprocess.Popen(f'start cmd /k "{cmd}"', shell=True)
    else:
        # Linux/Mac - 使用pnpm路径或直接调用
        if pnpm_path:
            subprocess.Popen([pnpm_path, 'dev'], cwd=frontend_dir)
        else:
            subprocess.Popen(['pnpm', 'dev'], cwd=frontend_dir, shell=True)
    
    print("✅ 前端服务已启动")
    return True

def main():
    print("=" * 50)
    print("   PY Payload Editor 启动脚本")
    print("=" * 50)
    print()
    
    print("🔍 检查环境...")
    
    # 检查Python依赖
    if not check_python():
        print("\n❌ Python依赖检查失败")
        input("按Enter键退出...")
        return 1
    
    # 检查Node.js
    if not check_nodejs():
        print("\n❌ Node.js环境检查失败")
        print("请安装: ")
        print("  1. Node.js (https://nodejs.org/)")
        print("  2. pnpm (运行: npm install -g pnpm)")
        input("按Enter键退出...")
        return 1
    
    print("\n✅ 所有环境检查通过")
    
    # 启动服务
    start_backend()
    
    # 等待后端启动
    print("\n⏳ 等待后端服务启动 (5秒)...")
    time.sleep(5)
    
    start_frontend()
    
    print("\n" + "=" * 50)
    print("  服务启动完成!")
    print("=" * 50)
    print()
    print("🌐 访问地址:")
    print("  • 前端应用: http://localhost:5173")
    print("  • 后端API文档: http://localhost:8001/docs")
    print("  • 健康检查: http://localhost:8001/health")
    print()
    print("💡 提示:")
    print("  • 前端和后端服务在独立的命令行窗口中运行")
    print("  • 请不要关闭这些窗口")
    print("  • 如需停止服务，关闭对应的命令行窗口")
    print()
    
    # 在Windows上保持窗口打开
    if platform.system() == "Windows":
        input("按Enter键退出启动器...")
    
    return 0

if __name__ == "__main__":
    sys.exit(main())