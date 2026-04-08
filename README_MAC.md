# PY Payload Editor - Mac 一键启动指南

本指南介绍如何在全新的Mac电脑上启动PY Payload Editor项目。

## 方案一：双击启动（最简单）

1. **下载项目**：将项目文件夹下载到你的Mac上
2. **设置权限**（首次运行需要）：
   - 双击 `setup-mac-permissions.command` 文件
   - 或在终端中运行：
     ```bash
     cd /path/to/py-payload-editor
     ./setup-mac-permissions.sh
     ```
3. **双击启动**：双击 `mac-launch.command` 文件
4. **首次运行**：会自动安装所有依赖（需要网络连接，时间较长）

**注意**：如果系统提示"无法打开"，请在终端中运行：
```bash
cd /path/to/py-payload-editor
chmod +x mac-launch.command
./mac-launch.command
```

**注意**：首次运行会安装所有依赖（Homebrew、Python3、Node.js、pnpm等），需要较长时间和网络连接。

## 方案二：终端启动

如果你习惯使用终端，可以：

```bash
# 1. 打开终端
# 2. 进入项目目录
cd /path/to/py-payload-editor

# 3. 给脚本添加执行权限
chmod +x mac-install-run.sh mac-stop.sh mac-status.sh

# 4. 运行一键安装脚本
./mac-install-run.sh
```

## 安装过程说明

一键安装脚本会自动：

1. **安装Homebrew**（如果未安装）- Mac包管理器
2. **安装Python3.11** - 编程语言环境
3. **安装Node.js** - JavaScript运行时
4. **安装pnpm** - Node.js包管理器
5. **安装Python依赖** - FastAPI、Uvicorn等
6. **安装前端依赖** - React、TypeScript等
7. **启动服务** - 后端（端口8001）和前端（端口5173）

## 访问应用

安装完成后，在浏览器中访问：

- **前端应用**：http://localhost:5173
- **后端API文档**：http://localhost:8001/docs
- **健康检查**：http://localhost:8001/health

## 管理命令

在项目目录中可以使用以下命令：

| 命令 | 功能 | 说明 |
|------|------|------|
| `./mac-install-run.sh` | 安装并启动 | 全新安装或重新启动 |
| `./mac-stop.sh` | 停止服务 | 优雅停止所有服务 |
| `./mac-status.sh` | 检查状态 | 查看服务运行状态 |
| `./mac-launch.command` | 双击启动 | 用户友好启动方式 |

## 故障排除

### 1. 双击无法运行
```bash
# 在终端中运行
chmod +x mac-launch.command
# 然后右键点击文件 → 显示简介 → 打开方式 → 终端.app
```

### 2. 端口被占用
```bash
# 查看端口占用
lsof -ti:8001,5173
# 停止占用进程
kill -9 <进程ID>
```

### 3. 安装失败
- 检查网络连接
- 确保有足够的磁盘空间
- 尝试手动安装：
  ```bash
  # 安装Homebrew
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  
  # 安装Python和Node.js
  brew install python@3.11 node
  
  # 安装pnpm
  npm install -g pnpm
  
  # 安装Python依赖
  pip3 install -r backend/requirements.txt
  
  # 启动服务
  python3 backend/python_server.py &
  pnpm dev
  ```

### 4. 服务无法访问
- 检查服务是否运行：`./mac-status.sh`
- 查看日志文件：`backend/backend.log` 和 `frontend.log`
- 确保防火墙未阻止端口5173和8001

## 环境要求

- macOS 10.15 (Catalina) 或更高版本
- 至少 4GB 可用磁盘空间
- 稳定的网络连接（用于下载依赖）

## 卸载

如果需要完全卸载：

1. 停止服务：`./mac-stop.sh`
2. 删除项目文件夹
3. （可选）卸载Homebrew安装的软件：
   ```bash
   brew uninstall python@3.11 node
   ```

## 联系方式

如有问题，请参考主README文件或联系项目维护者。