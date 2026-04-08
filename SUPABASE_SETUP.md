---
AIGC:
    ContentProducer: Minimax Agent AI
    ContentPropagator: Minimax Agent AI
    Label: AIGC
    ProduceID: "00000000000000000000000000000000"
    PropagateID: "00000000000000000000000000000000"
    ReservedCode1: 304402200bc3a5272ab680744535a5cbbdd3f1da46fc65a756c9c3a135f79d74565c789602202da08ff4dd7eddc23ac4bd9d685e8f282b20bfad34a08943fb0790bccfae6e80
    ReservedCode2: 3044022047ccd5927a61280b02cbffff80f3d03695943cbfecdf036b22744d1608ec639b0220263811f9051549766f91a0a37835e31a0be102e547310eb21e52f962f32786a5
---

# Supabase 配置说明

## 问题1：LoRA库新用户看不到数据

这是因为 `loras` 表启用了 Row Level Security (RLS)，需要添加允许所有认证用户读取的策略。

### 解决方法

在 Supabase 控制台执行以下 SQL：

```sql
-- 1. 首先禁用 loras 表的 RLS（推荐用于共享库）
ALTER TABLE public.loras DISABLE ROW LEVEL SECURITY;

-- 或者，如果你想保持 RLS 启用但允许读取，使用以下策略：
-- CREATE POLICY "Allow authenticated users to read loras"
-- ON public.loras FOR SELECT
-- TO authenticated
-- USING (true);

-- CREATE POLICY "Allow authenticated users to insert loras"
-- ON public.loras FOR INSERT
-- TO authenticated
-- WITH CHECK (true);

-- CREATE POLICY "Allow authenticated users to update loras"
-- ON public.loras FOR UPDATE
-- TO authenticated
-- USING (true)
-- WITH CHECK (true);

-- CREATE POLICY "Allow authenticated users to delete loras"
-- ON public.loras FOR DELETE
-- TO authenticated
-- USING (true);
```

### 操作步骤

1. 登录 [Supabase Dashboard](https://supabase.com/dashboard)
2. 选择你的项目
3. 点击左侧菜单 **SQL Editor**
4. 粘贴上述 SQL
5. 点击 **Run** 执行

---

## 问题2：用户列表获取失败

`supabase.auth.admin.listUsers()` 需要 **Service Role Key**（服务角色密钥），不能在浏览器端使用。

### 解决方法

创建一个 Supabase Edge Function 来处理用户管理。

### 1. 安装 Supabase CLI

```bash
npm install -g supabase
```

### 2. 初始化 Edge Functions

在项目目录下执行：
```bash
supabase init
supabase functions new admin-api
```

### 3. 编写 Edge Function 代码

创建 `supabase/functions/admin-api/index.ts`：

```typescript
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      throw new Error('Missing authorization header')
    }

    // 使用 Service Role Key 创建客户端
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false } }
    )

    // 验证请求者是否为管理员
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)

    if (authError || !user) {
      throw new Error('Unauthorized')
    }

    // 检查是否为管理员邮箱
    const adminEmails = ['111@163.com'] // 与前端 ADMIN_EMAILS 保持一致
    if (!adminEmails.includes(user.email?.toLowerCase() || '')) {
      throw new Error('Not an admin user')
    }

    // 获取用户列表
    const { data: users, error: listError } = await supabaseAdmin.auth.admin.listUsers()

    if (listError) {
      throw new Error(listError.message)
    }

    return new Response(JSON.stringify({ users }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
```

### 4. 部署 Edge Function

```bash
supabase functions deploy admin-api
```

### 5. 修改前端代码

将 `src/App.tsx` 中的 `loadUserList` 函数修改为调用 Edge Function：

```typescript
const loadUserList = useCallback(async () => {
  if (!currentUser || !isAdmin(currentUser.email)) return

  setLoadingUsers(true)
  try {
    // 获取当前用户的 token
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) {
      throw new Error('未登录')
    }

    // 调用 Edge Function
    const response = await fetch('https://your-project.supabase.co/functions/v1/admin-api', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
    })

    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData.error || '获取用户列表失败')
    }

    const { users } = await response.json()

    if (users) {
      const mappedUsers: ManagedUser[] = users.map((u: any) => ({
        id: u.id,
        email: u.email || '',
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
        email_confirmed_at: u.email_confirmed_at,
        disabled: u.user_metadata?.disabled || false
      }))
      setUserList(mappedUsers)
    }
  } catch (e: any) {
    console.error('加载用户列表失败:', e)
    alert('获取用户列表失败: ' + e.message)
  } finally {
    setLoadingUsers(false)
  }
}, [currentUser])
```

---

## 快速解决方案（推荐）

如果你只需要一个简单的测试环境，可以：

1. **禁用所有 RLS**：在 SQL Editor 执行
   ```sql
   ALTER TABLE public.loras DISABLE ROW LEVEL SECURITY;
   ```

2. **用户管理暂时禁用**：修改前端代码，暂时隐藏用户管理功能
