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
API_KEY = "a5bc25fd58cb4cbdaa8eeca9b74c99b4"
WORKFLOW_ID = "2033913195827564546"
INPUT_DIR1 = r"E:\桌面\muban/cover"
INPUT_DIR2 = r"E:\桌面\muban/cover2"
OUTPUT_DIR = r"E:\桌面\muban/video"
UNZIP_PASSWORD = "123456"  # 解压密码
DELETE_ZIP_AFTER_UNZIP = True  # 解压后是否删除压缩包
MAX_WORKERS = 5  # 并发线程数
STATUS_POLL_INTERVAL = 5  # 状态查询间隔（秒）
CREATE_RETRY_DELAY = 30  # 创建任务重试间隔（秒）
MAX_CREATE_RETRIES = 10  # 创建任务最大重试次数
MAX_WAIT_TIME = 600  # 任务最大等待时间（秒）

# ==================== 工作流配置（已修复所有空格错误） ====================
base_payload = {
    "apiKey": API_KEY,
    "workflowId": WORKFLOW_ID,
    "nodeInfoList": [
    {
      "nodeId": "226",
      "fieldName": "image",
      "fieldValue": "{image1}"
    },
    {
      "nodeId": "166",
      "fieldName": "image",
      "fieldValue": "{image2}"
    },
    {
      "nodeId": "263",
      "fieldName": "value",
      "fieldValue": "10"
    },
    {
      "nodeId": "260",
      "fieldName": "value",
      "fieldValue": "1080"
    },
    {
      "nodeId": "163",
      "fieldName": "text",
      "fieldValue": "近景侧面镜头，特写人物上半身，现代干净的厕所环境，明亮柔和的灯光，白色洗手台和大镜子背景。女人屁股坐在洗手台边缘，双腿分开，身体微微后仰，胸部刚好处于男人面前的高度，她穿着性感内裤赤裸上身，丰满的胸部。男人站在她面前，双手捧起女人丰满圆润的胸部，脸部靠近胸口但还未完全埋入，两人深深对视，男人表情温柔而充满渴望。女人一只手搭在男人肩上，另一只手撑在洗手台上，表情甜蜜陶醉，脸颊微微泛红。人物面部清晰一致，身材比例自然，皮肤质感细腻真实，光影柔和，细节逼真，强烈暧昧氛围"
    },
    {
      "nodeId": "275",
      "fieldName": "text",
      "fieldValue": "近景侧面开始，镜头环绕运镜（smooth cinematic orbit）围绕两人，同时向前推进，逐渐拉近画面，增强极致亲密感。最终镜头推进至特写，聚焦男人将脸深深埋入女人胸部的瞬间。男人坏笑着低下头，双手温柔却有力地捧住女人丰满的胸部，将自己的脸深深埋入柔软温暖的乳沟之中。男人脸部完全贴紧胸部，不断左右摇头来回摩挲，用脸颊和嘴唇用力挤压柔软的乳肉，并用手揉捏胸部，使胸部发生诱人变形并轻微晃动。女人表情陶醉而充满渴望，微微张开嘴唇轻声喘息。男人表情坏笑中带着强烈渴望，眼睛半闭，沉浸在胸部的柔软与温暖中。画面细节极致逼真：胸部丰满柔软的曲线与弹性清晰可见，内衣完整覆盖人物胸部，挤压变形和揉捏晃动的动态自然流畅。整体采用明亮柔和的浴室灯光，氛围充满强烈的情感张力和感官诱惑。面部细节百分百准确，强烈突出胸部被脸部深深埋入、挤压摇头摩挲的亲密互动与视觉冲击。画面充满情欲但绝不漏点，内衣保持完整覆盖人物胸部"
    },
    {
      "nodeId": "250",
      "fieldName": "audio",
      "fieldValue": "b6a7c7d5f67fcbc9cdf88fed7fa94c0cd8fa40fa48e559368b872677a93ab58f.mp3"
    },
    {
      "nodeId": "303",
      "fieldName": "lora_name",
      "fieldValue": "Qwen_Snofs_1_3.safetensors"
    },
    {
      "nodeId": "303",
      "fieldName": "strength_model",
      "fieldValue": "1.0"
    },
    {
      "nodeId": "248",
      "fieldName": "lora_name",
      "fieldValue": "WAN2.2_I2V-14B_INVISIBLEGROPE-HIGH-EPOCH23.safetensors"
    },
    {
      "nodeId": "248",
      "fieldName": "strength_model",
      "fieldValue": "1.0"
    },
    {
      "nodeId": "253",
      "fieldName": "lora_name",
      "fieldValue": "WAN2.2_I2V-14B_INVISIBLEGROPE-LOW-EPOCH25.safetensors"
    },
    {
      "nodeId": "253",
      "fieldName": "strength_model",
      "fieldValue": "1.0"
    },
    {
      "nodeId": "247",
      "fieldName": "lora_name",
      "fieldValue": "sh00tz_HN_75.safetensors"
    },
    {
      "nodeId": "247",
      "fieldName": "strength_model",
      "fieldValue": "0"
    },
    {
      "nodeId": "252",
      "fieldName": "lora_name",
      "fieldValue": "sh00tz_LN_75.safetensors"
    },
    {
      "nodeId": "252",
      "fieldName": "strength_model",
      "fieldValue": "0"
    },
    {
      "nodeId": "249",
      "fieldName": "lora_name",
      "fieldValue": "sh00tz_HN_75.safetensors"
    },
    {
      "nodeId": "249",
      "fieldName": "strength_model",
      "fieldValue": "0"
    },
    {
      "nodeId": "245",
      "fieldName": "lora_name",
      "fieldValue": "sh00tz_LN_75.safetensors"
    },
    {
      "nodeId": "245",
      "fieldName": "strength_model",
      "fieldValue": "0"
    }
    ]
}

