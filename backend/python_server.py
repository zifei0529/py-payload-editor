"""
PY Payload Editor - Python执行后端服务
使用FastAPI + Uvicorn
"""

from fastapi import FastAPI, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
import requests
import asyncio
import subprocess
import sys
import uuid
import os
import json
from datetime import datetime

# Supabase 配置
SUPABASE_URL = "https://htthazwxubumzqvpbygq.supabase.co"
# Service Role Key - 直接硬编码（生产环境建议使用环境变量）
SUPABASE_SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_KEY") or "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0dGhhend4dWJ1bXpxdnBieWdxIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDU0MDEyMCwiZXhwIjoyMDkwMTE2MTIwfQ.0pliW6exbtAIIRGcM3ESN_Gki_9cY-Lmz38DuXeaCzU"

# Windows 控制台编码设置
if sys.platform == 'win32':
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

app = FastAPI(title="PY Payload Executor", version="1.0.0")

# CORS配置 - 允许前端访问
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 生产环境建议限制具体域名
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 存储运行中的任务
running_tasks = {}

class ExecuteRequest(BaseModel):
    code: str
    task_id: Optional[str] = None
    timeout: int = 300  # 超时时间（秒）

class ExecuteResponse(BaseModel):
    task_id: str
    status: str
    message: str

class TemplateConfigUpdate(BaseModel):
    templates: List[Dict[str, Any]]

@app.get("/")
async def root():
    return {"status": "ok", "service": "PY Payload Executor", "version": "1.0.0"}

@app.get("/health")
async def health():
    return {"status": "healthy", "python_version": sys.version}

@app.get("/debug/supabase")
async def debug_supabase():
    """调试 Supabase 连接"""
    try:
        headers = {
            "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
            "apikey": SUPABASE_SERVICE_KEY
        }
        
        response = requests.get(
            f"{SUPABASE_URL}/auth/v1/admin/users",
            headers=headers
        )
        
        return {
            "status_code": response.status_code,
            "response": response.text[:500] if response.text else "No response body",
            "has_key": bool(SUPABASE_SERVICE_KEY),
            "key_prefix": SUPABASE_SERVICE_KEY[:20] + "..." if SUPABASE_SERVICE_KEY else "None"
        }
    except Exception as e:
        return {
            "error": str(e),
            "has_key": bool(SUPABASE_SERVICE_KEY),
            "key_prefix": SUPABASE_SERVICE_KEY[:20] + "..." if SUPABASE_SERVICE_KEY else "None"
        }

@app.post("/execute", response_model=ExecuteResponse)
async def execute_python(request: ExecuteRequest):
    """
    执行Python代码
    - code: Python代码内容
    - task_id: 可选的任务ID（用于后续查询状态）
    - timeout: 超时时间（秒），默认300秒
    """
    # 生成任务ID
    task_id = request.task_id or str(uuid.uuid4())

    # 验证代码安全性（基础检查）
    dangerous_patterns = ['__import__', 'eval(', 'exec(', 'open(', 'os.system', 'subprocess.run']
    for pattern in dangerous_patterns:
        if pattern in request.code and 'import' not in request.code:
            raise HTTPException(status_code=400, detail=f"禁止使用: {pattern}")

    # 创建任务
    running_tasks[task_id] = {
        "status": "running",
        "start_time": datetime.now(),
        "output": []
    }

    # 异步执行
    asyncio.create_task(run_python_code(task_id, request.code, request.timeout))

    return ExecuteResponse(
        task_id=task_id,
        status="started",
        message="任务已启动，请使用 /output/{task_id} 获取实时输出"
    )

@app.get("/output/{task_id}")
async def get_output(task_id: str):
    """
    获取任务实时输出（轮询方式）
    """
    if task_id not in running_tasks:
        return {"task_id": task_id, "status": "not_found", "output": []}

    task = running_tasks[task_id]
    return {
        "task_id": task_id,
        "status": task["status"],
        "output": task["output"],
        "start_time": task["start_time"].isoformat() if task.get("start_time") else None
    }

@app.delete("/task/{task_id}")
async def cancel_task(task_id: str):
    """
    取消运行中的任务
    """
    if task_id not in running_tasks:
        raise HTTPException(status_code=404, detail="任务不存在")

    running_tasks[task_id]["status"] = "cancelled"
    return {"task_id": task_id, "status": "cancelled"}

