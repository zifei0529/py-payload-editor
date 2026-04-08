# ==================== 自动安装依赖库 ====================
def check_and_install_dependencies():
    """检查并自动安装必需的依赖库"""
    import subprocess
    import sys
    required_packages = ['pyzipper']
    missing_packages = []

    print("\n" + "="*60)
    print("🔧 检查依赖库...")
    print("="*60)

    for package in required_packages:
        try:
            __import__(package)
            print(f"✅ {package} 已安装")
        except ImportError:
            print(f"⚠️ {package} 未安装")
            missing_packages.append(package)

    if missing_packages:
        print(f"\n📦 需要安装以下依赖库：{', '.join(missing_packages)}")
        print("⏳ 正在自动安装...")
        
        try:
            subprocess.check_call([sys.executable, "-m", "pip", "install", *missing_packages])
            print(f"✅ 依赖库安装成功！")
            
            for package in missing_packages:
                __import__(package)
            
            print("✅ 所有依赖库已就绪")
            
        except subprocess.CalledProcessError as e:
            print(f"❌ 安装失败：{str(e)}")
            print("\n💡 请手动运行以下命令安装：")
            for package in missing_packages:
                print(f"   pip install {package}")
            input("\n按回车键退出...")
            sys.exit(1)
        except Exception as e:
            print(f"❌ 安装异常：{str(e)}")
            input("\n按回车键退出...")
            sys.exit(1)
    else:
        print("\n✅ 所有依赖库已就绪")

    print("="*60)

# 在导入 pyzipper 之前先检查安装
check_and_install_dependencies()

# ==================== 正式导入 ====================
import http.client
import json
import time
import os
import concurrent.futures
import mimetypes
import pyzipper
from codecs import encode
from urllib.parse import urlparse
from copy import deepcopy

# ==================== 配置区域 ====================
API_KEY = "f75c756f19934e34923036f2fe130626"
WORKFLOW_ID = "2039613696346951681"
OUTPUT_DIR = r"E:\桌面\muban/video"
UNZIP_PASSWORD = "123456"
DELETE_ZIP_AFTER_UNZIP = True
MAX_WORKERS = 5
STATUS_POLL_INTERVAL = 5
CREATE_RETRY_DELAY = 30
MAX_CREATE_RETRIES = 10
MAX_WAIT_TIME = 600

# ==================== 双图像 URL 列表（替代输入目录 1 和目录 2） ====================
field_values = [
    ("api/55b541cb459dd5b1cd0952f91b15857d62782144b2fe90bfb964dc185a50714b.png", "81ce31595e75975143dc13365ef889b5e07a3f9e80c86edda4b4ae714decbf32.png"),
    # 其他已注释的对，如需处理可取消注释
    # ("api/977e461c75436b5b3483faf99fa699faad7587142d4ccf5a197914e74110b03e.png", "292ae51c89e87216055706364075267b17e389c7caebceaf6a88c00f794f634f.png"),
    # ("api/4a9b1569531cfe3b248d90c6cc3ce6989deb61abf6a4d5af5332685d63c0cf89.png", "04264e76697a06e47c1f5a039ae93936bb285facdf57857e2fb602d0355af508.png"),
    # ("api/2c25a8df3116a95c10a2b36d6190b728ec4f45ead8e05e745cba64bdcfedef93.png", "a1425a4b68037fb2680331fb12ad2621b05618744e71f6146dcb98e45daf33b8.png"),
    # ("api/c2a7f2479f0c47d527d4fa693d046b95ebe5b33b1bd706f3e4a59eb09a3d9c0a.png", "a54878833b04d50c3c0b092fa687edf7dce2a9021ee2de0c641e8b9d94d1b9e9.png")
]