headers = {
    'Host': 'www.runninghub.cn',
    'Content-Type': 'application/json'
}


# ==================== ✅ 图片配对功能（按顺序配对，不要求文件名一致） ====================
def pair_images(dir1, dir2):
    """从两个目录中按顺序配对图片（不要求文件名一致）"""
    print(f"\n📊 开始配对图片...")
    print(f"   目录 1: {dir1}")
    print(f"   目录 2: {dir2}")
    
    image_extensions = ['.jpg', '.jpeg', '.png', '.bmp', '.gif', '.tiff', '.webp']
    
    # 获取目录 1 的图片（按文件名排序）
    images1 = []
    for f in sorted(os.listdir(dir1)):
        if any(f.lower().endswith(ext) for ext in image_extensions):
            images1.append(os.path.join(dir1, f))
    
    # 获取目录 2 的图片（按文件名排序）
    images2 = []
    for f in sorted(os.listdir(dir2)):
        if any(f.lower().endswith(ext) for ext in image_extensions):
            images2.append(os.path.join(dir2, f))
    
    # 按顺序配对（以较少的目录为准）
    pairs = []
    min_count = min(len(images1), len(images2))
    
    for i in range(min_count):
        pairs.append((images1[i], images2[i]))
    
    print(f"   目录 1 图片数：{len(images1)}")
    print(f"   目录 2 图片数：{len(images2)}")
    print(f"   ✅ 成功配对：{len(pairs)} 对")
    
    # 显示配对详情
    print(f"\n📋 配对详情：")
    for i, (img1, img2) in enumerate(pairs[:10], 1):
        print(f"   第{i}对：{os.path.basename(img1)} ↔ {os.path.basename(img2)}")
    if len(pairs) > 10:
        print(f"   ... 还有 {len(pairs) - 10} 对")
    
    # 警告：如果数量不匹配
    if len(images1) != len(images2):
        print(f"\n⚠️ 警告：两个目录图片数量不一致")
        print(f"   目录 1 多余：{len(images1) - min_count} 张")
        print(f"   目录 2 多余：{len(images2) - min_count} 张")
        print(f"   💡 将按较少的数量配对，多余图片将被忽略")
    
    return pairs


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


# ==================== API 功能 ====================
def upload_image(image_file_path):
    """上传单张图片并返回 runninghub 上的 URL"""
    print(f"\n📤 上传图片：{os.path.basename(image_file_path)}")
    
    conn = http.client.HTTPSConnection("www.runninghub.cn")
    boundary = 'wL36Yn8afVp8Ag7AmP8qZ0SA4n1v9T'
    dataList = []
    
    dataList.append(encode('--' + boundary))
    dataList.append(encode('Content-Disposition: form-data; name="apiKey"'))
    dataList.append(encode('Content-Type: text/plain'))
    dataList.append(encode(''))
    dataList.append(encode(API_KEY))
    
    filename = os.path.basename(image_file_path)
    fileType = mimetypes.guess_type(image_file_path)[0] or 'application/octet-stream'
    dataList.append(encode('--' + boundary))
    dataList.append(encode(f'Content-Disposition: form-data; name="file"; filename="{filename}"'))
    dataList.append(encode(f'Content-Type: {fileType}'))
    dataList.append(encode(''))
    
    try:
        with open(image_file_path, 'rb') as f:
            dataList.append(f.read())
    except Exception as e:
        print(f"❌ 读取文件失败：{str(e)}")
        conn.close()
        return None
    
    dataList.append(encode('--' + boundary))
    dataList.append(encode('Content-Disposition: form-data; name="fileType"'))
    dataList.append(encode(''))
    dataList.append(encode('image'))
    
    dataList.append(encode('--' + boundary + '--'))
    dataList.append(encode(''))
    
    body = b'\r\n'.join(dataList)
    upload_headers = {
        'Host': 'www.runninghub.cn',
        'Content-type': f'multipart/form-data; boundary={boundary}'
    }
    
    try:
        conn.request("POST", "/task/openapi/upload", body, upload_headers)
        res = conn.getresponse()
        response_data = res.read().decode("utf-8")
        
        print(f"📤 上传响应状态：{res.status} {res.reason}")
        if res.status == 200:
            try:
                response_json = json.loads(response_data)
                if response_json.get("code") == 0:
                    file_url = response_json.get("data", {}).get("fileName", "")
                    print(f"✅ 上传成功，URL: {file_url}")
                    return file_url
                else:
                    print(f"❌ 上传失败：{response_json.get('msg')}")
                    return None
            except json.JSONDecodeError as e:
                print(f"❌ JSON 解析失败：{str(e)}")
                return None
        else:
            print(f"❌ 上传 HTTP 错误：{res.status} - {res.reason}")
            return None
    except Exception as e:
        print(f"❌ 上传异常：{str(e)}")
        return None
    finally:
        conn.close()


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


