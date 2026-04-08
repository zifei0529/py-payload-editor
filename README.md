---
AIGC:
    ContentProducer: Minimax Agent AI
    ContentPropagator: Minimax Agent AI
    Label: AIGC
    ProduceID: "00000000000000000000000000000000"
    PropagateID: "00000000000000000000000000000000"
    ReservedCode1: 30440220378ddbd1f1e6b5b62ed9cf0b0be69a0c7e9009c3155b6dab1f410fdde969c0d902201efeace2dee03e30fa9487cb329752b525398ddb56373eba109ccd4e0fea720d
    ReservedCode2: 304402201fbd70ab863dd7d1cf18238bb80524e4fc239bf5859f0c5f46088313de26cfff02205a0522193239bcef99c585300dc4bd5f39ce607c2c8cc852c768ade618df3305
---

# PY Payload 编辑器

一个用于编辑 PY 文件 `base_payload` 内容的 Web 应用。

## 在线使用

访问：https://rcm6elx2kmlv.space.minimaxi.com

## 本地运行

### 1. 安装依赖

```bash
cd py-payload-editor
npm install
# 或使用 pnpm
pnpm install
```

### 2. 启动开发服务器

```bash
npm run dev
# 或
pnpm dev
```

访问 http://localhost:5173

### 3. 启动 Python 执行服务（可选）

如果需要执行 Python 脚本，需要启动后端服务：

```bash
cd backend
pip install fastapi uvicorn
python python_server.py
```

服务将在 http://localhost:8001 运行

### 4. 一键启动脚本（推荐）

由于项目路径包含中文字符（"桌面"），传统的批处理脚本可能无法正常工作。我们提供了多种启动方案：

#### 方法1：Python启动器（首选方案）

##### 选项A：简单启动（无中文，避免编码问题）
```bash
# 双击 run.bat
# 或双击 launch.bat
```
这两个批处理文件使用纯英文，避免中文编码问题。

##### 选项B：原始启动脚本
```bash
# 双击 go.bat
# 或运行: python start.py
```

**功能**：这个Python脚本能正确处理中文路径，会自动：
1. 检查并安装Python依赖（FastAPI, Uvicorn等）
2. 检查Node.js和pnpm环境
3. 启动后端服务（端口8001）
4. 启动前端服务（端口5173）

#### 跨平台支持 (Mac/Linux)

项目也支持Mac和Linux系统：

> **💡 Mac用户专属指南**：详细Mac安装说明请查看 [README_MAC.md](README_MAC.md)

##### 方法A：Mac双击启动（最简单，全新Mac推荐）
1. **下载项目**到Mac
2. **双击运行** `mac-launch.command` 文件
3. **首次运行**会自动安装所有依赖（Homebrew、Python3、Node.js等）

如果双击无法运行，请在终端中执行：
```bash
cd /path/to/py-payload-editor
chmod +x mac-launch.command
./mac-launch.command
```

##### 方法B：Mac终端一键安装（控制台用户推荐）
```bash
# 1. 下载项目到本地（或解压）
# 2. 在终端中进入项目目录
cd /path/to/py-payload-editor

# 3. 给安装脚本添加执行权限
chmod +x mac-install-run.sh mac-stop.sh mac-status.sh

# 4. 运行一键安装脚本（会自动安装所有依赖）
./mac-install-run.sh
```

**Mac一键安装脚本功能**：
1. 自动安装Homebrew（如果未安装）
2. 自动安装Python3、Node.js、pnpm
3. 安装Python依赖（FastAPI, Uvicorn等）
4. 安装前端依赖（通过pnpm）
5. 启动后端服务（端口8001，后台运行）
6. 启动前端服务（端口5173，后台运行）
7. 保存进程ID，提供状态检查和停止脚本

**管理命令**：
```bash
# 停止所有服务
./mac-stop.sh

# 检查服务状态
./mac-status.sh

# 重新启动
./mac-install-run.sh
```

##### 方法B：使用Python脚本（已安装环境的Mac推荐）
```bash
# 在终端中运行
cd /path/to/py-payload-editor
python3 start.py
```

