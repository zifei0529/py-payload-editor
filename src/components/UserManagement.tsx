import { useState, useEffect, useCallback } from 'react'
import { 
  Users, Shield, UserPlus, Edit3, Trash2, Ban, CheckCircle, Mail, Lock, RefreshCw, 
  Search, Filter, Download, Upload, Eye, EyeOff, Key, Save, X, AlertCircle, ChevronDown,
  UserCheck, UserX, Clock, Calendar, Hash, Globe, Settings, Star, Crown, User
} from 'lucide-react'
import { 
  ManagedUser, UserRole, UserPermission, RolePermissions, 
  hasPermission, hasRole, getUserDisplayRole, getUserDisplayPermission,
  CreateUserForm, UpdateUserForm, UserFilterOptions, UserStats
} from '@/types/user'
import { cn } from '@/lib/utils'

// 后端 API 地址
const API_BASE_URL = 'http://localhost:8001'

// 管理员邮箱白名单
const ADMIN_EMAILS: string[] = [
  '111@163.com',  // 替换为你的管理员邮箱
]

// 检查是否为管理员邮箱
const isAdminEmail = (email: string | undefined): boolean => {
  if (!email) return false
  return ADMIN_EMAILS.some(e => e.toLowerCase() === email.toLowerCase())
}

interface UserManagementProps {
  currentUser: ManagedUser | null
  onLoadUsers?: () => void
  onUserUpdated?: () => void
}