# ==================== 工作流配置（已修复所有空格错误） ====================
base_payload = {
    "apiKey": API_KEY,
    "workflowId": WORKFLOW_ID,
    "nodeInfoList": [
        {
            "nodeId": "636",
            "fieldName": "image",
            "fieldValue": "{image1}"
        },
        {
            "nodeId": "635",
            "fieldName": "image",
            "fieldValue": "{image2}"
        },
        {
            "nodeId": "641",
            "fieldName": "text",
            "fieldValue": "图片提示词近景，男女面对面站在一起"
        },
        {
            "nodeId": "593",
            "fieldName": "value",
            "fieldValue": "5"
        },
        {
            "nodeId": "643",
            "fieldName": "lora_name",
            "fieldValue": "remove_her_cloths_qwen_edit_2509_v2_000005250.safetensors"
        },
        {
            "nodeId": "643",
            "fieldName": "strength_model",
            "fieldValue": "0.0"
        },
        {
            "nodeId": "645",
            "fieldName": "text",
            "fieldValue": "视频提示词：男人对女人说：“i love you”，女人温柔的说：“I LOVE YOU TOO ”然后他们深情的接吻，嘴唇不断的呼吸吮吸着，深吻，男女紧紧拥抱在一起，男子手抚摸着女子的背部，镜头360度环绕拍摄他们的接吻，"
        },
        {
            "nodeId": "646",
            "fieldName": "lora_name",
            "fieldValue": "phr00t-povnsfw-v1.safetensors"
        },
        {
            "nodeId": "646",
            "fieldName": "strength_model",
            "fieldValue": "0.0"
        }
    ]
}

headers = {
    'Host': 'www.runninghub.cn',
    'Content-Type': 'application/json'
}


# ==================== 解压功能（使用 pyzipper 支持 AES 加密） ====================
def get_unique_filename(extract_to, filename):
    """生成不重复的文件名"""
    base_path = os.path.join(extract_to, filename)
    if not os.path.exists(base_path):
        return filename
    
    name, ext = os.path.splitext(filename)
    counter = 1
    while True:
        new_filename = f"{name}_{counter}{ext}"
        new_path = os.path.join(extract_to, new_filename)
        if not os.path.exists(new_path):
            return new_filename
        counter += 1