##### 方法C：使用Shell脚本（已安装环境的Mac/Linux）
```bash
# 1. 给脚本添加执行权限
chmod +x start.sh stop.sh

# 2. 启动服务
./start.sh

# 3. 停止服务
./stop.sh
```

**Shell脚本功能**：
1. 自动检查Python3、Node.js、pnpm环境
2. 安装必要的Python依赖
3. 启动后端服务（后台运行，日志在backend/backend.log）
4. 启动前端服务（后台运行，日志在frontend.log）
5. 提供停止脚本一键停止所有服务

#### 方法2：手动启动（如果自动方法失败）
打开两个命令行窗口，分别执行：

**窗口1 - 后端服务：**
```bash
cd /d "E:\桌面\333\py-payload-editor\backend"
python python_server.py
```

**窗口2 - 前端服务：**
```bash
cd /d "E:\桌面\333\py-payload-editor"
pnpm install --prefer-offline
pnpm dev
```

#### 方法3：批处理脚本（仅当路径无中文时有效）
```bash
# 双击 launcher.bat
# 或双击 start.bat
```

#### 停止服务
```bash
# 双击 stop-all.bat 查看停止方法
# 或手动关闭前端和后端的命令行窗口
```

#### 访问地址
- 前端应用：http://localhost:5173
- 后端API文档：http://localhost:8001/docs
- 健康检查：http://localhost:8001/health

#### 故障排除
1. **如果批处理文件显示乱码错误**：请使用 `run.bat` 或 `launch.bat`（纯英文，无编码问题）
2. **如果所有脚本都闪退**：请使用方法2（手动启动）
3. **如果端口被占用**：检查5173或8001端口是否被其他程序占用
4. **如果Python依赖安装失败**：手动运行 `pip install -r backend/requirements.txt`
5. **如果pnpm安装失败**：手动运行 `npm install -g pnpm`
6. **如果在Mac/Linux上启动失败**：
   - 确保已安装Python3: `python3 --version`
   - 确保已安装Node.js: `node --version`
   - 确保已安装pnpm: `pnpm --version` 或 `npm install -g pnpm`
   - 给脚本执行权限: `chmod +x start.sh stop.sh`

## 功能

- 上传 PY 文件，自动解析 `base_payload` 中的配置
- 可视化编辑 `nodeId`、`fieldName`、`fieldValue`
- 支持输入/输出目录配置
- 预置模板快速加载
- LoRA 库管理，支持 Excel 导入
- Python 脚本在线执行
- 工作流配置保存/加载
- 模板文件在线编辑

## 目录结构

```
py-payload-editor/
├── public/
│   └── defaults/          # 预置模板文件
├── src/
│   ├── App.tsx           # 主应用组件
│   ├── supabase.ts       # Supabase 配置
│   └── App.css           # 样式文件
├── backend/
│   └── python_server.py  # Python 执行服务
└── package.json
```

## Supabase 配置

应用使用 Supabase 作为后端数据库。需要创建 `.env` 文件：

```env
VITE_SUPABASE_URL=你的Supabase项目URL
VITE_SUPABASE_ANON_KEY=你的Supabase匿名密钥
```

## LoRA 数据库表

在 Supabase 中执行以下 SQL 创建表：

```sql
CREATE TABLE IF NOT EXISTS public.loras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT,
  lora_name TEXT,
  category TEXT,
  description TEXT,
  link TEXT,
  preview TEXT,
  trigger_words TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 禁用 RLS（允许公开访问）
ALTER TABLE public.loras DISABLE ROW LEVEL SECURITY;

-- 创建访问策略
CREATE POLICY "Allow all" ON public.loras FOR ALL USING (true) WITH CHECK (true);
```

## Excel 导入格式

| 名称 | lora_name | 模型分类 | 模型介绍 | 链接 | lora预览 | 触发词 |
|------|-----------|----------|----------|------|----------|--------|
| 示例LoRA | example.safetensors | 风格 | 描述... | url | preview_url | trigger1,trigger2 |

## 许可证

MIT