@app.post("/api/update-template-config")
async def update_template_config(request: TemplateConfigUpdate):
    """
    更新模板配置文件 (template-config.json)
    - templates: 模板列表
    """
    try:
        # 获取项目根目录 (backend目录的父目录)
        backend_dir = os.path.dirname(os.path.abspath(__file__))
        project_root = os.path.dirname(backend_dir)
        
        # 配置文件路径
        config_path = os.path.join(project_root, "public", "defaults", "template-config.json")
        
        # 确保目录存在
        os.makedirs(os.path.dirname(config_path), exist_ok=True)
        
        # 写入配置文件
        config_data = {
            "templates": request.templates
        }
        
        with open(config_path, "w", encoding="utf-8") as f:
            json.dump(config_data, f, ensure_ascii=False, indent=2)
        
        return {
            "status": "success",
            "message": f"模板配置文件已更新: {config_path}",
            "path": config_path,
            "templates_count": len(request.templates)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"更新配置文件失败: {str(e)}")

# ========== 用户管理 API ==========

class CreateUserRequest(BaseModel):
    email: str
    nickname: str = ""
    password: str
    role: str = "user"
    permissions: Optional[List[str]] = None
    email_confirm: bool = True
    disabled: bool = False

class UpdateUserRequest(BaseModel):
    nickname: Optional[str] = None
    role: Optional[str] = None
    permissions: Optional[List[str]] = None
    disabled: Optional[bool] = None

def get_supabase_headers():
    """获取 Supabase 请求头"""
    if not SUPABASE_SERVICE_KEY:
        raise HTTPException(status_code=500, detail="请设置 SUPABASE_SERVICE_KEY 环境变量")
    return {
        "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
        "apikey": SUPABASE_SERVICE_KEY,
        "Content-Type": "application/json"
    }

