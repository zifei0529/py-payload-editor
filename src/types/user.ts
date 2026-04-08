// 用户角色定义
export enum UserRole {
  SUPER_ADMIN = 'super_admin',
  ADMIN = 'admin',
  EDITOR = 'editor',
  VIEWER = 'viewer',
  USER = 'user'
}

// 权限定义
export enum UserPermission {
  // 用户管理权限
  MANAGE_USERS = 'manage_users',
  VIEW_USERS = 'view_users',
  CREATE_USERS = 'create_users',
  EDIT_USERS = 'edit_users',
  DELETE_USERS = 'delete_users',
  
  // 内容管理权限
  MANAGE_CONTENT = 'manage_content',
  UPLOAD_FILES = 'upload_files',
  EXECUTE_SCRIPTS = 'execute_scripts',
  MANAGE_TEMPLATES = 'manage_templates',
  
  // 系统管理权限
  MANAGE_SYSTEM = 'manage_system',
  VIEW_LOGS = 'view_logs',
  MANAGE_SETTINGS = 'manage_settings'
}

// 角色到权限的映射
export const RolePermissions: Record<UserRole, UserPermission[]> = {
  [UserRole.SUPER_ADMIN]: [
    UserPermission.MANAGE_USERS,
    UserPermission.VIEW_USERS,
    UserPermission.CREATE_USERS,
    UserPermission.EDIT_USERS,
    UserPermission.DELETE_USERS,
    UserPermission.MANAGE_CONTENT,
    UserPermission.UPLOAD_FILES,
    UserPermission.EXECUTE_SCRIPTS,
    UserPermission.MANAGE_TEMPLATES,
    UserPermission.MANAGE_SYSTEM,
    UserPermission.VIEW_LOGS,
    UserPermission.MANAGE_SETTINGS
  ],
  [UserRole.ADMIN]: [
    UserPermission.MANAGE_USERS,
    UserPermission.VIEW_USERS,
    UserPermission.CREATE_USERS,
    UserPermission.EDIT_USERS,
    UserPermission.DELETE_USERS,
    UserPermission.MANAGE_CONTENT,
    UserPermission.UPLOAD_FILES,
    UserPermission.EXECUTE_SCRIPTS,
    UserPermission.MANAGE_TEMPLATES
  ],
  [UserRole.EDITOR]: [
    UserPermission.MANAGE_CONTENT,
    UserPermission.UPLOAD_FILES,
    UserPermission.EXECUTE_SCRIPTS,
    UserPermission.MANAGE_TEMPLATES
  ],
  [UserRole.VIEWER]: [
    UserPermission.VIEW_USERS
  ],
  [UserRole.USER]: [
    UserPermission.UPLOAD_FILES,
    UserPermission.EXECUTE_SCRIPTS
  ]
}

// 用户接口（用于管理）
export interface ManagedUser {
  id: string
  email: string
  nickname?: string  // 用户昵称
  created_at: string
  last_sign_in_at: string | null
  email_confirmed_at: string | null
  disabled?: boolean
  role?: string
  permissions?: string[]
  user_metadata?: any
}

// 创建用户表单
export interface CreateUserForm {
  email: string
  nickname: string  // 用户昵称
  password: string
  confirmPassword: string
  role: UserRole
  sendInvite: boolean
  customPermissions?: UserPermission[]
}

// 更新用户表单
export interface UpdateUserForm {
  nickname?: string  // 用户昵称
  email?: string
  role?: UserRole
  disabled?: boolean
  customPermissions?: UserPermission[]
}

// 用户筛选选项
export interface UserFilterOptions {
  role?: UserRole
  disabled?: boolean
  emailConfirmed?: boolean
  search?: string
}

// 用户统计
export interface UserStats {
  total: number
  byRole: Record<UserRole, number>
  active: number
  disabled: number
  verified: number
  unverified: number
}

// 检查用户是否有权限
// adminEmails 用于兼容旧的邮箱白名单方式
export function hasPermission(user: ManagedUser | null, permission: UserPermission, adminEmails?: string[]): boolean {
  if (!user) return false
  
  const userMeta = user.user_metadata as any
  
  // 检查是否被禁用
  if (userMeta?.disabled) return false
  
  // 首先检查邮箱白名单（向后兼容）
  if (adminEmails && adminEmails.length > 0) {
    const userEmail = user.email?.toLowerCase()
    if (userEmail && adminEmails.some(email => email.toLowerCase() === userEmail)) {
      return true
    }
  }
  
  // 检查角色权限
  const userRole = userMeta?.role || user.role
  if (userRole === UserRole.SUPER_ADMIN || userRole === UserRole.ADMIN) {
    return true
  }
  
  // 检查特定权限
  const userPermissions = userMeta?.permissions || user.permissions
  if (userPermissions?.includes(permission)) {
    return true
  }
  
  return false
}

// 检查用户是否有角色
export function hasRole(user: ManagedUser | null, role: UserRole): boolean {
  if (!user) return false
  const userMeta = user.user_metadata as any
  const userRole = userMeta?.role || user.role
  return userRole === role
}

// 获取用户显示角色
export function getUserDisplayRole(role: string | UserRole): string {
  const roleMap: Record<string, string> = {
    [UserRole.SUPER_ADMIN]: '超级管理员',
    [UserRole.ADMIN]: '管理员',
    [UserRole.EDITOR]: '编辑者',
    [UserRole.VIEWER]: '查看者',
    [UserRole.USER]: '普通用户'
  }
  return roleMap[role as string] || String(role)
}

// 获取用户显示权限
export function getUserDisplayPermission(permission: UserPermission): string {
  const permissionMap: Record<UserPermission, string> = {
    [UserPermission.MANAGE_USERS]: '管理用户',
    [UserPermission.VIEW_USERS]: '查看用户',
    [UserPermission.CREATE_USERS]: '创建用户',
    [UserPermission.EDIT_USERS]: '编辑用户',
    [UserPermission.DELETE_USERS]: '删除用户',
    [UserPermission.MANAGE_CONTENT]: '管理内容',
    [UserPermission.UPLOAD_FILES]: '上传文件',
    [UserPermission.EXECUTE_SCRIPTS]: '执行脚本',
    [UserPermission.MANAGE_TEMPLATES]: '管理模板',
    [UserPermission.MANAGE_SYSTEM]: '管理系统',
    [UserPermission.VIEW_LOGS]: '查看日志',
    [UserPermission.MANAGE_SETTINGS]: '管理设置'
  }
  return permissionMap[permission] || permission
}