# ==================== 替换 Payload 函数 ====================
def replace_payload(payload_template, img1_url, img2_url):
    """替换 payload 中的两个图像占位符"""
    new_pl = deepcopy(payload_template)
    for node in new_pl["nodeInfoList"]:
        if node.get("fieldValue") == "{image1}":
            node["fieldValue"] = img1_url
        elif node.get("fieldValue") == "{image2}":
            node["fieldValue"] = img2_url
    return json.dumps(new_pl)


def process_single_pair(img_path1, img_path2):
    """处理一对图片"""
    pair_name = os.path.splitext(os.path.basename(img_path1))[0]
    print(f"\n" + "="*60)
    print(f"🚀 开始处理图片对")
    print(f"   图片 1: {os.path.basename(img_path1)}")
    print(f"   图片 2: {os.path.basename(img_path2)}")
    print("="*60)
    
    # 1. 上传第一张图片 → 获取 URL
    fv1 = upload_image(img_path1)
    if not fv1:
        print(f"❌ 图片 1 上传失败，跳过该对")
        return
    
    # 2. 上传第二张图片 → 获取 URL
    fv2 = upload_image(img_path2)
    if not fv2:
        print(f"❌ 图片 2 上传失败，跳过该对")
        return
    
    # 3. 用两个 URL 替换 payload 中的占位符
    print(f"\n📋 替换 payload 占位符...")
    payload = replace_payload(base_payload, fv1, fv2)
    
    # 4. 创建任务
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
    
    # 5. 轮询任务状态（5 秒查询一次）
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
                            _, ext = os.path.splitext(urlparse(url).path)
                            save_name = f"{pair_name}_result_{task_id}{ext}"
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
    print("🎬 图生视频批量处理脚本 - 双目录顺序配对版")
    print("="*60)
    print(f"📁 输入目录 1: {INPUT_DIR1}")
    print(f"📁 输入目录 2: {INPUT_DIR2}")
    print(f"📁 输出目录：{OUTPUT_DIR}")
    print(f"🔐 解压密码：{'*' * len(UNZIP_PASSWORD)}")
    print(f"🗑️ 解压后删除压缩包：{DELETE_ZIP_AFTER_UNZIP}")
    print(f"🧵 并发线程数：{MAX_WORKERS}")
    print(f"⏱️ 状态查询间隔：{STATUS_POLL_INTERVAL}秒")
    print("="*60)
    
    # 1. 创建输出目录
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    
    # 2. 检查输入目录
    if not os.path.exists(INPUT_DIR1):
        print(f"❌ 输入目录 1 不存在：{INPUT_DIR1}")
        return
    if not os.path.exists(INPUT_DIR2):
        print(f"❌ 输入目录 2 不存在：{INPUT_DIR2}")
        return
    
    # 3. 按顺序配对图片（不要求文件名一致）
    image_pairs = pair_images(INPUT_DIR1, INPUT_DIR2)
    if not image_pairs:
        print("❌ 未找到可配对的图片文件")
        return
    
    # 4. 并发处理图片对
    print("\n" + "="*60)
    print("🚀【第一步】开始并发处理图片对生成视频")
    print("="*60)
    
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = [executor.submit(process_single_pair, img1, img2) for img1, img2 in image_pairs]
        for future in concurrent.futures.as_completed(futures):
            try:
                future.result()
            except Exception as e:
                print(f"❌ 处理过程中出现未捕获异常：{e}")
    
    # 5. 视频生成完成后，解压输出目录中的压缩文件
    print("\n" + "="*60)
    print("📦【第二步】视频生成完成，开始解压输出目录")
    print("="*60)
    
    unzip_output_directory()
    
    print("\n" + "="*60)
    print("🎯 全部处理结束！")
    print("="*60)


if __name__ == "__main__":
    main()