@app.get("/api/users")
async def list_users():
    """
    获取用户列表
    """
    try:
        headers = get_supabase_headers()
        headers.pop("Content-Type")  # GET 请求不需要 Content-Type
        
        response = requests.get(
            f"{SUPABASE_URL}/auth/v1/admin/users",
            headers=headers
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        
        return response.json()
    except requests.RequestException as e:
        raise HTTPException(status_code=500, detail=f"获取用户列表失败: {str(e)}")

@app.post("/api/users")
async def create_user(request: CreateUserRequest):
    """
    创建用户
    """
    try:
        headers = get_supabase_headers()
        
        # 获取角色的默认权限
        role_permissions = {
            "super_admin": ["manage_users", "view_users", "create_users", "edit_users", "delete_users", "manage_content", "upload_files", "execute_scripts", "manage_templates", "manage_system", "view_logs", "manage_settings"],
            "admin": ["manage_users", "view_users", "create_users", "edit_users", "delete_users", "manage_content", "upload_files", "execute_scripts", "manage_templates"],
            "editor": ["manage_content", "upload_files", "execute_scripts", "manage_templates"],
            "viewer": ["view_users"],
            "user": ["upload_files", "execute_scripts"]
        }
        
        permissions = request.permissions or role_permissions.get(request.role, ["upload_files", "execute_scripts"])
        
        payload = {
            "email": request.email,
            "password": request.password,
            "email_confirm": request.email_confirm,
            "user_metadata": {
                "role": request.role,
                "permissions": permissions,
                "disabled": request.disabled,
                "nickname": request.nickname or ""
            }
        }
        
        response = requests.post(
            f"{SUPABASE_URL}/auth/v1/admin/users",
            headers=headers,
            json=payload
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        
        return response.json()
    except requests.RequestException as e:
        raise HTTPException(status_code=500, detail=f"创建用户失败: {str(e)}")

@app.put("/api/users/{user_id}")
async def update_user(user_id: str, request: UpdateUserRequest):
    """
    更新用户
    """
    try:
        headers = get_supabase_headers()
        
        # 获取角色的默认权限
        role_permissions = {
            "super_admin": ["manage_users", "view_users", "create_users", "edit_users", "delete_users", "manage_content", "upload_files", "execute_scripts", "manage_templates", "manage_system", "view_logs", "manage_settings"],
            "admin": ["manage_users", "view_users", "create_users", "edit_users", "delete_users", "manage_content", "upload_files", "execute_scripts", "manage_templates"],
            "editor": ["manage_content", "upload_files", "execute_scripts", "manage_templates"],
            "viewer": ["view_users"],
            "user": ["upload_files", "execute_scripts"]
        }
        
        updates = {}
        if request.role is not None:
            updates["role"] = request.role
            updates["permissions"] = request.permissions or role_permissions.get(request.role, ["upload_files", "execute_scripts"])
        if request.disabled is not None:
            updates["disabled"] = request.disabled
        # 处理昵称更新
        if hasattr(request, 'nickname') and request.nickname is not None:
            updates["nickname"] = request.nickname
        
        if not updates:
            raise HTTPException(status_code=400, detail="没有要更新的字段")
        
        payload = {
            "user_metadata": updates
        }
        
        response = requests.put(
            f"{SUPABASE_URL}/auth/v1/admin/users/{user_id}",
            headers=headers,
            json=payload
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        
        return response.json()
    except requests.RequestException as e:
        raise HTTPException(status_code=500, detail=f"更新用户失败: {str(e)}")

@app.delete("/api/users/{user_id}")
async def delete_user(user_id: str):
    """
    删除用户
    """
    try:
        headers = get_supabase_headers()
        headers.pop("Content-Type")  # DELETE 请求不需要 Content-Type
        
        response = requests.delete(
            f"{SUPABASE_URL}/auth/v1/admin/users/{user_id}",
            headers=headers
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        
        return {"status": "success", "message": "用户已删除"}
    except requests.RequestException as e:
        raise HTTPException(status_code=500, detail=f"删除用户失败: {str(e)}")

async def run_python_code(task_id: str, code: str, timeout: int):
    """
    异步执行Python代码
    """
    try:
        # 写入临时文件 - 添加UTF-8编码声明
        temp_file = f"/tmp/py_task_{task_id}.py"
        with open(temp_file, "w", encoding="utf-8") as f:
            # 在代码开头添加编码设置
            f.write("# -*- coding: utf-8 -*-\n")
            f.write("import sys\n")
            f.write("import io\n")
            f.write("sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')\n")
            f.write("sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')\n")
            f.write(code)

        # 执行代码 - 在Windows上使用更可靠的方式
        if sys.platform == 'win32':
            # Windows: 直接使用python -X utf8 并设置环境变量
            env = os.environ.copy()
            env['PYTHONIOENCODING'] = 'utf-8'
            env['PYTHONLEGACYWINDOWSSTDIO'] = 'utf-8'
            # Windows上使用subprocess.PIPE + byte模式手动解码
            process = subprocess.Popen(
                [sys.executable, "-X", "utf8", temp_file],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                bufsize=1,
                env=env
            )

            # 手动读取并解码输出
            while True:
                line_bytes = process.stdout.readline()
                if not line_bytes:
                    break
                try:
                    line = line_bytes.decode('utf-8', errors='replace').rstrip('\n')
                    running_tasks[task_id]["output"].append({
                        "type": "stdout",
                        "content": line,
                        "time": datetime.now().isoformat()
                    })
                except:
                    pass
                # 检查是否被取消
                if running_tasks[task_id].get("status") == "cancelled":
                    process.terminate()
                    running_tasks[task_id]["status"] = "cancelled"
                    break
            process.wait()
        else:
            # 其他平台: 使用text模式
            process = subprocess.Popen(
                [sys.executable, "-X", "utf8", temp_file],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                env={**os.environ, "PYTHONIOENCODING": "utf-8"}
            )

            for line in iter(process.stdout.readline, ''):
                if line:
                    line = line.rstrip('\n')
                    running_tasks[task_id]["output"].append({
                        "type": "stdout",
                        "content": line,
                        "time": datetime.now().isoformat()
                    })
                if running_tasks[task_id].get("status") == "cancelled":
                    process.terminate()
                    running_tasks[task_id]["status"] = "cancelled"
                    break
            process.wait()

        # 清理临时文件
        try:
            os.remove(temp_file)
        except:
            pass

        # 更新状态
        if running_tasks[task_id].get("status") != "cancelled":
            running_tasks[task_id]["status"] = "completed"
            running_tasks[task_id]["return_code"] = process.returncode

            if process.returncode != 0:
                running_tasks[task_id]["output"].append({
                    "type": "error",
                    "content": f"进程退出，代码: {process.returncode}",
                    "time": datetime.now().isoformat()
                })

    except asyncio.CancelledError:
        running_tasks[task_id]["status"] = "cancelled"
    except Exception as e:
        running_tasks[task_id]["status"] = "error"
        running_tasks[task_id]["output"].append({
            "type": "error",
            "content": f"执行错误: {str(e)}",
            "time": datetime.now().isoformat()
        })

if __name__ == "__main__":
    import uvicorn
    print("=" * 50)
    print("PY Payload Executor 后端服务")
    print("=" * 50)
    print("启动地址: http://localhost:8001")
    print("API文档: http://localhost:8001/docs")
    print("按 Ctrl+C 停止服务")
    print("=" * 50)
    uvicorn.run(app, host="0.0.0.0", port=8001)