def unzip_single_file(zip_path, extract_to, password=UNZIP_PASSWORD):
    """解压单个压缩文件（使用 pyzipper 支持 AES 加密）"""
    print("\n" + "="*60)
    print(f"📦【解压任务】开始处理")
    print("="*60)
    print(f"   压缩文件：{os.path.basename(zip_path)}")
    print(f"   完整路径：{zip_path}")
    print(f"   解压目录：{extract_to}")
    print(f"   解压密码：{'*' * len(password)}")
    print("="*60)
    
    if not os.path.exists(zip_path):
        print(f"❌【解压失败】文件不存在：{zip_path}")
        return False
    
    file_size = os.path.getsize(zip_path)
    print(f"📊 文件大小：{file_size} bytes")
    if file_size == 0:
        print(f"❌【解压失败】文件大小为 0")
        return False
    
    print(f"✅ 文件验证通过，开始解压...")
    
    os.makedirs(extract_to, exist_ok=True)
    print(f"✅ 解压目录已确认：{extract_to}")
    
    try:
        with pyzipper.AESZipFile(zip_path, 'r') as zip_ref:
            zip_ref.setpassword(password.encode('utf-8'))
            
            file_list = zip_ref.namelist()
            print(f"📋 压缩包内包含 {len(file_list)} 个文件：")
            for f in file_list[:20]:
                print(f"   - {f}")
            if len(file_list) > 20:
                print(f"   ... 还有 {len(file_list) - 20} 个文件")
            
            extracted_count = 0
            skipped_count = 0
            
            for info in zip_ref.infolist():
                if info.is_dir():
                    continue
                
                original_filename = os.path.basename(info.filename)
                if not original_filename:
                    continue
                
                unique_filename = get_unique_filename(extract_to, original_filename)
                extract_path = os.path.join(extract_to, unique_filename)
                
                if unique_filename != original_filename:
                    print(f"⚠️ 文件名重复，重命名：{original_filename} -> {unique_filename}")
                
                try:
                    data = zip_ref.read(info.filename)
                    with open(extract_path, 'wb') as f:
                        f.write(data)
                    
                    extracted_count += 1
                    print(f"   ✅ 解压：{unique_filename} ({os.path.getsize(extract_path)} bytes)")
                    
                except RuntimeError as e:
                    if "password" in str(e).lower():
                        print(f"   ❌ 密码错误：{original_filename}")
                        return False
                    else:
                        print(f"   ⚠️ 跳过：{original_filename} ({str(e)})")
                        skipped_count += 1
            
            print(f"\n✅【解压完成】成功：{extracted_count} 个，跳过：{skipped_count} 个")
        
        if DELETE_ZIP_AFTER_UNZIP:
            try:
                os.remove(zip_path)
                print(f"🗑️ 已删除压缩包：{os.path.basename(zip_path)}")
            except Exception as e:
                print(f"⚠️ 删除压缩包失败：{str(e)}")
        
        return True
        
    except pyzipper.BadZipFile as e:
        print(f"❌【解压失败】损坏的 ZIP 文件：{str(e)}")
        return False
    except Exception as e:
        print(f"❌【解压失败】异常：{type(e).__name__} - {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def unzip_output_directory():
    """解压输出目录中的压缩文件（视频生成完成后执行）"""
    print("\n" + "="*60)
    print("📦【最后一步】解压输出目录中的压缩文件")
    print("="*60)
    
    if not os.path.exists(OUTPUT_DIR):
        print(f"⚠️ 输出目录不存在：{OUTPUT_DIR}")
        return False
    
    print(f"\n📂 输出目录：{OUTPUT_DIR}")
    try:
        all_files = os.listdir(OUTPUT_DIR)
    except Exception as e:
        print(f"❌ 无法读取目录：{str(e)}")
        return False
    
    print(f"   共找到 {len(all_files)} 个文件/文件夹")
    
    zip_files = []
    for f in all_files:
        file_path = os.path.join(OUTPUT_DIR, f)
        if os.path.isfile(file_path) and f.lower().endswith('.zip'):
            zip_files.append(file_path)
    
    if zip_files:
        print(f"\n📊 发现 {len(zip_files)} 个 ZIP 压缩文件需要解压：")
        for zf in zip_files:
            print(f"   - {os.path.basename(zf)}")
        
        print(f"\n▶️ 开始解压到：{OUTPUT_DIR}")
        success_count = 0
        fail_count = 0
        
        for zip_file in zip_files:
            print(f"\n{'='*60}")
            print(f"处理：{os.path.basename(zip_file)}")
            print(f"{'='*60}")
            
            if unzip_single_file(zip_file, OUTPUT_DIR):
                success_count += 1
                print(f"✅ 解压成功")
            else:
                fail_count += 1
                print(f"❌ 解压失败")
            
            time.sleep(0.5)
        
        print(f"\n" + "="*60)
        print(f"📊【解压统计】成功：{success_count} 个，失败：{fail_count} 个")
        print("="*60)
    else:
        print(f"\nℹ️ 输出目录中未发现 .zip 压缩文件")
    
    print(f"\n📂 解压后输出目录内容：")
    try:
        final_files = os.listdir(OUTPUT_DIR)
        video_files = [f for f in final_files if f.lower().endswith('.mp4')]
        print(f"   共 {len(final_files)} 个文件/文件夹")
        print(f"   其中视频文件：{len(video_files)} 个")
        for f in video_files[:20]:
            file_path = os.path.join(OUTPUT_DIR, f)
            size = os.path.getsize(file_path) if os.path.isfile(file_path) else 0
            print(f"   - {f} ({size} bytes)")
        if len(video_files) > 20:
            print(f"   ... 还有 {len(video_files) - 20} 个视频文件")
    except Exception as e:
        print(f"   ⚠️ 无法读取目录：{str(e)}")
    
    return True


# ==================== API 功能（已修复所有语法错误） ====================
def create_task(payload):
    """创建任务"""
    conn = http.client.HTTPSConnection("www.runninghub.cn")
    try:
        conn.request("POST", "/task/openapi/create", payload, headers)
        res = conn.getresponse()
        data = res.read().decode("utf-8")
        return json.loads(data)
    except Exception as e:
        print(f"❌ 创建任务异常：{str(e)}")
        return {"code": -1, "msg": str(e)}
    finally:
        conn.close()


def check_task_status(api_key, task_id):
    """检查任务状态"""
    try:
        conn = http.client.HTTPSConnection("www.runninghub.cn")
        payload = json.dumps({
            "apiKey": api_key,
            "taskId": task_id
        })
        conn.request("POST", "/task/openapi/status", payload, headers)
        res = conn.getresponse()
        data = res.read().decode("utf-8")
        
        if not data:
            return {"code": -1, "msg": "空响应内容", "data": {}}
        
        return json.loads(data)
    except Exception as e:
        return {"code": -1, "msg": str(e), "data": {}}
    finally:
        conn.close()


def get_task_output(api_key, task_id):
    """获取任务输出"""
    conn = http.client.HTTPSConnection("www.runninghub.cn")
    try:
        payload = json.dumps({
            "apiKey": api_key,
            "taskId": task_id
        })
        conn.request("POST", "/task/openapi/outputs", payload, headers)
        res = conn.getresponse()
        data = res.read().decode("utf-8")
        return json.loads(data)
    except Exception as e:
        return {"code": -1, "msg": str(e)}
    finally:
        conn.close()


def download_file(url, save_path, api_key, max_retries=3, retry_delay=5):
    """下载文件"""
    try:
        parsed_url = urlparse(url)
        download_headers = {
            'Host': parsed_url.netloc,
            'apiKey': api_key
        }
        retries = 0
        
        while retries < max_retries:
            if parsed_url.scheme == 'https':
                conn = http.client.HTTPSConnection(parsed_url.netloc)
            else:
                conn = http.client.HTTPConnection(parsed_url.netloc)
            
            path = parsed_url.path
            if parsed_url.query:
                path += '?' + parsed_url.query
            
            conn.request("GET", path, headers=download_headers)
            res = conn.getresponse()
            
            if 300 <= res.status < 400:
                redirect_url = res.headers.get('Location')
                if not redirect_url:
                    return False
                parsed_url = urlparse(redirect_url)
                conn.close()
                retries += 1
                continue
            
            if res.status < 200 or res.status >= 300:
                return False
            
            total_bytes = 0
            with open(save_path, 'wb') as f:
                while True:
                    chunk = res.read(8192)
                    if not chunk:
                        break
                    f.write(chunk)
                    total_bytes += len(chunk)
            
            conn.close()
            file_size = os.path.getsize(save_path)
            
            if file_size == 0 or total_bytes == 0:
                retries += 1
                time.sleep(retry_delay)
                continue
            
            return True
        
        return False
    
    except Exception as e:
        return False


def replace_payload(payload_template, img1_url, img2_url):
    """替换 payload 中的两个图像占位符"""
    new_pl = deepcopy(payload_template)
    for node in new_pl["nodeInfoList"]:
        if node.get("fieldValue") == "{image1}":
            node["fieldValue"] = img1_url
        elif node.get("fieldValue") == "{image2}":
            node["fieldValue"] = img2_url
    return json.dumps(new_pl)


def process_single_pair(img1_url, img2_url, index):
    """处理一对图片 URL（跳过上传，直接使用 URL）"""
    print(f"\n" + "="*60)
    print(f"🚀 开始处理图片对 #{index+1}")
    print(f"   图片 1: {os.path.basename(img1_url)}")
    print(f"   图片 2: {os.path.basename(img2_url)}")
    print("="*60)
    
    # ✅ 跳过上传步骤，直接使用 field_values 中的 URL
    fv1 = img1_url
    fv2 = img2_url
    print(f"✅ 使用预定义图片 1 URL: {fv1}")
    print(f"✅ 使用预定义图片 2 URL: {fv2}")
    
    # 用两个 URL 替换 payload 中的占位符
    print(f"\n📋 替换 payload 占位符...")
    payload = replace_payload(base_payload, fv1, fv2)
    
    # 创建任务
    task_id = None
    
    for attempt in range(MAX_CREATE_RETRIES):
        resp = create_task(payload)
        code = resp.get("code")
        msg = resp.get("msg", "未知错误")
        
        if code == 0:
            task_id = resp["data"]["taskId"]
            print(f"✅ 任务创建成功，taskId: {task_id}")
            break
        elif code in (415, 421):
            wait_time = CREATE_RETRY_DELAY * (attempt + 1)
            print(f"⏳ 排队中，第 {attempt+1}/{MAX_CREATE_RETRIES} 次重试，等待 {wait_time} 秒...")
            if attempt < MAX_CREATE_RETRIES - 1:
                time.sleep(wait_time)
            else:
                print(f"❌ 达到最大重试次数，放弃该图片对")
                return
        else:
            print(f"❌ 创建任务失败 (错误码{code}): {msg}")
            return
    
    if task_id is None:
        return
    
    # 轮询任务状态（5 秒查询一次）
    start_time = time.time()
    while True:
        if time.time() - start_time > MAX_WAIT_TIME:
            print(f"⚠️ 任务 {task_id} 轮询超时")
            break
        
        st = check_task_status(API_KEY, task_id)
        code = st.get("code")
        data = st.get("data")
        
        if code == 0:
            if isinstance(data, str):
                state = data
            else:
                break
            
            print(f"📊 任务 {task_id} 状态：{state}")
            
            if state == "SUCCESS":
                out_resp = get_task_output(API_KEY, task_id)
                if out_resp.get("code") == 0:
                    output_data = out_resp.get("data")
                    if output_data and isinstance(output_data, list) and len(output_data) > 0:
                        url = output_data[0].get("fileUrl")
                        if url:
                            # 使用图片 1 的文件名作为基础
                            original_name = os.path.splitext(os.path.basename(img1_url))[0]
                            _, ext = os.path.splitext(urlparse(url).path)
                            save_name = f"{original_name}_result_{task_id}{ext}"
                            save_path = os.path.join(OUTPUT_DIR, save_name)
                            if download_file(url, save_path, API_KEY):
                                print(f"✅ 文件下载成功：{save_path}")
                break
            
            elif state in ["FAILED", "CANCELLED"]:
                print(f"💔 任务 {task_id} {state}")
                break
        
        elif code == 813:
            print(f"🕒 任务 {task_id} 排队中...")
        elif code == 804:
            print(f"⚙️ 任务 {task_id} 运行中...")
        elif code == 805:
            print(f"💔 任务 {task_id} 失败")
            break
        
        time.sleep(STATUS_POLL_INTERVAL)


def main():
    print("\n" + "="*60)
    print("🎬 图生视频批量处理脚本 - 预定义双图 URL 版")
    print("="*60)
    print(f"📁 输出目录：{OUTPUT_DIR}")
    print(f"🔐 解压密码：{'*' * len(UNZIP_PASSWORD)}")
    print(f"🗑️ 解压后删除压缩包：{DELETE_ZIP_AFTER_UNZIP}")
    print(f"🧵 并发线程数：{MAX_WORKERS}")
    print(f"⏱️ 状态查询间隔：{STATUS_POLL_INTERVAL}秒")
    print(f"📋 图片对数量：{len(field_values)} 对")
    print("="*60)
    
    # 创建输出目录
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    
    # 显示图片对列表
    print("\n" + "="*60)
    print("🖼️【图片对列表】")
    print("="*60)
    for i, (img1, img2) in enumerate(field_values, 1):
        print(f"   #{i}: {os.path.basename(img1)} ↔ {os.path.basename(img2)}")
    
    # 并发处理图片对生成视频
    print("\n" + "="*60)
    print("🚀【第一步】开始并发处理图片对生成视频")
    print("="*60)
    
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = [executor.submit(process_single_pair, img1, img2, idx) 
                   for idx, (img1, img2) in enumerate(field_values)]
        for future in concurrent.futures.as_completed(futures):
            try:
                future.result()
            except Exception as e:
                print(f"❌ 处理过程中出现未捕获异常：{e}")
    
    # 视频生成完成后，解压输出目录中的压缩文件
    print("\n" + "="*60)
    print("📦【第二步】视频生成完成，开始解压输出目录")
    print("="*60)
    
    unzip_output_directory()
    
    print("\n" + "="*60)
    print("🎯 全部处理结束！")
    print("="*60)


if __name__ == "__main__":
    main()