export default function UserManagement({ currentUser, onLoadUsers, onUserUpdated }: UserManagementProps) {
  // 状态管理
  const [userList, setUserList] = useState<ManagedUser[]>([])
  const [loading, setLoading] = useState(false)
  const [stats, setStats] = useState<UserStats>({
    total: 0,
    byRole: {
      [UserRole.SUPER_ADMIN]: 0,
      [UserRole.ADMIN]: 0,
      [UserRole.EDITOR]: 0,
      [UserRole.VIEWER]: 0,
      [UserRole.USER]: 0
    },
    active: 0,
    disabled: 0,
    verified: 0,
    unverified: 0
  })
  
  const [filters, setFilters] = useState<UserFilterOptions>({})
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showBulkActions, setShowBulkActions] = useState(false)
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  
  // 表单状态
  const [createForm, setCreateForm] = useState<CreateUserForm>({
    email: '',
    nickname: '',
    password: '',
    confirmPassword: '',
    role: UserRole.USER,
    sendInvite: false
  })
  
  const [editForm, setEditForm] = useState<UpdateUserForm>({})
  
  // 加载用户列表
  const loadUsers = useCallback(async () => {
    if (!currentUser || !hasPermission(currentUser, UserPermission.VIEW_USERS, ADMIN_EMAILS)) {
      setError('没有查看用户的权限')
      return
    }
    
    setLoading(true)
    setError(null)
    
    try {
      // 通过后端 API 获取用户列表
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 10000) // 10秒超时
      
      const response = await fetch(`${API_BASE_URL}/api/users`, {
        signal: controller.signal
      })
      
      clearTimeout(timeoutId)
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: response.statusText }))
        throw new Error(errorData.detail || `请求失败: ${response.status}`)
      }
      
      const data = await response.json()
      
      if (data.users) {
        const mappedUsers: ManagedUser[] = data.users.map((u: any) => {
          const userMeta = u.user_metadata || {}
          // 如果用户在管理员白名单中，强制设置为超级管理员
          const email = u.email || ''
          let role = userMeta.role
          if (isAdminEmail(email) && !role) {
            role = UserRole.SUPER_ADMIN
          } else if (!role) {
            role = UserRole.USER
          }
          const permissions = userMeta.permissions || RolePermissions[role as UserRole] || []
          
          return {
            id: u.id,
            email: email,
            nickname: userMeta.nickname || '',  // 昵称
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at,
            email_confirmed_at: u.email_confirmed_at,
            disabled: userMeta.disabled || false,
            role,
            permissions,
            user_metadata: { ...userMeta, role }
          }
        })
        
        setUserList(mappedUsers)
        updateStats(mappedUsers)
        
        if (onLoadUsers) {
          onLoadUsers()
        }
      }
    } catch (err: any) {
      // 检查是否是取消请求（超时或主动取消）
      if (err.name === 'AbortError') {
        setError('请求超时，请检查后端服务是否运行在 http://localhost:8001')
      } else {
        setError(`加载用户列表失败: ${err.message}`)
      }
      console.error('加载用户列表失败:', err)
    } finally {
      setLoading(false)
    }
  }, [currentUser, onLoadUsers])
  
  // 更新统计信息
  const updateStats = useCallback((users: ManagedUser[]) => {
    const stats: UserStats = {
      total: users.length,
      byRole: {
        [UserRole.SUPER_ADMIN]: 0,
        [UserRole.ADMIN]: 0,
        [UserRole.EDITOR]: 0,
        [UserRole.VIEWER]: 0,
        [UserRole.USER]: 0
      },
      active: 0,
      disabled: 0,
      verified: 0,
      unverified: 0
    }
    
    users.forEach(user => {
      stats.byRole[user.role] = (stats.byRole[user.role] || 0) + 1
      
      if (user.disabled) {
        stats.disabled++
      } else {
        stats.active++
      }
      
      if (user.email_confirmed_at) {
        stats.verified++
      } else {
        stats.unverified++
      }
    })
    
    setStats(stats)
  }, [])
  
  // 初始化加载
  useEffect(() => {
    // 先检查后端服务是否可达
    const checkBackend = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}`, {
          method: 'GET',
          signal: AbortSignal.timeout(5000)
        })
        console.log('✅ 后端服务正常')
      } catch (err) {
        console.error('❌ 后端服务不可达:', err)
        setError(`后端服务不可达 (${API_BASE_URL})，请确保Python后端服务已启动`)
        setLoading(false)
        return
      }
      loadUsers()
    }
    checkBackend()
  }, [loadUsers])
  
  // 过滤用户列表
  const filteredUsers = userList.filter(user => {
    // 搜索过滤
    if (searchTerm && !user.email.toLowerCase().includes(searchTerm.toLowerCase())) {
      return false
    }
    
    // 角色过滤
    if (filters.role && user.role !== filters.role) {
      return false
    }
    
    // 状态过滤
    if (filters.disabled !== undefined && user.disabled !== filters.disabled) {
      return false
    }
    
    // 邮箱验证过滤
    if (filters.emailConfirmed !== undefined) {
      const isConfirmed = !!user.email_confirmed_at
      if (filters.emailConfirmed !== isConfirmed) {
        return false
      }
    }
    
    return true
  })
  
  // 创建用户
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    
    // 表单验证
    if (!createForm.email || !createForm.password) {
      setError('邮箱和密码不能为空')
      return
    }
    
    if (createForm.password !== createForm.confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }
    
    if (createForm.password.length < 6) {
      setError('密码至少需要6个字符')
      return
    }
    
    if (!hasPermission(currentUser, UserPermission.CREATE_USERS, ADMIN_EMAILS)) {
      setError('没有创建用户的权限')
      return
    }
    
    try {
      // 通过后端 API 创建用户
      const response = await fetch(`${API_BASE_URL}/api/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email: createForm.email,
          nickname: createForm.nickname,
          password: createForm.password,
          role: createForm.role,
          permissions: createForm.customPermissions || RolePermissions[createForm.role],
          email_confirm: !createForm.sendInvite,
          disabled: false
        })
      })
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: response.statusText }))
        throw new Error(errorData.detail || `创建失败: ${response.status}`)
      }
      
      setSuccess(`用户 ${createForm.email} 创建成功`)
      setCreateForm({
        email: '',
        nickname: '',
        password: '',
        confirmPassword: '',
        role: UserRole.USER,
        sendInvite: false
      })
      setShowCreateModal(false)
      
      // 重新加载用户列表
      await loadUsers()
      
      if (onUserUpdated) {
        onUserUpdated()
      }
    } catch (err: any) {
      setError(`创建用户失败: ${err.message}`)
    }
  }
  
  // 更新用户
  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    
    if (!selectedUser) {
      setError('未选择用户')
      return
    }
    
    if (!hasPermission(currentUser, UserPermission.EDIT_USERS, ADMIN_EMAILS)) {
      setError('没有编辑用户的权限')
      return
    }
    
    // 不能编辑自己的角色（安全考虑）
    if (selectedUser.id === currentUser?.id && editForm.role && editForm.role !== selectedUser.role) {
      setError('不能修改自己的角色')
      return
    }
    
    try {
      const updates: any = {}
      
      // 更新昵称
      if (editForm.nickname !== undefined) {
        updates.nickname = editForm.nickname
      }
      
      if (editForm.role !== undefined) {
        updates.role = editForm.role
        // 更新权限为角色默认权限
        updates.permissions = editForm.customPermissions || RolePermissions[editForm.role]
      }
      
      if (editForm.disabled !== undefined) {
        updates.disabled = editForm.disabled
      }
      
      // 通过后端 API 更新用户
      const response = await fetch(`${API_BASE_URL}/api/users/${selectedUser.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(updates)
      })
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: response.statusText }))
        throw new Error(errorData.detail || `更新失败: ${response.status}`)
      }
      
      setSuccess(`用户 ${selectedUser.email} 更新成功`)
      setSelectedUser(null)
      setEditForm({})
      setShowEditModal(false)
      
      // 重新加载用户列表
      await loadUsers()
      
      if (onUserUpdated) {
        onUserUpdated()
      }
    } catch (err: any) {
      setError(`更新用户失败: ${err.message}`)
    }
  }
  
  // 删除用户
  const handleDeleteUser = async (userId: string) => {
    if (!hasPermission(currentUser, UserPermission.DELETE_USERS, ADMIN_EMAILS)) {
      setError('没有删除用户的权限')
      return
    }
    
    // 不能删除自己
    if (userId === currentUser?.id) {
      setError('不能删除自己的账号')
      return
    }
    
    if (!confirm('确定要删除此用户吗？此操作不可恢复！')) {
      return
    }
    
    try {
      // 通过后端 API 删除用户
      const response = await fetch(`${API_BASE_URL}/api/users/${userId}`, {
        method: 'DELETE'
      })
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: response.statusText }))
        throw new Error(errorData.detail || `删除失败: ${response.status}`)
      }
      
      setSuccess('用户删除成功')
      setShowDeleteConfirm(false)
      
      // 重新加载用户列表
      await loadUsers()
      
      if (onUserUpdated) {
        onUserUpdated()
      }
    } catch (err: any) {
      setError(`删除用户失败: ${err.message}`)
    }
  }
  
  // 切换用户状态
  const toggleUserStatus = async (userId: string, disable: boolean) => {
    if (!hasPermission(currentUser, UserPermission.EDIT_USERS, ADMIN_EMAILS)) {
      setError('没有修改用户状态的权限')
      return
    }
    
    // 不能禁用自己
    if (userId === currentUser?.id && disable) {
      setError('不能禁用自己的账号')
      return
    }
    
    try {
      // 通过后端 API 更新用户状态
      const response = await fetch(`${API_BASE_URL}/api/users/${userId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ disabled: disable })
      })
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: response.statusText }))
        throw new Error(errorData.detail || `操作失败: ${response.status}`)
      }
      
      setSuccess(`用户已${disable ? '禁用' : '启用'}`)
      
      // 重新加载用户列表
      await loadUsers()
      
      if (onUserUpdated) {
        onUserUpdated()
      }
    } catch (err: any) {
      setError(`操作失败: ${err.message}`)
    }
  }
  
  // 批量操作
  const handleBulkAction = async (action: 'enable' | 'disable' | 'delete') => {
    if (selectedUsers.size === 0) {
      setError('请先选择用户')
      return
    }
    
    const userIds = Array.from(selectedUsers)
    
    // 检查是否包含自己
    if (userIds.includes(currentUser?.id || '') && (action === 'disable' || action === 'delete')) {
      setError('不能对自己执行此操作')
      return
    }
    
    if (action === 'delete' && !hasPermission(currentUser, UserPermission.DELETE_USERS, ADMIN_EMAILS)) {
      setError('没有删除用户的权限')
      return
    }
    
    if ((action === 'enable' || action === 'disable') && !hasPermission(currentUser, UserPermission.EDIT_USERS, ADMIN_EMAILS)) {
      setError('没有修改用户状态的权限')
      return
    }
    
    try {
      if (action === 'delete') {
        if (!confirm(`确定要删除 ${userIds.length} 个用户吗？此操作不可恢复！`)) {
          return
        }
        
        for (const userId of userIds) {
          await fetch(`${API_BASE_URL}/api/users/${userId}`, {
            method: 'DELETE'
          })
        }
        
        setSuccess(`${userIds.length} 个用户删除成功`)
      } else {
        const disable = action === 'disable'
        
        for (const userId of userIds) {
          await fetch(`${API_BASE_URL}/api/users/${userId}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ disabled: disable })
          })
        }
        
        setSuccess(`${userIds.length} 个用户已${disable ? '禁用' : '启用'}`)
      }
      
      // 清空选择
      setSelectedUsers(new Set())
      setShowBulkActions(false)
      
      // 重新加载用户列表
      await loadUsers()
      
      if (onUserUpdated) {
        onUserUpdated()
      }
    } catch (err: any) {
      setError(`批量操作失败: ${err.message}`)
    }
  }
  
  // 导出用户数据
  const exportUsers = () => {
    const data = filteredUsers.map(user => ({
      昵称: user.nickname || '',
      邮箱: user.email,
      角色: getUserDisplayRole(user.role),
      状态: user.disabled ? '已禁用' : '正常',
      邮箱验证: user.email_confirmed_at ? '已验证' : '未验证',
      注册时间: new Date(user.created_at).toLocaleString('zh-CN'),
      最后登录: user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString('zh-CN') : '从未登录',
      权限: (user.permissions || []).map(p => getUserDisplayPermission(p as UserPermission)).join(', ')
    }))
    
    const csv = [
      Object.keys(data[0] || {}).join(','),
      ...data.map(row => Object.values(row).map(v => `"${v}"`).join(','))
    ].join('\n')
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `users_${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }
  
  // 获取角色图标
  const getRoleIcon = (role: UserRole) => {
    switch (role) {
      case UserRole.SUPER_ADMIN:
        return <Crown className="w-4 h-4 text-yellow-600" />
      case UserRole.ADMIN:
        return <Shield className="w-4 h-4 text-blue-600" />
      case UserRole.EDITOR:
        return <Edit3 className="w-4 h-4 text-green-600" />
      case UserRole.VIEWER:
        return <Eye className="w-4 h-4 text-purple-600" />
      default:
        return <User className="w-4 h-4 text-gray-600" />
    }
  }
  
  // 格式化时间
  const formatTime = (time: string | null) => {
    if (!time) return '-'
    return new Date(time).toLocaleString('zh-CN')
  }
  
  // 如果没有权限，显示提示
  if (!currentUser || !hasPermission(currentUser, UserPermission.VIEW_USERS, ADMIN_EMAILS)) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center bg-white rounded-xl shadow-lg p-8 max-w-md">
          <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-br from-red-500 to-pink-600 rounded-full flex items-center justify-center">
            <Ban className="w-8 h-8 text-white" />
          </div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">权限不足</h2>
          <p className="text-gray-500">您没有查看用户管理的权限</p>
        </div>
      </div>
    )
  }
  
  return (
    <div className="h-full flex flex-col bg-white rounded-xl shadow-md overflow-hidden">
      {/* 头部 */}
      <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-600 to-indigo-600">
        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <Shield className="w-6 h-6 mr-3 text-white" />
            <h2 className="text-xl font-semibold text-white">用户管理系统</h2>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={loadUsers}
              disabled={loading}
              className="flex items-center px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg transition-colors text-sm"
            >
              <RefreshCw className={`w-4 h-4 mr-1 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </button>
            {hasPermission(currentUser, UserPermission.CREATE_USERS) && (
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center px-4 py-2 bg-white text-blue-600 rounded-lg hover:bg-gray-100 transition-colors text-sm font-medium"
              >
                <UserPlus className="w-4 h-4 mr-2" />
                添加用户
              </button>
            )}
          </div>
        </div>
      </div>
      
      {/* 统计卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 p-4 border-b bg-gray-50">
        <div className="bg-white rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500">总用户数</p>
              <p className="text-xl font-bold text-gray-800">{stats.total}</p>
            </div>
            <Users className="w-8 h-8 text-blue-500" />
          </div>
        </div>
        
        <div className="bg-white rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500">活跃用户</p>
              <p className="text-xl font-bold text-green-600">{stats.active}</p>
            </div>
            <UserCheck className="w-8 h-8 text-green-500" />
          </div>
        </div>
        
        <div className="bg-white rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500">禁用用户</p>
              <p className="text-xl font-bold text-red-600">{stats.disabled}</p>
            </div>
            <UserX className="w-8 h-8 text-red-500" />
          </div>
        </div>
        
        <div className="bg-white rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500">已验证邮箱</p>
              <p className="text-xl font-bold text-green-600">{stats.verified}</p>
            </div>
            <Mail className="w-8 h-8 text-green-500" />
          </div>
        </div>
        
        <div className="bg-white rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500">管理员</p>
              <p className="text-xl font-bold text-purple-600">{stats.byRole[UserRole.ADMIN] + stats.byRole[UserRole.SUPER_ADMIN]}</p>
            </div>
            <Shield className="w-8 h-8 text-purple-500" />
          </div>
        </div>
        
        <div className="bg-white rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500">编辑者</p>
              <p className="text-xl font-bold text-blue-600">{stats.byRole[UserRole.EDITOR]}</p>
            </div>
            <Edit3 className="w-8 h-8 text-blue-500" />
          </div>
        </div>
      </div>
      
      {/* 工具栏 */}
      <div className="px-4 py-3 border-b bg-gray-50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          {/* 搜索框 */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索用户邮箱..."
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          
          {/* 筛选按钮 */}
          <div className="relative">
            <button
              onClick={() => setFilters(filters.role ? {} : { role: UserRole.ADMIN })}
              className={`flex items-center px-3 py-2 border rounded-lg text-sm ${
                filters.role 
                  ? 'bg-blue-50 border-blue-500 text-blue-600' 
                  : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Filter className="w-4 h-4 mr-2" />
              筛选
              {filters.role && (
                <span className="ml-2 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-xs">
                  {getUserDisplayRole(filters.role)}
                </span>
              )}
            </button>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {/* 批量操作 */}
          {selectedUsers.size > 0 && (
            <div className="flex items-center gap-2 mr-2">
              <span className="text-sm text-gray-600">已选择 {selectedUsers.size} 个用户</span>
              <button
                onClick={() => setShowBulkActions(!showBulkActions)}
                className="px-3 py-1.5 bg-blue-100 text-blue-700 rounded-lg text-sm hover:bg-blue-200 flex items-center"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
          
          {/* 导出按钮 */}
          <button
            onClick={exportUsers}
            className="flex items-center px-3 py-2 border border-gray-300 bg-white rounded-lg text-sm text-gray-700 hover:bg-gray-50"
          >
            <Download className="w-4 h-4 mr-2" />
            导出
          </button>
        </div>
      </div>
      
      {/* 批量操作菜单 */}
      {showBulkActions && (
        <div className="px-4 py-2 border-b bg-blue-50 flex items-center gap-2">
          <span className="text-sm text-blue-700">批量操作:</span>
          <button
            onClick={() => handleBulkAction('enable')}
            className="px-3 py-1 bg-green-100 text-green-700 rounded text-sm hover:bg-green-200 flex items-center"
          >
            <CheckCircle className="w-3 h-3 mr-1" />
            启用
          </button>
          <button
            onClick={() => handleBulkAction('disable')}
            className="px-3 py-1 bg-orange-100 text-orange-700 rounded text-sm hover:bg-orange-200 flex items-center"
          >
            <Ban className="w-3 h-3 mr-1" />
            禁用
          </button>
          {hasPermission(currentUser, UserPermission.DELETE_USERS) && (
            <button
              onClick={() => handleBulkAction('delete')}
              className="px-3 py-1 bg-red-100 text-red-700 rounded text-sm hover:bg-red-200 flex items-center"
            >
              <Trash2 className="w-3 h-3 mr-1" />
              删除
            </button>
          )}
          <button
            onClick={() => {
              setSelectedUsers(new Set())
              setShowBulkActions(false)
            }}
            className="px-3 py-1 bg-gray-100 text-gray-700 rounded text-sm hover:bg-gray-200 ml-auto"
          >
            取消选择
          </button>
        </div>
      )}
      
      {/* 错误/成功提示 */}
      {(error || success) && (
        <div className={cn(
          "px-4 py-3 border-b flex items-center",
          error ? "bg-red-50 border-red-200 text-red-700" : "bg-green-50 border-green-200 text-green-700"
        )}>
          {error ? (
            <>
              <AlertCircle className="w-5 h-5 mr-2 flex-shrink-0" />
              <span className="text-sm">{error}</span>
            </>
          ) : (
            <>
              <CheckCircle className="w-5 h-5 mr-2 flex-shrink-0" />
              <span className="text-sm">{success}</span>
            </>
          )}
          <button
            onClick={() => {
              setError(null)
              setSuccess(null)
            }}
            className="ml-auto p-1 hover:bg-white/50 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      
      {/* 用户列表 */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
            <span className="ml-3 text-gray-500">加载用户列表...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <Users className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>{searchTerm || filters.role ? '未找到匹配的用户' : '暂无注册用户'}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b">
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    <input
                      type="checkbox"
                      checked={selectedUsers.size === filteredUsers.length && filteredUsers.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedUsers(new Set(filteredUsers.map(u => u.id)))
                        } else {
                          setSelectedUsers(new Set())
                        }
                      }}
                      className="w-4 h-4 text-blue-600 rounded"
                    />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">昵称</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">邮箱</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">角色</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">注册时间</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">状态</th>
                  <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredUsers.map(user => (
                  <tr 
                    key={user.id} 
                    className={cn(
                      "hover:bg-gray-50",
                      user.disabled && "opacity-60",
                      selectedUsers.has(user.id) && "bg-blue-50"
                    )}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedUsers.has(user.id)}
                        onChange={(e) => {
                          const newSelected = new Set(selectedUsers)
                          if (e.target.checked) {
                            newSelected.add(user.id)
                          } else {
                            newSelected.delete(user.id)
                          }
                          setSelectedUsers(newSelected)
                        }}
                        className="w-4 h-4 text-blue-600 rounded"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900">
                        {user.nickname || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm text-gray-900">{user.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center">
                        {getRoleIcon(user.role as UserRole)}
                        <span className="ml-2 text-sm text-gray-700">{getUserDisplayRole(user.role)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {formatTime(user.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      {user.disabled ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                          <Ban className="w-3 h-3 mr-1" />
                          已禁用
                        </span>
                      ) : user.email_confirmed_at ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                          <CheckCircle className="w-3 h-3 mr-1" />
                          正常
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                          <AlertCircle className="w-3 h-3 mr-1" />
                          未验证
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {hasPermission(currentUser, UserPermission.EDIT_USERS, ADMIN_EMAILS) && (
                          <>
                            {user.disabled ? (
                              <button
                                onClick={() => toggleUserStatus(user.id, false)}
                                className="px-3 py-1 bg-green-500 hover:bg-green-600 text-white rounded text-xs font-medium transition-colors flex items-center"
                                title="启用用户"
                              >
                                <CheckCircle className="w-3 h-3 mr-1" />
                              </button>
                            ) : (
                              <button
                                onClick={() => toggleUserStatus(user.id, true)}
                                className="px-3 py-1 bg-orange-500 hover:bg-orange-600 text-white rounded text-xs font-medium transition-colors flex items-center"
                                title="禁用用户"
                              >
                                <Ban className="w-3 h-3 mr-1" />
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setSelectedUser(user)
                                setEditForm({
                                  nickname: user.nickname || '',
                                  role: user.role as UserRole,
                                  disabled: user.disabled
                                })
                                setShowEditModal(true)
                              }}
                              className="px-3 py-1 bg-blue-500 hover:bg-blue-600 text-white rounded text-xs font-medium transition-colors flex items-center"
                              title="编辑用户"
                            >
                              <Edit3 className="w-3 h-3 mr-1" />
                            </button>
                          </>
                        )}
                        {hasPermission(currentUser, UserPermission.DELETE_USERS, ADMIN_EMAILS) && user.id !== currentUser?.id && (
                          <button
                            onClick={() => {
                              setSelectedUser(user)
                              setShowDeleteConfirm(true)
                            }}
                            className="px-3 py-1 bg-red-500 hover:bg-red-600 text-white rounded text-xs font-medium transition-colors flex items-center"
                            title="删除用户"
                          >
                            <Trash2 className="w-3 h-3 mr-1" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      
      {/* 分页和统计 */}
      <div className="px-4 py-3 border-t bg-gray-50 flex items-center justify-between text-sm text-gray-500">
        <span>
          显示 <span className="font-medium">{filteredUsers.length}</span> 个用户
          {searchTerm && <span className="ml-2">(搜索: "{searchTerm}")</span>}
        </span>
        <span>
          总共 <span className="font-medium">{userList.length}</span> 个用户
        </span>
      </div>
      
      {/* 创建用户弹窗 */}
      {showCreateModal && (
        <CreateUserModal
          form={createForm}
          onChange={setCreateForm}
          onSubmit={handleCreateUser}
          onClose={() => {
            setShowCreateModal(false)
            setCreateForm({
              email: '',
              nickname: '',
              password: '',
              confirmPassword: '',
              role: UserRole.USER,
              sendInvite: false
            })
          }}
          currentUser={currentUser}
        />
      )}
      
      {/* 编辑用户弹窗 */}
      {showEditModal && selectedUser && (
        <EditUserModal
          user={selectedUser}
          form={editForm}
          onChange={setEditForm}
          onSubmit={handleUpdateUser}
          onClose={() => {
            setShowEditModal(false)
            setSelectedUser(null)
            setEditForm({})
          }}
          currentUser={currentUser}
        />
      )}
      
      {/* 删除确认弹窗 */}
      {showDeleteConfirm && selectedUser && (
        <DeleteConfirmModal
          user={selectedUser}
          onConfirm={() => handleDeleteUser(selectedUser.id)}
          onClose={() => {
            setShowDeleteConfirm(false)
            setSelectedUser(null)
          }}
        />
      )}
    </div>
  )
}

// 创建用户弹窗组件
interface CreateUserModalProps {
  form: CreateUserForm
  onChange: (form: CreateUserForm) => void
  onSubmit: (e: React.FormEvent) => void
  onClose: () => void
  currentUser: ManagedUser | null
}

function CreateUserModal({ form, onChange, onSubmit, onClose, currentUser }: CreateUserModalProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  
  const canAssignRole = (role: UserRole) => {
    if (!currentUser) return false
    
    // 如果当前用户在管理员邮箱白名单中，可以分配任何角色
    if (isAdminEmail(currentUser.email)) return true
    
    // 超级管理员可以分配任何角色
    if (hasRole(currentUser, UserRole.SUPER_ADMIN)) return true
    
    // 管理员不能分配超级管理员角色
    if (hasRole(currentUser, UserRole.ADMIN) && role === UserRole.SUPER_ADMIN) return false
    
    // 管理员可以分配管理员及以下角色
    if (hasRole(currentUser, UserRole.ADMIN)) return true
    
    // 其他角色不能分配任何角色
    return false
  }
  
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b bg-gradient-to-r from-green-600 to-emerald-600">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white flex items-center">
              <UserPlus className="w-5 h-5 mr-2" />
              添加新用户
            </h3>
            <button
              onClick={onClose}
              className="p-1 hover:bg-white/20 rounded transition-colors"
            >
              <X className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>
        
        <form onSubmit={onSubmit} className="p-6 space-y-4">
          {/* 邮箱 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Mail className="w-4 h-4 inline mr-1" />
              邮箱地址 <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => onChange({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500"
              placeholder="user@example.com"
              required
            />
          </div>
          
          {/* 昵称 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <User className="w-4 h-4 inline mr-1" />
              用户昵称
            </label>
            <input
              type="text"
              value={form.nickname}
              onChange={(e) => onChange({ ...form, nickname: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500"
              placeholder="输入用户昵称（可选）"
            />
          </div>
          
          {/* 密码 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Lock className="w-4 h-4 inline mr-1" />
              密码 <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={form.password}
                onChange={(e) => onChange({ ...form, password: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 pr-10"
                placeholder="至少6个字符"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          
          {/* 确认密码 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Lock className="w-4 h-4 inline mr-1" />
              确认密码 <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showConfirmPassword ? "text" : "password"}
                value={form.confirmPassword}
                onChange={(e) => onChange({ ...form, confirmPassword: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 pr-10"
                placeholder="再次输入密码"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          
          {/* 角色选择 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Shield className="w-4 h-4 inline mr-1" />
              用户角色
            </label>
            <div className="grid grid-cols-2 gap-2">
              {Object.values(UserRole).map(role => (
                <button
                  key={role}
                  type="button"
                  onClick={() => canAssignRole(role) && onChange({ ...form, role })}
                  disabled={!canAssignRole(role)}
                  className={cn(
                    "px-3 py-2 border rounded-lg text-sm text-left transition-colors",
                    form.role === role
                      ? "bg-blue-50 border-blue-500 text-blue-600"
                      : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50",
                    !canAssignRole(role) && "opacity-50 cursor-not-allowed"
                  )}
                >
                  <div className="flex items-center">
                    {getUserDisplayRole(role)}
                    {!canAssignRole(role) && (
                      <span className="ml-auto text-xs text-gray-400">无权限</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-500">
              当前选择: {getUserDisplayRole(form.role)}
            </p>
          </div>
          
          {/* 发送邀请邮件 */}
          <div className="flex items-center">
            <input
              type="checkbox"
              id="sendInvite"
              checked={form.sendInvite}
              onChange={(e) => onChange({ ...form, sendInvite: e.target.checked })}
              className="w-4 h-4 text-blue-600 rounded"
            />
            <label htmlFor="sendInvite" className="ml-2 text-sm text-gray-700">
              发送邀请邮件（用户需要验证邮箱）
            </label>
          </div>
          
          {/* 提示信息 */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700">
            <p className="font-medium mb-1">权限说明:</p>
            <ul className="text-xs space-y-0.5">
              {RolePermissions[form.role]?.map(permission => (
                <li key={permission}>• {getUserDisplayPermission(permission)}</li>
              ))}
            </ul>
          </div>
        </form>
        
        <div className="px-6 py-4 bg-gray-50 border-t flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors text-sm flex items-center"
          >
            <UserPlus className="w-4 h-4 mr-1" />
            创建用户
          </button>
        </div>
      </div>
    </div>
  )
}

// 编辑用户弹窗组件
interface EditUserModalProps {
  user: ManagedUser
  form: UpdateUserForm
  onChange: (form: UpdateUserForm) => void
  onSubmit: (e: React.FormEvent) => void
  onClose: () => void
  currentUser: ManagedUser | null
}

function EditUserModal({ user, form, onChange, onSubmit, onClose, currentUser }: EditUserModalProps) {
  const canAssignRole = (role: UserRole) => {
    if (!currentUser) return false
    if (user.id === currentUser.id) return false // 不能修改自己的角色
    
    // 如果当前用户在管理员邮箱白名单中，可以分配任何角色
    if (isAdminEmail(currentUser.email)) return true
    
    // 超级管理员可以分配任何角色
    if (hasRole(currentUser, UserRole.SUPER_ADMIN)) return true
    
    // 管理员不能分配超级管理员角色
    if (hasRole(currentUser, UserRole.ADMIN) && role === UserRole.SUPER_ADMIN) return false
    
    // 管理员可以分配管理员及以下角色
    if (hasRole(currentUser, UserRole.ADMIN)) return true
    
    // 其他角色不能分配任何角色
    return false
  }
  
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-600 to-indigo-600">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white flex items-center">
              <Edit3 className="w-5 h-5 mr-2" />
              编辑用户: {user.email}
            </h3>
            <button
              onClick={onClose}
              className="p-1 hover:bg-white/20 rounded transition-colors"
            >
              <X className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>
        
        <form onSubmit={onSubmit} className="p-6 space-y-4">
          {/* 当前信息 */}
          <div className="bg-gray-50 rounded-lg p-3">
            <p className="text-xs text-gray-500 mb-1">当前信息</p>
            <div className="text-sm">
              <div className="flex items-center mb-1">
                <span className="w-20 text-gray-600">邮箱:</span>
                <span className="font-medium">{user.email}</span>
              </div>
              <div className="flex items-center mb-1">
                <span className="w-20 text-gray-600">昵称:</span>
                <span className="font-medium">{user.nickname || '-'}</span>
              </div>
              <div className="flex items-center mb-1">
                <span className="w-20 text-gray-600">角色:</span>
                <span className="font-medium">{getUserDisplayRole(user.role)}</span>
              </div>
              <div className="flex items-center">
                <span className="w-20 text-gray-600">状态:</span>
                <span className={cn(
                  "font-medium",
                  user.disabled ? "text-red-600" : "text-green-600"
                )}>
                  {user.disabled ? '已禁用' : '正常'}
                </span>
              </div>
            </div>
          </div>
          
          {/* 昵称输入 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <User className="w-4 h-4 inline mr-1" />
              用户昵称
            </label>
            <input
              type="text"
              value={form.nickname || ''}
              onChange={(e) => onChange({ ...form, nickname: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              placeholder="输入用户昵称（可选）"
            />
          </div>
          
          {/* 角色选择 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Shield className="w-4 h-4 inline mr-1" />
              更新角色
            </label>
            <div className="grid grid-cols-2 gap-2">
              {Object.values(UserRole).map(role => (
                <button
                  key={role}
                  type="button"
                  onClick={() => canAssignRole(role) && onChange({ ...form, role })}
                  disabled={!canAssignRole(role)}
                  className={cn(
                    "px-3 py-2 border rounded-lg text-sm text-left transition-colors",
                    (form.role === role || (!form.role && user.role === role))
                      ? "bg-blue-50 border-blue-500 text-blue-600"
                      : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50",
                    !canAssignRole(role) && "opacity-50 cursor-not-allowed"
                  )}
                >
                  <div className="flex items-center">
                    {getUserDisplayRole(role)}
                    {!canAssignRole(role) && (
                      <span className="ml-auto text-xs text-gray-400">
                        {user.id === currentUser?.id ? '自己' : '无权限'}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
          
          {/* 状态切换 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Ban className="w-4 h-4 inline mr-1" />
              用户状态
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...form, disabled: false })}
                disabled={user.id === currentUser?.id}
                className={cn(
                  "flex-1 px-3 py-2 border rounded-lg text-sm transition-colors",
                  (form.disabled === false || (form.disabled === undefined && !user.disabled))
                    ? "bg-green-50 border-green-500 text-green-600"
                    : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50",
                  user.id === currentUser?.id && "opacity-50 cursor-not-allowed"
                )}
              >
                <div className="flex items-center justify-center">
                  <CheckCircle className="w-4 h-4 mr-2" />
                  启用
                  {user.id === currentUser?.id && (
                    <span className="ml-auto text-xs text-gray-400">自己</span>
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...form, disabled: true })}
                disabled={user.id === currentUser?.id}
                className={cn(
                  "flex-1 px-3 py-2 border rounded-lg text-sm transition-colors",
                  form.disabled === true
                    ? "bg-red-50 border-red-500 text-red-600"
                    : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50",
                  user.id === currentUser?.id && "opacity-50 cursor-not-allowed"
                )}
              >
                <div className="flex items-center justify-center">
                  <Ban className="w-4 h-4 mr-2" />
                  禁用
                  {user.id === currentUser?.id && (
                    <span className="ml-auto text-xs text-gray-400">自己</span>
                  )}
                </div>
              </button>
            </div>
          </div>
          
          {/* 提示信息 */}
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm text-yellow-700">
            <AlertCircle className="w-4 h-4 inline mr-1" />
            注意: 修改角色后，用户的权限将更新为该角色的默认权限
          </div>
        </form>
        
        <div className="px-6 py-4 bg-gray-50 border-t flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm flex items-center"
          >
            <Save className="w-4 h-4 mr-1" />
            保存更改
          </button>
        </div>
      </div>
    </div>
  )
}

// 删除确认弹窗组件
interface DeleteConfirmModalProps {
  user: ManagedUser
  onConfirm: () => void
  onClose: () => void
}

function DeleteConfirmModal({ user, onConfirm, onClose }: DeleteConfirmModalProps) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b bg-gradient-to-r from-red-600 to-pink-600">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white flex items-center">
              <Trash2 className="w-5 h-5 mr-2" />
              确认删除用户
            </h3>
            <button
              onClick={onClose}
              className="p-1 hover:bg-white/20 rounded transition-colors"
            >
              <X className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>
        
        <div className="p-6">
          <div className="flex items-center justify-center mb-4">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center">
              <Trash2 className="w-8 h-8 text-red-600" />
            </div>
          </div>
          
          <div className="text-center mb-6">
            <h4 className="text-lg font-medium text-gray-800 mb-2">确定要删除此用户吗？</h4>
            <p className="text-gray-600 mb-2">
              用户: <span className="font-medium text-red-600">{user.email}</span>
            </p>
            <p className="text-sm text-gray-500">
              角色: {getUserDisplayRole(user.role)} | 注册时间: {new Date(user.created_at).toLocaleDateString('zh-CN')}
            </p>
          </div>
          
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
            <div className="flex items-start">
              <AlertCircle className="w-5 h-5 text-red-600 mr-2 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-red-700">
                <p className="font-medium mb-1">警告:</p>
                <ul className="space-y-1">
                  <li>• 此操作不可恢复</li>
                  <li>• 用户的所有数据将被删除</li>
                  <li>• 用户将无法再登录系统</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
        
        <div className="px-6 py-4 bg-gray-50 border-t flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors text-sm flex items-center"
          >
            <Trash2 className="w-4 h-4 mr-1" />
            确认删除
          </button>
        </div>
      </div>
    </div>
  )
}