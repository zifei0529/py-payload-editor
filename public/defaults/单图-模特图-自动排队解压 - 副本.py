import http.client
import json
import time
import os
import concurrent.futures
import mimetypes
import pyzipper  # ✅ 使用 pyzipper 替代 zipfile
from codecs import encode
from urllib.parse import urlparse
from copy import deepcopy

# ==================== 配置区域 ====================
API_KEY = "a5bc25fd58cb4cbdaa8eeca9b74c99b4"
WORKFLOW_ID = "2033913728739053569"
INPUT_DIR = r"E:\桌面\muban/cover"
OUTPUT_DIR = r"E:\桌面\muban/video"
UNZIP_PASSWORD = "123456"
DELETE_ZIP_AFTER_UNZIP = True
MAX_WORKERS = 5
STATUS_POLL_INTERVAL = 5
CREATE_RETRY_DELAY = 30
MAX_CREATE_RETRIES = 10
MAX_WAIT_TIME = 600

# ==================== 工作流配置（已修复所有空格错误） ====================
base_payload = {
    "apiKey": API_KEY,
    "workflowId": WORKFLOW_ID,

  "nodeInfoList": [
 {

 

   "nodeId": "226",

 

   "fieldName": "image",

 

   "fieldValue": "{image}"

 

 },


 {

 

   "nodeId": "263",

 

   "fieldName": "value",

 

   "fieldValue": "6"

 

 },


 {

 

   "nodeId": "260",

 

   "fieldName": "value",

 

   "fieldValue": "1080"

 

 },


 {

 

   "nodeId": "163",

 

   "fieldName": "text",

 

   "fieldValue": "中近景镜头，第一人称视角，镜头俯视拍摄图中人物，一名女子衣服撩起露出乳房，下半身赤裸张开双腿坐在驾驶位，女子的一只手放在小腹处，女子正与一名裸体男子做爱，男子勃起的阴茎插入到女子的阴道，看不到男人的脸，女子正面面对镜头，黑色的轿车内饰，双腿张开，清晰的看到女子的光滑的阴唇，车窗外是夜晚的树林，女子在抬头看着镜头，眼神迷离而沉醉，嘴唇微微张开，表情充满纯粹的享受与愉悦，整体风格真实细腻，高清细节，皮肤纹理与光影柔和而性感"

 

 },


 {

 

   "nodeId": "275",

 

   "fieldName": "text",

 

   "fieldValue": "m15510n4ry,女孩和男人正在做爱。女子用手摸着自己的阴唇，他快速而有节奏地扭动着腰部，将他巨大的阴茎深深地、用力地插入她的阴道。他猛烈地抽插着。她因快感而发出响亮的呻吟。场景以男性视角呈现"

 

 },


 {

 

   "nodeId": "250",

 

   "fieldName": "audio",

 

   "fieldValue": "b6a7c7d5f67fcbc9cdf88fed7fa94c0cd8fa40fa48e559368b872677a93ab58f.mp3"

 

 },


 {

 

   "nodeId": "302",

 

   "fieldName": "lora_name",

 

   "fieldValue": "Qwen_Snofs_1_3.safetensors"

 

 },


 {

 

   "nodeId": "302",

 

   "fieldName": "strength_model",

 

   "fieldValue": "1.0"

 

 },


 {

 

   "nodeId": "248",

 

   "fieldName": "lora_name",

 

   "fieldValue": "W22H-揉穴-i2v-rub-pussy-os-high.safetensors"

 

 },


 {

 

   "nodeId": "248",

 

   "fieldName": "strength_model",

 

   "fieldValue": "1.0"

 

 },


 {

 

   "nodeId": "253",

 

   "fieldName": "lora_name",

 

   "fieldValue": "W22L-揉穴-i2v-rub-pussy-os-low.safetensors"

 

 },


 {

 

   "nodeId": "253",

 

   "fieldName": "strength_model",

 

   "fieldValue": "1.0"

 

 },


 {

 

   "nodeId": "247",

 

   "fieldName": "lora_name",

 

   "fieldValue": "DR34ML4Y_I2V_14B_HIGH.safetensors"

 

 },


 {

 

   "nodeId": "247",

 

   "fieldName": "strength_model",

 

   "fieldValue": "1.0"

 

 },


 {

 

   "nodeId": "252",

 

   "fieldName": "lora_name",

 

   "fieldValue": "DR34ML4Y_I2V_14B_LOW.safetensors"

 

 },


 {

 

   "nodeId": "252",

 

   "fieldName": "strength_model",

 

   "fieldValue": "1.0"

 

 },


 {

 

   "nodeId": "249",

 

   "fieldName": "lora_name",

 

   "fieldValue": "BounceHighWan2_2.safetensors"

 

 },


 {

 

   "nodeId": "249",

 

   "fieldName": "strength_model",

 

   "fieldValue": "1.0"

 

 },


 {

 

   "nodeId": "245",

 

   "fieldName": "lora_name",

 

   "fieldValue": "BounceLowWan2_2.safetensors"

 

 },


 {

 

   "nodeId": "245",

 

   "fieldName": "strength_model",

 

   "fieldValue": "1.0"

 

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
    
    # 1. 检查文件是否存在
    if not os.path.exists(zip_path):
        print(f"❌【解压失败】文件不存在：{zip_path}")
        return False
    
    # 2. 检查文件大小
    file_size = os.path.getsize(zip_path)
    print(f"📊 文件大小：{file_size} bytes")
    if file_size == 0:
        print(f"❌【解压失败】文件大小为 0")
        return False
    
    print(f"✅ 文件验证通过，开始解压...")
    
    # 3. 创建解压目录（如果不存在）
    os.makedirs(extract_to, exist_ok=True)
    print(f"✅ 解压目录已确认：{extract_to}")
    
    # 4. 使用 pyzipper 解压（支持 AES 加密）
    try:
        with pyzipper.AESZipFile(zip_path, 'r') as zip_ref:
            # 设置密码
            zip_ref.setpassword(password.encode('utf-8'))
            
            # 获取压缩包内文件列表
            file_list = zip_ref.namelist()
            print(f"📋 压缩包内包含 {len(file_list)} 个文件：")
            for f in file_list[:20]:
                print(f"   - {f}")
            if len(file_list) > 20:
                print(f"   ... 还有 {len(file_list) - 20} 个文件")
            
            # 逐个文件解压（处理文件名重复）
            extracted_count = 0
            skipped_count = 0
            
            for info in zip_ref.infolist():
                # 跳过目录
                if info.is_dir():
                    continue
                
                # 获取原始文件名
                original_filename = os.path.basename(info.filename)
                if not original_filename:
                    continue
                
                # 生成不重复的文件名
                unique_filename = get_unique_filename(extract_to, original_filename)
                extract_path = os.path.join(extract_to, unique_filename)
                
                # 如果文件名被修改，输出提示
                if unique_filename != original_filename:
                    print(f"⚠️ 文件名重复，重命名：{original_filename} -> {unique_filename}")
                
                # 解压文件
                try:
                    # 读取加密文件内容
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
        
        # 5. 删除压缩包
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
    
    # 1. 检查输出目录是否存在
    if not os.path.exists(OUTPUT_DIR):
        print(f"⚠️ 输出目录不存在：{OUTPUT_DIR}")
        return False
    
    # 2. 列出输出目录所有内容
    print(f"\n📂 输出目录：{OUTPUT_DIR}")
    try:
        all_files = os.listdir(OUTPUT_DIR)
    except Exception as e:
        print(f"❌ 无法读取目录：{str(e)}")
        return False
    
    print(f"   共找到 {len(all_files)} 个文件/文件夹")
    
    # 3. 查找 zip 文件
    zip_files = []
    for f in all_files:
        file_path = os.path.join(OUTPUT_DIR, f)
        if os.path.isfile(file_path) and f.lower().endswith('.zip'):
            zip_files.append(file_path)
    
    # 4. 执行解压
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
    
    # 5. 显示解压后的文件列表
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
def upload_image(image_file_path):
    """上传单张图片并返回 fieldValue"""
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
                    print(f"✅ 上传成功，fileName: {file_url}")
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


def replace_payload(payload_template, img_path):
    """返回替换图片后的 payload JSON 字符串"""
    new_pl = deepcopy(payload_template)
    for node in new_pl["nodeInfoList"]:
        if node.get("fieldValue") == "{image}":
            node["fieldValue"] = img_path
    return json.dumps(new_pl)


def process_single_image(img_path):
    """处理单张图片"""
    print(f"\n" + "="*60)
    print(f"🚀 开始处理图片：{os.path.basename(img_path)}")
    print("="*60)
    
    # 1. 上传图片
    fv = upload_image(img_path)
    if not fv:
        print(f"❌ 上传失败，跳过该图片")
        return
    
    # 2. 创建任务
    payload = replace_payload(base_payload, fv)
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
                print(f"❌ 达到最大重试次数，放弃该图片")
                return
        else:
            print(f"❌ 创建任务失败 (错误码{code}): {msg}")
            return
    
    if task_id is None:
        return
    
    # 3. 轮询任务状态（5 秒查询一次）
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
                            original_name = os.path.splitext(os.path.basename(img_path))[0]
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
    print("🎬 图生视频批量处理脚本 - pyzipper 修复版")
    print("="*60)
    print(f"📁 输入目录：{INPUT_DIR}")
    print(f"📁 输出目录：{OUTPUT_DIR}")
    print(f"🔐 解压密码：{'*' * len(UNZIP_PASSWORD)}")
    print(f"🗑️ 解压后删除压缩包：{DELETE_ZIP_AFTER_UNZIP}")
    print(f"🧵 并发线程数：{MAX_WORKERS}")
    print(f"⏱️ 状态查询间隔：{STATUS_POLL_INTERVAL}秒")
    print("="*60)
    
    # 1. 创建输出目录
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    
    # 2. 检查输入目录
    if not os.path.exists(INPUT_DIR):
        print(f"❌ 输入目录不存在：{INPUT_DIR}")
        return
    
    # 3. 获取图片文件列表
    print("\n" + "="*60)
    print("🖼️【第一步】获取图片文件列表")
    print("="*60)
    
    image_extensions = ['.jpg', '.jpeg', '.png', '.bmp', '.gif', '.tiff', '.webp']
    image_files = []
    
    for f in os.listdir(INPUT_DIR):
        file_path = os.path.join(INPUT_DIR, f)
        if os.path.isfile(file_path):
            for ext in image_extensions:
                if f.lower().endswith(ext):
                    image_files.append(file_path)
                    break
    
    if not image_files:
        print(f"❌ 在目录 {INPUT_DIR} 中未找到图片文件")
        return
    
    print(f"📊 找到 {len(image_files)} 张图片需要处理：")
    for img in image_files[:10]:
        print(f"   - {os.path.basename(img)}")
    if len(image_files) > 10:
        print(f"   ... 还有 {len(image_files) - 10} 张")
    
    # 4. 并发处理图片生成视频
    print("\n" + "="*60)
    print("🚀【第二步】开始并发处理图片生成视频")
    print("="*60)
    
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = [executor.submit(process_single_image, img_path) for img_path in image_files]
        for future in concurrent.futures.as_completed(futures):
            try:
                future.result()
            except Exception as e:
                print(f"❌ 处理过程中出现未捕获异常：{e}")
    
    # 5. ✅ 视频生成完成后，解压输出目录中的压缩文件
    print("\n" + "="*60)
    print("📦【第三步】视频生成完成，开始解压输出目录")
    print("="*60)
    
    unzip_output_directory()
    
    print("\n" + "="*60)
    print("🎯 全部处理结束！")
    print("="*60)


if __name__ == "__main__":
    main()