# 快速启动指南

由于项目路径包含中文字符"桌面"，传统批处理脚本可能无法正常工作。请按以下步骤操作：

## 方案一：使用Python启动器（推荐）

1. **确保已安装Python 3.8+**
   - 打开命令行，运行 `python --version`
   - 如果未安装，请从 https://www.python.org/downloads/ 下载安装

2. **启动服务**
   ```bash
   # 方法A: 双击 run.bat （最简单，无中文乱码问题）
   # 方法B: 双击 launch.bat （英文提示，检查环境）
   # 方法C: 双击 go.bat （原始版本，可能有乱码）
   # 方法D: 打开命令行，运行:
   cd /d "E:\桌面\333\py-payload-editor"
   python start.py
   ```

## 方案二：手动启动（如果方案一失败）

打开**两个**独立的命令行窗口：

### 窗口1：启动后端服务
```bash
cd /d "E:\桌面\333\py-payload-editor\backend"
python python_server.py
```

### 窗口2：启动前端服务
```bash
cd /d "E:\桌面\333\py-payload-editor"
pnpm install --prefer-offline
pnpm dev
```

## 方案三：永久解决方案（推荐）

将项目移动到**不含中文**的路径：

1. 将整个 `py-payload-editor` 文件夹复制到：
   ```
   C:\projects\py-payload-editor
   ```
   或
   ```
   D:\dev\py-payload-editor
   ```

2. 在新位置运行：
   ```bash
   cd C:\projects\py-payload-editor
   python start.py
   ```

## 访问地址

服务启动后，在浏览器中访问：

- **前端应用**：http://localhost:5173
- **后端API文档**：http://localhost:8001/docs
- **健康检查**：http://localhost:8001/health

## 停止服务

- 关闭运行后端服务的命令行窗口
- 关闭运行前端服务的命令行窗口
- 或运行 `stop-all.bat` 查看停止方法

## 常见问题

### Q: 所有脚本都闪退怎么办？
A: 请使用**方案二（手动启动）**，这是最可靠的方法。

### Q: 提示"python不是内部或外部命令"？
A: Python未安装或未添加到PATH环境变量。请安装Python并确保勾选"Add Python to PATH"。

### Q: 提示"pnpm不是内部或外部命令"？
A: 运行 `npm install -g pnpm` 安装pnpm。

### Q: 端口被占用怎么办？
A: 检查5173或8001端口是否被其他程序使用。可以：
   - 关闭占用端口的程序
   - 修改 `src/App.tsx` 中的 `PYTHON_API_URL` 和 `backend/python_server.py` 中的端口

### Q: 如何验证服务是否正常运行？
A: 打开浏览器访问：
   - http://localhost:8001/health （应该显示`{"status":"healthy"}`）
   - http://localhost:8001/docs （应该显示API文档）
   - http://localhost:5173 （应该显示前端界面）

---

**最简单的方法**：将项目移动到 `C:\projects\py-payload-editor`，然后双击 `run.bat`。