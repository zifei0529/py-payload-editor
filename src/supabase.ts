import { createClient, SupabaseClient, User } from '@supabase/supabase-js'

const supabaseUrl = 'https://htthazwxubumzqvpbygq.supabase.co'
const supabaseKey = 'sb_publishable_-IVGMl51WK2d1lmd2_Veyg_jnywV0iM'

// 添加调试日志
console.log('Supabase 配置:', { supabaseUrl, hasKey: !!supabaseKey })

export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,  // 启用会话持久化
    autoRefreshToken: true
  },
  global: {
    headers: {
      'apikey': supabaseKey
    }
  }
})

// 获取当前用户
export async function getCurrentUser(): Promise<User | null> {
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

// 获取会话
export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession()
  return session
}

// 注册（禁用邮箱验证，自动创建已验证用户）
export async function signUp(email: string, password: string) {
  // 尝试直接注册
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: undefined,  // 不重定向到邮箱验证
      data: {
        email_confirmed: true  // 标记为已验证
      }
    }
  })

  // 如果注册成功但需要验证，自动登录
  if (!error && data.user && !data.session) {
    // 使用 signInWithPassword 尝试登录
    const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (loginError) {
      return { data: loginData, error: loginError }
    }
    return { data: loginData, error: null }
  }

  return { data, error }
}

// 登录
export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  return { data, error }
}

// 登出
export async function signOut() {
  const { error } = await supabase.auth.signOut()
  return { error }
}

// 监听认证状态变化
export function onAuthStateChange(callback: (user: User | null) => void) {
  return supabase.auth.onAuthStateChange((_, session) => {
    callback(session?.user ?? null)
  })
}

// 测试连接
export async function testConnection(): Promise<{ success: boolean; error?: string; tableExists?: boolean }> {
  try {
    console.log('测试 Supabase 连接...')

    const { data, error } = await supabase
      .from('loras')
      .select('id')
      .limit(1)

    if (error) {
      console.error('Supabase 错误:', error)

      if (error.code === '42P01') {
        return { success: false, error: '表不存在，请在 Supabase 控制台创建 loras 表', tableExists: false }
      }
      if (error.code === 'PGRST204') {
        return { success: false, error: '列不存在，请检查表结构', tableExists: true }
      }
      if (error.message?.includes('No API key')) {
        return { success: false, error: 'API Key 无效' }
      }

      return { success: false, error: error.message || '未知错误' }
    }

    console.log('Supabase 连接成功!')
    return { success: true, tableExists: true }
  } catch (e: any) {
    console.error('连接异常:', e)
    return { success: false, error: e.message || '网络错误' }
  }
}
