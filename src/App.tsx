import { useState, useCallback, useEffect, useRef } from 'react'
import { Home, Database, Upload, FileJson, Download, FolderOpen, Edit3, Save, Trash2, Plus, Settings, X, FileCode, Eye, EyeOff, Video, Image as ImageIcon, Play, Folder, Copy, FileUp, RefreshCw, Cloud, CloudOff, User, LogOut, LogIn, UserPlus, Mail, Lock, AlertCircle, Users, Shield, Ban, CheckCircle, Terminal, Loader2 } from 'lucide-react'
import * as XLSX from 'xlsx'
import { supabase, signIn, signUp, signOut, getCurrentUser, onAuthStateChange } from './supabase'
import './App.css'
import TemplateRecords from './components/TemplateRecords'
import UserManagement from './components/UserManagement'
import { User as AuthUser } from '@supabase/supabase-js'
import { ManagedUser as NewManagedUser, UserRole, UserPermission, hasPermission } from './types/user'

// ========== Python执行服务配置 ==========
const PYTHON_API_URL = 'http://localhost:8001'

// ========== 管理员配置 ==========
// 在这里添加管理员邮箱，每个邮箱用引号括起，用逗号分隔
const ADMIN_EMAILS: string[] = [
  '111@163.com',  // 替换为你的管理员邮箱
]

// 检查是否为管理员（基于邮箱白名单）
const isAdmin = (email: string | undefined): boolean => {
  if (!email) return false
  return ADMIN_EMAILS.includes(email.toLowerCase())
}

// 检查用户权限（基于角色）
const checkUserPermission = (user: ManagedUser | null, requiredPermission?: string): boolean => {
  if (!user) return false
  if (user.disabled) return false
  
  // 首先检查邮箱白名单（向后兼容）
  if (isAdmin(user.email)) return true
  
  // 然后检查角色和权限
  if (user.role === 'super_admin' || user.role === 'admin') return true
  
  // 检查特定权限
  if (requiredPermission && user.permissions) {
    return user.permissions.includes(requiredPermission)
  }
  
  return false
}

// ========== Python执行相关类型 ==========
interface ExecuteTask {
  task_id: string
  status: string
  output: Array<{type: string; content: string; time: string}>
  start_time?: string
  fileId?: string  // 关联的文件ID
}

// 执行任务状态（支持多文件同时执行）
interface FileExecutionState {
  isExecuting: boolean
  executeTask: ExecuteTask | null
}

// ========== 类型定义 ==========
interface NodeInfo {
  nodeId: string
  fieldName: string
  fieldValue: string
}

interface ParsedPayload {
  apiKey: string
  workflowId: string
  hasWorkflowIdVariable: boolean  // 是否使用 WORKFLOW_ID 变量
  nodeInfoList: NodeInfo[]
  rawPayload: string  // 存储原始base_payload内容
}

interface UploadedFile {
  id: string
  name: string
  content: string
  fullContent: string  // 保存原始完整文件内容
  payload: ParsedPayload | null
  directories: DirectoryConfig
}

interface LoraEntry {
  id: string
  name: string
  loraName: string
  category: string
  description: string
  link: string
  preview: string
  triggerWords: string
  remoteId?: string  // Supabase 远程 ID
}

interface DirectoryConfig {
  inputDir1: string
  inputDir2: string
  outputDir: string
}

interface ManagedUser {
  id: string
  email: string
  created_at: string
  last_sign_in_at: string | null
  email_confirmed_at: string | null
  disabled: boolean  // 从 user_metadata 获取
  role?: string  // 用户角色
  permissions?: string[]  // 用户权限
  user_metadata?: any  // 原始用户元数据
}

// ========== 工作流预设类型 ==========
interface SavedWorkflow {
  id: string
  name: string
  apiKey: string
  workflowId: string
  nodeList: NodeInfo[]
  createdAt: string
}

// 辅助函数：提取节点信息（支持多行和单行JSON格式）
const extractNodeInfoFromString = (payloadStr: string): NodeInfo[] => {
  const nodeInfoList: NodeInfo[] = []

  // 移除Python注释（行内和行注释）
  const removeComments = (str: string): string => {
    let result = ''
    let i = 0
    while (i < str.length) {
      // 跳过行注释
      if (str[i] === '#') {
        while (i < str.length && str[i] !== '\n') i++
        continue
      }
      result += str[i]
      i++
    }
    return result
  }

  const cleanedStr = removeComments(payloadStr)

  // 提取所有 nodeId 值
  const nodeIdRegex = /["']?nodeId["']\s*:\s*["']?(\d+)["']?/g
  const nodeIds = [...cleanedStr.matchAll(nodeIdRegex)].map(m => m[1])

  // 提取所有 fieldName 值
  const fieldNameRegex = /["']?fieldName["']\s*:\s*["']([^"']+)["']/g
  const fieldNames = [...cleanedStr.matchAll(fieldNameRegex)].map(m => m[1])

  // 提取所有 fieldValue 值（处理引号和特殊字符）
  const fieldValueRegex = /["']?fieldValue["']\s*:\s*["']([^"']*(?:""[^"']*)*)["']/g
  const fieldValues = [...cleanedStr.matchAll(fieldValueRegex)].map(m => m[1].replace(/""/g, '"'))

  // 交替组合：nodeId, fieldName, fieldValue
  const count = Math.min(nodeIds.length, fieldNames.length, fieldValues.length)

  for (let i = 0; i < count; i++) {
    if (nodeIds[i] && fieldNames[i] && fieldValues[i] !== undefined) {
      nodeInfoList.push({
        nodeId: nodeIds[i],
        fieldName: fieldNames[i],
        fieldValue: fieldValues[i]
      })
    }
  }

  // 如果交替组合失败，尝试多行解析
  if (nodeInfoList.length === 0) {
    const lines = cleanedStr.split('\n')
    let currentNode: Partial<NodeInfo> = {}
    let expectingClose = false

    for (const line of lines) {
      const trimmed = line.trim()

      if (!trimmed) continue

      // 匹配 nodeId
      const nodeIdMatch = trimmed.match(/["']?nodeId["']?\s*:\s*["']?(\d+)["']?/)
      if (nodeIdMatch) {
        currentNode.nodeId = nodeIdMatch[1]
        continue
      }

      // 匹配 fieldName
      const fieldNameMatch = trimmed.match(/["']?fieldName["']?\s*:\s*["']([^"']+)["']?/)
      if (fieldNameMatch) {
        currentNode.fieldName = fieldNameMatch[1]
        continue
      }

      // 匹配 fieldValue（支持多行文本）
      const fieldValueMatch = trimmed.match(/["']?fieldValue["']?\s*:\s*["'](.*)["']?$/)
      if (fieldValueMatch) {
        currentNode.fieldValue = fieldValueMatch[1]
        expectingClose = true
        continue
      }

      // 检查是否结束
      if (expectingClose && (trimmed === '},' || trimmed === '}')) {
        if (currentNode.nodeId && currentNode.fieldName && currentNode.fieldValue !== undefined) {
          nodeInfoList.push({
            nodeId: currentNode.nodeId,
            fieldName: currentNode.fieldName,
            fieldValue: currentNode.fieldValue
          })
        }
        currentNode = {}
        expectingClose = false
      }
    }

    // 处理最后一个节点
    if (currentNode.nodeId && currentNode.fieldName && currentNode.fieldValue !== undefined) {
      nodeInfoList.push({
        nodeId: currentNode.nodeId,
        fieldName: currentNode.fieldName,
        fieldValue: currentNode.fieldValue
      })
    }
  }

  return nodeInfoList
}

// 解析PY文件
const parsePyFile = (content: string): ParsedPayload | null => {
  try {
    // 提取 Workflow ID - 优先从 WORKFLOW_ID 变量提取，其次从 base_payload 内的 workflowId 提取
    let workflowId = ''
    let hasWorkflowIdVariable = false

    // 匹配 WORKFLOW_ID = "123456" 或 WORKFLOW_ID = 123456 或 WORKFLOW_ID = "abc123"
    const workflowIdMatch = content.match(/WORKFLOW_ID\s*=\s*"?([^"'\n\r]*)"?/)
    if (workflowIdMatch) {
      workflowId = workflowIdMatch[1]
      hasWorkflowIdVariable = true
    }

    // 先找到 base_payload 的位置
    let startIndex = content.indexOf('base_payload = {')
    let payloadStr = ''
    let extractedApiKey = 'from_api_key_variable'

    if (startIndex === -1) {
      // 尝试匹配 base_payload={ (无空格)
      startIndex = content.indexOf('base_payload={')
    }

    if (startIndex === -1) {
      // 尝试匹配单引号格式 base_payload={'
      const altStart = content.indexOf("base_payload={'")
      if (altStart !== -1) {
        startIndex = altStart
      }
    }

    if (startIndex === -1) {
      console.error('未找到 base_payload')
      return null
    }

    // 找到 { 的位置开始计数
    let braceCount = 0
    let inString = false
    let stringChar = ''
    let end = startIndex

    for (let i = startIndex; i < content.length; i++) {
      const char = content[i]
      if (!inString && (char === '"' || char === "'")) {
        inString = true
        stringChar = char
      } else if (inString && char === stringChar && content[i-1] !== '\\') {
        inString = false
      } else if (!inString) {
        if (char === '{' || char === '[') braceCount++
        if (char === '}' || char === ']') {
          braceCount--
          if (braceCount === 0) {
            end = i + 1
            break
          }
        }
      }
    }

    payloadStr = content.substring(startIndex, end)

    if (!payloadStr) {
      console.error('无法提取 payload 内容')
      return null
    }

    // 提取 nodeInfoList
    const nodeInfoList = extractNodeInfoFromString(payloadStr)

    // 如果没有从 WORKFLOW_ID 变量找到，尝试从 payloadStr 中提取
    if (!workflowId) {
      const payloadWorkflowMatch = payloadStr.match(/["']?workflowId["']?\s*:\s*["']?([^"'\n\r]*)["']?/)
      if (payloadWorkflowMatch) {
        workflowId = payloadWorkflowMatch[1]
      }
    }

    // 提取 API Key - 优先从 API_KEY 变量，其次从 base_payload 内的 apiKey
    const apiKeyMatch = content.match(/API_KEY\s*=\s*r?["']([^"']+)["']/)
    if (apiKeyMatch) {
      extractedApiKey = apiKeyMatch[1]
    } else {
      // 从 base_payload 内部提取 apiKey
      const payloadApiKeyMatch = payloadStr.match(/["']?apiKey["']?\s*:\s*["']([^"']+)["']?/)
      if (payloadApiKeyMatch) {
        extractedApiKey = payloadApiKeyMatch[1]
      }
    }

    return {
      apiKey: extractedApiKey,
      workflowId,
      hasWorkflowIdVariable,
      nodeInfoList,
      rawPayload: payloadStr
    }
  } catch (error) {
    console.error('解析错误:', error)
    return null
  }
}

// 提取目录配置
const extractDirectories = (content: string): DirectoryConfig => {
  const dirs: DirectoryConfig = { inputDir1: '', inputDir2: '', outputDir: '' }

  // 优先匹配 INPUT_DIR1，如果不存在则匹配 INPUT_DIR
  const input1Match = content.match(/INPUT_DIR1\s*=\s*r?["']([^"']+)["']/)
  if (input1Match) {
    dirs.inputDir1 = input1Match[1]
  } else {
    // 如果没有 INPUT_DIR1，尝试匹配 INPUT_DIR
    const inputMatch = content.match(/INPUT_DIR\s*=\s*r?["']([^"']+)["']/)
    if (inputMatch) dirs.inputDir1 = inputMatch[1]
  }

  const input2Match = content.match(/INPUT_DIR2\s*=\s*r?["']([^"']+)["']/)
  if (input2Match) dirs.inputDir2 = input2Match[1]

  const outputMatch = content.match(/OUTPUT_DIR\s*=\s*r?["']([^"']+)["']/)
  if (outputMatch) dirs.outputDir = outputMatch[1]

  return dirs
}

function App() {
  // 状态管理
  const [activeTab, setActiveTab] = useState<'home' | 'lora' | 'admin' | 'templates'>('home')
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([])
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null)
  const [editedNodeList, setEditedNodeList] = useState<NodeInfo[]>([])
  const [editedApiKey, setEditedApiKey] = useState<string>('')
  const [editedWorkflowId, setEditedWorkflowId] = useState<string>('')
  const [hasWorkflowIdVariable, setHasWorkflowIdVariable] = useState<boolean>(false)
  const [directories, setDirectories] = useState<DirectoryConfig>({
    inputDir1: '',
    inputDir2: '',
    outputDir: ''
  })
  const [hasChanges, setHasChanges] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterNodeId, setFilterNodeId] = useState('')
  const [showSettings, setShowSettings] = useState(true)
  const [rawPayload, setRawPayload] = useState<string>('')

  // 用户认证状态
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authSuccess, setAuthSuccess] = useState<string | null>(null)

  // 用户管理状态
  const [userList, setUserList] = useState<ManagedUser[]>([])
  const [loadingUsers, setLoadingUsers] = useState(false)

  // 首页 LoRA 预览状态
  const [showLoraPicker, setShowLoraPicker] = useState(false)
  const [editingLoraIndex, setEditingLoraIndex] = useState<number | null>(null)
  const [loraPickerSearch, setLoraPickerSearch] = useState('')
  const [expandedLoraId, setExpandedLoraId] = useState<string | null>(null)  // 展开的合并LoRA ID

  // Python执行状态（支持多文件同时执行）
  const [executionStates, setExecutionStates] = useState<Record<string, FileExecutionState>>({})
  const [showExecuteOutput, setShowExecuteOutput] = useState(false)
  const [executeOutputHeight, setExecuteOutputHeight] = useState(128) // 执行框高度（可调节）
  const executePollingRefs = useRef<Record<string, NodeJS.Timeout | null>>({})

  // 使用 ref 保存最新状态，避免闭包问题
  const uploadedFilesRef = useRef<UploadedFile[]>(uploadedFiles)
  const editedNodeListRef = useRef<NodeInfo[]>(editedNodeList)

  // 同步 refs - 添加调试日志
  useEffect(() => {
    uploadedFilesRef.current = uploadedFiles
    console.log('[DEBUG] uploadedFiles synced:', uploadedFiles.length, 'files')
  }, [uploadedFiles])

  useEffect(() => {
    editedNodeListRef.current = editedNodeList
    console.log('[DEBUG] editedNodeList synced:', editedNodeList.length, 'nodes')
    if (editedNodeList.length > 0) {
      console.log('[DEBUG] First node fieldValue:', editedNodeList[0].fieldValue)
    }
  }, [editedNodeList])

  // 全局执行状态（兼容旧代码）
  const isExecuting = Object.values(executionStates).some(s => s.isExecuting)
  const executeTask = selectedFileId ? executionStates[selectedFileId]?.executeTask || null : Object.values(executionStates).find(s => s.executeTask)?.executeTask || null

  // API Key 和 Workflow ID 预设状态
  const [apiKeyPresets, setApiKeyPresets] = useState<string[]>([])
  const [workflowIdPresets, setWorkflowIdPresets] = useState<string[]>([])

  // 工作流预设状态
  const [savedWorkflows, setSavedWorkflows] = useState<SavedWorkflow[]>([])
  const [showSaveWorkflowModal, setShowSaveWorkflowModal] = useState(false)
  const [workflowName, setWorkflowName] = useState('')

  // 预置模板编辑状态
  const [showTemplateEditor, setShowTemplateEditor] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<{name: string; content: string; path: string} | null>(null)
  const [templateList, setTemplateList] = useState<{name: string; path: string; workflowId: string; enabled: boolean}[]>([])
  const [showTemplateOrderEditor, setShowTemplateOrderEditor] = useState(false)

  // 添加 LoRA 弹窗状态
  const [addLoraForm, setAddLoraForm] = useState({
    name: '',
    loraName: '',
    category: '',
    description: '',
    link: '',
    preview: '',
    triggerWords: ''
  })

  // 加载预置模板列表（从配置文件加载 + localStorage自定义顺序）
  const loadTemplateList = useCallback(async () => {
    try {
      // 尝试加载配置文件
      const configResponse = await fetch('/defaults/template-config.json')
      let configTemplates: {name: string; path: string; workflowId: string; enabled: boolean}[] = []

      if (configResponse.ok) {
        const config = await configResponse.json()
        configTemplates = config.templates || []
      }

      // 如果没有配置文件，使用默认模板列表
      if (configTemplates.length === 0) {
        configTemplates = [
          { name: '单图-模特图生视频', path: '单图-模特图生视频.py', workflowId: '1980218323608776706', enabled: true },
          { name: '单图-用户图生视频', path: '单图-用户图生视频.py', workflowId: '2026984729018372098', enabled: true },
          { name: '多图-模特图生视频', path: '多图-模特图生视频.py', workflowId: '', enabled: true },
          { name: '多图-用户图生视频', path: '多图-用户图生视频.py', workflowId: '', enabled: true },
          { name: 'img2video自动排队', path: 'img2video_file_fixbug自动排队.py', workflowId: '', enabled: true },
          { name: '多图自动排队', path: 'img2video_file_fixbug_多图自动排队.py', workflowId: '', enabled: true },
        ]
      }

      // 从localStorage获取自定义顺序
      const savedOrder = localStorage.getItem('templateOrder')
      const savedEnabled = localStorage.getItem('templateEnabled')

      let order: string[] = []
      let enabledMap: Record<string, boolean> = {}

      if (savedOrder) {
        order = JSON.parse(savedOrder)
      }
      if (savedEnabled) {
        enabledMap = JSON.parse(savedEnabled)
      }

      // 应用自定义顺序和启用状态
      if (order.length > 0) {
        // 按照保存的顺序排序
        configTemplates.sort((a, b) => {
          const indexA = order.indexOf(a.path)
          const indexB = order.indexOf(b.path)
          if (indexA === -1 && indexB === -1) return 0
          if (indexA === -1) return 1
          if (indexB === -1) return -1
          return indexA - indexB
        })
      }

      // 应用启用状态
      configTemplates = configTemplates.map(t => ({
        ...t,
        enabled: enabledMap[t.path] !== undefined ? enabledMap[t.path] : t.enabled
      }))

      setTemplateList(configTemplates)
    } catch (e) {
      console.error('加载模板列表失败:', e)
      // 使用默认列表
      setTemplateList([
        { name: '单图-模特图生视频', path: '单图-模特图生视频.py', workflowId: '1980218323608776706', enabled: true },
        { name: '单图-用户图生视频', path: '单图-用户图生视频.py', workflowId: '2026984729018372098', enabled: true },
      ])
    }
  }, [])

  // 扫描并更新模板列表（从 defaults 目录读取文件并更新配置）
  const scanTemplates = useCallback(async () => {
    try {
      console.log('🔄 [scanTemplates] 开始扫描 defaults 目录')
      
      // 首先加载当前配置，获取现有的模板列表
      const configResponse = await fetch('/defaults/template-config.json')
      let configTemplates: {name: string; path: string; workflowId: string; enabled: boolean}[] = []
      
      if (configResponse.ok) {
        const config = await configResponse.json()
        configTemplates = config.templates || []
      }
      
      console.log('📋 当前模板列表:', configTemplates.length, '个模板')
      
      // 为每个模板获取最新内容并更新信息
      const updatedTemplates = []
      let updatedCount = 0
      
      for (const template of configTemplates) {
        try {
          console.log(`📄 扫描模板: ${template.path}`)
          const response = await fetch(`/defaults/${template.path}`)
          
          if (!response.ok) {
            console.warn(`⚠️ 文件 ${template.path} 不存在，跳过`)
            updatedTemplates.push(template) // 保留原模板
            continue
          }
          
          const content = await response.text()
          const payload = parsePyFile(content)
          
          if (payload) {
            // 提取文件名（不带扩展名）作为模板名称
            const fileName = template.path.replace('.py', '')
            const name = template.name || fileName
            
            // 更新 workflowId
            const workflowId = payload.workflowId || template.workflowId
            
            const updatedTemplate = {
              name,
              path: template.path,
              workflowId,
              enabled: template.enabled
            }
            
            // 检查是否有更新
            if (workflowId !== template.workflowId) {
              console.log(`🆔 模板 ${template.path} workflowId 更新: ${template.workflowId} -> ${workflowId}`)
              updatedCount++
            }
            
            updatedTemplates.push(updatedTemplate)
          } else {
            console.warn(`⚠️ 无法解析文件 ${template.path}，保留原配置`)
            updatedTemplates.push(template)
          }
        } catch (error) {
          console.error(`❌ 扫描模板 ${template.path} 失败:`, error)
          updatedTemplates.push(template) // 出错时保留原模板
        }
      }
      
      // 更新模板列表
      setTemplateList(updatedTemplates)
      
      // 保存更新后的配置到 localStorage（下次加载时会使用）
      const order = updatedTemplates.map(t => t.path)
      const enabledMap: Record<string, boolean> = {}
      updatedTemplates.forEach(t => {
        enabledMap[t.path] = t.enabled
      })
      
      localStorage.setItem('templateOrder', JSON.stringify(order))
      localStorage.setItem('templateEnabled', JSON.stringify(enabledMap))
      
      // 尝试通过后端API自动保存配置文件
      const config = {
        templates: updatedTemplates
      }
      
      try {
        console.log('🔄 尝试通过后端API保存模板配置...')
        const response = await fetch(`${PYTHON_API_URL}/api/update-template-config`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(config)
        })
        
        if (response.ok) {
          const result = await response.json()
          console.log('✅ 后端API保存成功:', result)
          alert(`✅ 模板扫描完成！\n\n扫描了 ${configTemplates.length} 个模板，更新了 ${updatedCount} 个模板的配置。\n\n✅ 配置文件已自动保存到: ${result.path}\n\n无需手动操作，文件已更新！`)
        } else {
          throw new Error(`API请求失败: ${response.status}`)
        }
      } catch (apiError) {
        console.warn('⚠️ 后端API保存失败，回退到下载方式:', apiError)
        // 回退到下载方式
        const jsonStr = JSON.stringify(config, null, 2)
        const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'template-config.json'
        a.click()
        URL.revokeObjectURL(url)
        
        alert(`✅ 模板扫描完成！\n\n扫描了 ${configTemplates.length} 个模板，更新了 ${updatedCount} 个模板的配置。\n\n⚠️ 后端服务未运行，更新后的配置文件已自动下载为 template-config.json。\n\n请将文件保存到项目的 public/defaults/ 目录下覆盖原文件。\n路径: public/defaults/template-config.json\n\n要启用自动保存功能（无需手动下载）：\n1. 启动Python后端服务：\n   cd backend\n   python python_server.py\n2. 如果后端已在运行，请重启以加载最新API端点。`)
      }
    } catch (error) {
      console.error('❌ 扫描模板失败:', error)
      alert('扫描模板失败，请检查控制台日志')
    }
  }, [])

  // 导出模板配置到 template-config.json 文件
  const exportTemplateConfig = useCallback(() => {
    try {
      console.log('📤 [exportTemplateConfig] 导出模板配置')
      
      const config = {
        templates: templateList
      }
      
      const jsonStr = JSON.stringify(config, null, 2)
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'template-config.json'
      a.click()
      URL.revokeObjectURL(url)
      
      alert('✅ 模板配置已导出为 template-config.json 文件！\n\n请将文件保存到项目的 public/defaults/ 目录下覆盖原文件。\n路径: public/defaults/template-config.json')
    } catch (error) {
      console.error('❌ 导出模板配置失败:', error)
      alert('导出模板配置失败，请检查控制台日志')
    }
  }, [templateList])

  // 打开模板编辑器
  const openTemplateEditor = useCallback(async (templateName: string, templatePath: string) => {
    try {
      const response = await fetch(`/defaults/${templatePath}`)
      if (response.ok) {
        const content = await response.text()
        setEditingTemplate({ name: templateName, content, path: templatePath })
        setShowTemplateEditor(true)
      } else {
        alert('加载模板失败')
      }
    } catch (e) {
      console.error('加载模板失败:', e)
      alert('加载模板失败')
    }
  }, [])

  // 保存模板
  const saveTemplate = useCallback(() => {
    if (!editingTemplate) return

    // 创建下载链接让用户保存文件
    const blob = new Blob([editingTemplate.content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = editingTemplate.path
    a.click()
    URL.revokeObjectURL(url)

    alert(`模板 "${editingTemplate.name}" 已准备下载！\n\n请将文件保存到项目的 public/defaults/ 目录下覆盖原文件。\n路径: public/defaults/${editingTemplate.path}`)
    setShowTemplateEditor(false)
  }, [editingTemplate])

  // 移动模板顺序
  const moveTemplate = useCallback((index: number, direction: 'up' | 'down') => {
    setTemplateList(prev => {
      const newList = [...prev]
      const newIndex = direction === 'up' ? index - 1 : index + 1
      if (newIndex < 0 || newIndex >= newList.length) return prev

      // 交换位置
      const temp = newList[index]
      newList[index] = newList[newIndex]
      newList[newIndex] = temp

      // 保存新顺序到localStorage
      const order = newList.map(t => t.path)
      localStorage.setItem('templateOrder', JSON.stringify(order))

      return newList
    })
  }, [])

  // 切换模板启用状态
  const toggleTemplateEnabled = useCallback((path: string) => {
    setTemplateList(prev => {
      const newList = prev.map(t =>
        t.path === path ? { ...t, enabled: !t.enabled } : t
      )

      // 保存启用状态到localStorage
      const enabledMap: Record<string, boolean> = {}
      newList.forEach(t => {
        enabledMap[t.path] = t.enabled
      })
      localStorage.setItem('templateEnabled', JSON.stringify(enabledMap))

      return newList
    })
  }, [])

  // 重置模板顺序
  const resetTemplateOrder = useCallback(() => {
    localStorage.removeItem('templateOrder')
    localStorage.removeItem('templateEnabled')
    loadTemplateList()
    alert('模板顺序已重置为默认')
  }, [loadTemplateList])

  useEffect(() => {
    loadTemplateList()
  }, [loadTemplateList])

  // LoRA库状态
  const [loraLibrary, setLoraLibrary] = useState<LoraEntry[]>([])
  const [loraSearchTerm, setLoraSearchTerm] = useState('')
  const [selectedLoraId, setSelectedLoraId] = useState<string | null>(null)
  const [showLoraPreview, setShowLoraPreview] = useState(false)
  const [showAddLoraModal, setShowAddLoraModal] = useState(false)
  const [hiddenVideoIds, setHiddenVideoIds] = useState<Set<string>>(new Set())
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncStatus, setSyncStatus] = useState<'connected' | 'disconnected' | 'syncing'>('disconnected')
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const realtimeSubscription = useRef<any>(null)

  // 用户认证状态监听
  useEffect(() => {
    const initAuth = async () => {
      try {
        // 获取当前用户
        const user = await getCurrentUser()
        setCurrentUser(user)
        console.log('当前用户:', user?.email || '未登录')
      } catch (e) {
        console.error('获取用户失败:', e)
      } finally {
        setAuthLoading(false)
      }
    }

    initAuth()

    // 监听认证状态变化
    const { data: { subscription } } = onAuthStateChange((user) => {
      setCurrentUser(user)
      console.log('认证状态变化:', user?.email || '已登出')
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  // 登录处理
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError(null)
    setAuthSuccess(null)

    if (!authEmail || !authPassword) {
      setAuthError('请输入邮箱和密码')
      return
    }

    try {
      const { data, error } = await signIn(authEmail, authPassword)
      if (error) {
        setAuthError(error.message)
      } else if (data.user) {
        setAuthSuccess('登录成功！')
        setShowAuthModal(false)
        setAuthEmail('')
        setAuthPassword('')
      }
    } catch (e: any) {
      setAuthError(e.message || '登录失败')
    }
  }

  // 注册处理
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError(null)
    setAuthSuccess(null)

    if (!authEmail || !authPassword) {
      setAuthError('请输入邮箱和密码')
      return
    }

    if (authPassword.length < 6) {
      setAuthError('密码至少需要6个字符')
      return
    }

    try {
      const { data, error } = await signUp(authEmail, authPassword)
      if (error) {
        setAuthError(error.message)
      } else if (data.user) {
        setAuthSuccess('注册成功！')
        // 注册成功后自动关闭弹窗并登录
        setTimeout(() => {
          setShowAuthModal(false)
          setAuthEmail('')
          setAuthPassword('')
        }, 1000)
      }
    } catch (e: any) {
      setAuthError(e.message || '注册失败')
    }
  }

  // 登出处理
  const handleLogout = async () => {
    const { error } = await signOut()
    if (!error) {
      setCurrentUser(null)
      setLoraLibrary([]) // 清空本地 LoRA 库
      setUploadedFiles([]) // 清空上传的文件
      setSelectedFileId(null)
    }
  }

  // 加载用户列表（仅管理员）- 通过后端 API
  const loadUserList = useCallback(async () => {
    if (!currentUser || !isAdmin(currentUser.email)) return

    setLoadingUsers(true)
    try {
      // 通过后端 API 获取用户列表
      const response = await fetch('http://localhost:8001/api/users')
      
      if (!response.ok) {
        throw new Error(`请求失败: ${response.status}`)
      }
      
      const data = await response.json()
      
      if (data.users) {
        const mappedUsers: ManagedUser[] = data.users.map((u: any) => {
          const userMeta = u.user_metadata || {}
          return {
            id: u.id,
            email: u.email || '',
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at,
            email_confirmed_at: u.email_confirmed_at,
            disabled: userMeta.disabled || false,
            role: userMeta.role || 'user',
            permissions: userMeta.permissions || [],
            user_metadata: userMeta
          }
        })
        setUserList(mappedUsers)
      }
    } catch (e: any) {
      console.error('加载用户列表失败:', e)
    } finally {
      setLoadingUsers(false)
    }
  }, [currentUser])

  // 禁用/启用用户（通过更新用户元数据）
  const toggleUserStatus = async (userId: string, disable: boolean) => {
    if (!currentUser || !isAdmin(currentUser.email)) {
      alert('无权限执行此操作')
      return
    }

    try {
      const { error } = await supabase.auth.admin.updateUserById(userId, {
        user_metadata: { disabled: disable }
      } as any)

      if (error) {
        alert('操作失败: ' + error.message)
      } else {
        alert(disable ? '用户已禁用' : '用户已启用')
        loadUserList() // 刷新列表
      }
    } catch (e) {
      alert('操作失败')
    }
  }

  // 删除用户
  const deleteUser = async (userId: string) => {
    if (!currentUser || !isAdmin(currentUser.email)) {
      alert('无权限执行此操作')
      return
    }

    if (!confirm('确定要删除此用户吗？此操作不可恢复！')) return

    try {
      const { error } = await supabase.auth.admin.deleteUser(userId)

      if (error) {
        alert('删除失败: ' + error.message)
      } else {
        alert('用户已删除')
        loadUserList() // 刷新列表
      }
    } catch (e) {
      alert('删除失败')
    }
  }

  // 从 Supabase 加载 LoRA 数据（公用，所有登录用户共享）
  useEffect(() => {
    const loadLoras = async () => {
      try {
        setIsSyncing(true)
        setSyncStatus('syncing')

        const { data, error } = await supabase
          .from('loras')
          .select('*')
          .order('created_at', { ascending: false })

        if (error) {
          console.error('从云端加载失败:', error)
          setSyncStatus('disconnected')

          // 设置友好的错误消息
          let errorMsg = error.message || '未知错误'
          if (error.code === '42P01') {
            errorMsg = '数据库表不存在，请在 Supabase 控制台创建 loras 表'
          } else if (error.code === 'PGRST204') {
            errorMsg = '表结构不匹配，请检查 loras 表的列定义'
          } else if (error.code === '42501') {
            errorMsg = '权限不足，请在 Supabase 控制台禁用 RLS 或添加访问策略'
          }
          setSyncError(errorMsg)
        } else if (data && data.length > 0) {
          // 转换 Supabase 数据格式到本地格式
          const loadedLoras: LoraEntry[] = data.map(item => ({
            id: item.id,
            name: item.name || '',
            loraName: item.lora_name || '',
            category: item.category || '',
            description: item.description || '',
            link: item.link || '',
            preview: item.preview || '',
            triggerWords: item.trigger_words || '',
            remoteId: item.id
          }))

          setLoraLibrary(prev => {
            // 合并本地和云端数据，避免重复
            const merged = [...prev]
            loadedLoras.forEach(loaded => {
              const exists = merged.some(l => l.remoteId === loaded.remoteId)
              if (!exists) {
                merged.push(loaded)
              }
            })
            return merged
          })
          setSyncStatus('connected')
          setLastSyncTime(new Date())
        } else {
          setSyncStatus('connected')
        }
      } catch (e) {
        console.log('加载失败:', e)
        setSyncStatus('disconnected')
      } finally {
        setIsSyncing(false)
      }
    }

    loadLoras()

    // 设置实时订阅
    const subscribeToChanges = () => {
      realtimeSubscription.current = supabase
        .channel('loras_changes')
        .on('postgres_changes',
          { event: '*', schema: 'public', table: 'loras' },
          (payload) => {
            console.log('收到云端变化:', payload)

            if (payload.eventType === 'INSERT') {
              const newItem = payload.new as any
              const newLora: LoraEntry = {
                id: newItem.id,
                name: newItem.name || '',
                loraName: newItem.lora_name || '',
                category: newItem.category || '',
                description: newItem.description || '',
                link: newItem.link || '',
                preview: newItem.preview || '',
                triggerWords: newItem.trigger_words || '',
                remoteId: newItem.id
              }
              setLoraLibrary(prev => {
                if (prev.some(l => l.remoteId === newLora.remoteId)) {
                  return prev
                }
                return [newLora, ...prev]
              })
            } else if (payload.eventType === 'UPDATE') {
              const updatedItem = payload.new as any
              setLoraLibrary(prev => prev.map(l =>
                l.remoteId === updatedItem.id
                  ? {
                      ...l,
                      name: updatedItem.name || l.name,
                      loraName: updatedItem.lora_name || l.loraName,
                      category: updatedItem.category || l.category,
                      description: updatedItem.description || l.description,
                      link: updatedItem.link || l.link,
                      preview: updatedItem.preview || l.preview,
                      triggerWords: updatedItem.trigger_words || l.triggerWords
                    }
                  : l
              ))
            } else if (payload.eventType === 'DELETE') {
              const deletedId = payload.old?.id
              if (deletedId) {
                setLoraLibrary(prev => prev.filter(l => l.remoteId !== deletedId))
              }
            }

            setLastSyncTime(new Date())
          }
        )
        .subscribe()
    }

    subscribeToChanges()

    // 清理订阅
    return () => {
      if (realtimeSubscription.current) {
        supabase.removeChannel(realtimeSubscription.current)
      }
    }
  }, [])

  // 清理Python执行轮询
  useEffect(() => {
    const currentRefs = executePollingRefs.current
    return () => {
      Object.values(currentRefs).forEach(ref => {
        if (ref) clearInterval(ref)
      })
    }
  }, [])

  // 同步配置到模板记录
  const dispatchTemplateSync = useCallback((config: { apiKey: string, workflowId: string, hasWorkflowIdVariable?: boolean, nodeList: NodeInfo[], rawPayload?: string, directories?: { inputDir1: string, inputDir2: string, outputDir: string }, filename?: string }) => {
    console.log('🚀 [dispatchTemplateSync] 发送模板同步事件:', config)
    console.log('📁 文件名:', config.filename)
    console.log('🔑 API Key:', config.apiKey)
    console.log('🆔 Workflow ID:', config.workflowId)
    console.log('⚙️ 使用WORKFLOW_ID变量:', config.hasWorkflowIdVariable || false)
    console.log('📊 节点数量:', config.nodeList.length)
    console.log('📝 rawPayload长度:', config.rawPayload?.length || 0)
    console.log('📁 目录配置:', config.directories || '(空)')
    
    const event = new CustomEvent('template-sync', { detail: config });
    window.dispatchEvent(event);
    console.log('✅ 事件已发送')
  }, [])

  // 监听模板应用事件
  useEffect(() => {
    const handleTemplateApply = (event: CustomEvent) => {
      const config = event.detail
      console.log('🎯 [template-apply] 应用模板配置:', config)
      setEditedApiKey(config.apiKey || '')
      setEditedWorkflowId(config.workflowId || '')
      setHasWorkflowIdVariable(config.hasWorkflowIdVariable || false)
      setEditedNodeList(config.nodeList || [])
      setRawPayload(config.rawPayload || '')
      if (config.directories) {
        setDirectories(config.directories)
      }
      setHasChanges(true)
      alert(`已应用模板配置: ${config.apiKey ? 'API Key已设置' : ''} ${config.workflowId ? 'Workflow ID已设置' : ''} ${config.nodeList?.length ? `${config.nodeList.length}个节点已加载` : ''} ${config.rawPayload ? 'rawPayload已加载' : ''}`)
    }
    window.addEventListener('template-apply', handleTemplateApply as EventListener)
    return () => window.removeEventListener('template-apply', handleTemplateApply as EventListener)
  }, [])

  // 获取当前选中的文件
  const selectedFile = uploadedFiles.find(f => f.id === selectedFileId)

  // 处理多个PY文件上传
  const handlePyFilesUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files) return

    console.log('📁 [handlePyFilesUpload] 开始处理文件上传，文件数量:', files.length)
    
    Array.from(files).forEach(file => {
      console.log('📄 处理文件:', file.name, '类型:', file.type, '大小:', file.size)
      
      const reader = new FileReader()
      reader.onload = (e) => {
        const content = e.target?.result as string
        console.log('📝 文件内容长度:', content.length)
        
        const payload = parsePyFile(content)
        console.log('🔍 parsePyFile结果:', payload)
        console.log('🔑 解析的API Key:', payload?.apiKey)
        console.log('🆔 解析的Workflow ID:', payload?.workflowId)
        console.log('📊 解析的节点数量:', payload?.nodeInfoList?.length || 0)
        
        const dirs = extractDirectories(content)
        console.log('📂 解析的目录:', dirs)

        const newFile: UploadedFile = {
          id: `file-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          name: file.name,
          content,
          fullContent: content,  // 保存原始完整内容
          payload,
          directories: dirs
        }

        setUploadedFiles(prev => {
          const updated = [...prev, newFile]
          // 如果是第一个文件，自动选中
          if (prev.length === 0) {
            setSelectedFileId(newFile.id)
            setEditedNodeList(payload?.nodeInfoList || [])
            setEditedApiKey(payload?.apiKey || '')
            setEditedWorkflowId(payload?.workflowId || '')
            setHasWorkflowIdVariable(payload?.hasWorkflowIdVariable || false)
            setRawPayload(payload?.rawPayload || '')
            setDirectories(dirs)
            setHasChanges(false)
          }
          return updated
        })

        // 同步配置到模板记录
        if (payload) {
          dispatchTemplateSync({
            apiKey: payload.apiKey || '',
            workflowId: payload.workflowId || '',
            hasWorkflowIdVariable: payload.hasWorkflowIdVariable || false,
            nodeList: payload.nodeInfoList || [],
            rawPayload: payload.rawPayload || '',
            directories: dirs,
            filename: file.name
          })
        }
      }
      reader.readAsText(file)
    })

    // 清空input以允许再次上传相同文件
    event.target.value = ''
  }, [dispatchTemplateSync])

  // 加载默认模板文件
  const loadDefaultFile = useCallback(async (fileName: string) => {
    try {
      const response = await fetch(`/defaults/${fileName}`)
      if (!response.ok) {
        throw new Error('文件加载失败')
      }
      const content = await response.text()
      const payload = parsePyFile(content)
      const dirs = extractDirectories(content)

      const newFile: UploadedFile = {
        id: `file-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        name: fileName,
        content,
        fullContent: content,
        payload,
        directories: dirs
      }

      setUploadedFiles(prev => {
        // 检查是否已存在同名文件
        const existingIndex = prev.findIndex(f => f.name === fileName)
        if (existingIndex >= 0) {
          // 更新已存在的文件
          const updated = [...prev]
          updated[existingIndex] = newFile
          setSelectedFileId(newFile.id)
          setEditedNodeList(payload?.nodeInfoList || [])
          setEditedApiKey(payload?.apiKey || '')
          setEditedWorkflowId(payload?.workflowId || '')
          setHasWorkflowIdVariable(payload?.hasWorkflowIdVariable || false)
          setRawPayload(payload?.rawPayload || '')
          setDirectories(dirs)
          setHasChanges(false)
          return updated
        } else {
          // 添加新文件
          const updated = [...prev, newFile]
          setSelectedFileId(newFile.id)
          setEditedNodeList(payload?.nodeInfoList || [])
          setEditedApiKey(payload?.apiKey || '')
          setEditedWorkflowId(payload?.workflowId || '')
          setHasWorkflowIdVariable(payload?.hasWorkflowIdVariable || false)
          setRawPayload(payload?.rawPayload || '')
          setDirectories(dirs)
          setHasChanges(false)
          return updated
        }
      })

      // 同步配置到模板记录
      if (payload) {
        dispatchTemplateSync({
          apiKey: payload.apiKey || '',
          workflowId: payload.workflowId || '',
          hasWorkflowIdVariable: payload.hasWorkflowIdVariable || false,
          nodeList: payload.nodeInfoList || [],
          rawPayload: payload.rawPayload || '',
          directories: dirs,
          filename: fileName
        })
      }
    } catch (error) {
      console.error('加载默认文件失败:', error)
      alert('加载模板文件失败，请重试')
    }
  }, [dispatchTemplateSync])

  // 从localStorage加载API Key和Workflow ID预设
  useEffect(() => {
    const savedApiKeys = localStorage.getItem('apiKeyPresets')
    if (savedApiKeys) {
      try {
        setApiKeyPresets(JSON.parse(savedApiKeys))
      } catch (e) {
        console.error('加载API Key预设失败:', e)
      }
    }
    const savedWorkflowIds = localStorage.getItem('workflowIdPresets')
    if (savedWorkflowIds) {
      try {
        setWorkflowIdPresets(JSON.parse(savedWorkflowIds))
      } catch (e) {
        console.error('加载Workflow ID预设失败:', e)
      }
    }
  }, [])

  // 从localStorage加载保存的工作流
  useEffect(() => {
    const saved = localStorage.getItem('savedWorkflows')
    if (saved) {
      try {
        setSavedWorkflows(JSON.parse(saved))
      } catch (e) {
        console.error('加载工作流失败:', e)
      }
    }
  }, [])

  // 保存工作流到localStorage
  const saveWorkflowsToStorage = useCallback((workflows: SavedWorkflow[]) => {
    localStorage.setItem('savedWorkflows', JSON.stringify(workflows))
    setSavedWorkflows(workflows)
  }, [])

  // 保存API Key预设到localStorage
  const saveApiKeyPresetsToStorage = useCallback((presets: string[]) => {
    localStorage.setItem('apiKeyPresets', JSON.stringify(presets))
    setApiKeyPresets(presets)
  }, [])

  // 保存Workflow ID预设到localStorage
  const saveWorkflowIdPresetsToStorage = useCallback((presets: string[]) => {
    localStorage.setItem('workflowIdPresets', JSON.stringify(presets))
    setWorkflowIdPresets(presets)
  }, [])

  // 添加当前API Key到预设
  const addApiKeyPreset = useCallback(() => {
    if (!editedApiKey.trim()) {
      alert('API Key不能为空')
      return
    }
    if (apiKeyPresets.includes(editedApiKey)) {
      alert('该API Key已在预设列表中')
      return
    }
    const updated = [...apiKeyPresets, editedApiKey]
    saveApiKeyPresetsToStorage(updated)
    alert('API Key已添加到预设')
  }, [editedApiKey, apiKeyPresets, saveApiKeyPresetsToStorage])

  // 删除API Key预设
  const deleteApiKeyPreset = useCallback((index: number) => {
    const updated = apiKeyPresets.filter((_, i) => i !== index)
    saveApiKeyPresetsToStorage(updated)
  }, [apiKeyPresets, saveApiKeyPresetsToStorage])

  // 选择API Key预设
  const selectApiKeyPreset = useCallback((preset: string) => {
    setEditedApiKey(preset)
    setHasChanges(true)
  }, [])

  // 添加当前Workflow ID到预设
  const addWorkflowIdPreset = useCallback(() => {
    if (!editedWorkflowId.trim()) {
      alert('Workflow ID不能为空')
      return
    }
    if (workflowIdPresets.includes(editedWorkflowId)) {
      alert('该Workflow ID已在预设列表中')
      return
    }
    const updated = [...workflowIdPresets, editedWorkflowId]
    saveWorkflowIdPresetsToStorage(updated)
    alert('Workflow ID已添加到预设')
  }, [editedWorkflowId, workflowIdPresets, saveWorkflowIdPresetsToStorage])

  // 删除Workflow ID预设
  const deleteWorkflowIdPreset = useCallback((index: number) => {
    const updated = workflowIdPresets.filter((_, i) => i !== index)
    saveWorkflowIdPresetsToStorage(updated)
  }, [workflowIdPresets, saveWorkflowIdPresetsToStorage])

  // 选择Workflow ID预设
  const selectWorkflowIdPreset = useCallback((preset: string) => {
    setEditedWorkflowId(preset)
    setHasChanges(true)
  }, [])

  // 保存当前工作流
  const saveCurrentWorkflow = useCallback(() => {
    if (!workflowName.trim()) {
      alert('请输入工作流名称')
      return
    }
    if (editedNodeList.length === 0) {
      alert('当前没有可保存的工作流配置')
      return
    }

    const newWorkflow: SavedWorkflow = {
      id: `workflow-${Date.now()}`,
      name: workflowName.trim(),
      apiKey: editedApiKey,
      workflowId: editedWorkflowId,
      nodeList: [...editedNodeList],
      createdAt: new Date().toISOString()
    }

    const updated = [...savedWorkflows, newWorkflow]
    saveWorkflowsToStorage(updated)
    setWorkflowName('')
    setShowSaveWorkflowModal(false)
    alert(`工作流 "${workflowName.trim()}" 已保存`)
  }, [workflowName, editedNodeList, editedApiKey, editedWorkflowId, savedWorkflows, saveWorkflowsToStorage])

  // 加载保存的工作流
  const loadSavedWorkflow = useCallback((workflowId: string) => {
    const workflow = savedWorkflows.find(w => w.id === workflowId)
    if (!workflow) {
      alert('未找到该工作流')
      return
    }

    setEditedNodeList([...workflow.nodeList])
    setEditedApiKey(workflow.apiKey)
    setEditedWorkflowId(workflow.workflowId)
    setHasChanges(true)
    alert(`已加载工作流: ${workflow.name}`)
  }, [savedWorkflows])

  // 删除保存的工作流
  const deleteSavedWorkflow = useCallback((workflowId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const workflow = savedWorkflows.find(w => w.id === workflowId)
    if (!workflow) return

    if (confirm(`确定要删除工作流 "${workflow.name}" 吗？`)) {
      const updated = savedWorkflows.filter(w => w.id !== workflowId)
      saveWorkflowsToStorage(updated)
    }
  }, [savedWorkflows, saveWorkflowsToStorage])

  // 选择文件
  const handleSelectFile = useCallback((fileId: string) => {
    // 如果有未保存的更改，先提示
    if (hasChanges && selectedFileId && selectedFileId !== fileId) {
      const confirm = window.confirm('当前有未保存的更改，切换文件将丢失更改。是否继续？')
      if (!confirm) return
    }

    const file = uploadedFiles.find(f => f.id === fileId)
    if (file) {
      setSelectedFileId(fileId)
      setEditedNodeList(file.payload?.nodeInfoList || [])
      setEditedApiKey(file.payload?.apiKey || '')
      setEditedWorkflowId(file.payload?.workflowId || '')
      setHasWorkflowIdVariable(file.payload?.hasWorkflowIdVariable || false)
      setRawPayload(file.payload?.rawPayload || '')
      setDirectories(file.directories)
      setHasChanges(false)
    }
  }, [hasChanges, selectedFileId, uploadedFiles])

  // 删除文件
  const handleDeleteFile = useCallback((fileId: string, e: React.MouseEvent) => {
    e.stopPropagation()

    setUploadedFiles(prev => {
      const newFiles = prev.filter(f => f.id !== fileId)

      // 如果删除的是选中的文件
      if (selectedFileId === fileId) {
        if (newFiles.length > 0) {
          const nextFile = newFiles[newFiles.length - 1]
          setSelectedFileId(nextFile.id)
          setEditedNodeList(nextFile.payload?.nodeInfoList || [])
          setDirectories(nextFile.directories)
        } else {
          setSelectedFileId(null)
          setEditedNodeList([])
          setDirectories({ inputDir1: '', inputDir2: '', outputDir: '' })
        }
      }

      return newFiles
    })
  }, [selectedFileId])

  // 处理Excel/CSV上传
  const handleExcelUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      const data = e.target?.result
      const loras: LoraEntry[] = []

      try {
        // 获取文件扩展名
        const ext = file.name.split('.').pop()?.toLowerCase()

        if (ext === 'xlsx' || ext === 'xls') {
          // 使用xlsx库解析Excel文件
          const workbook = XLSX.read(data, { type: 'array' })
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]]

          // 将Excel数据转换为JSON
          const jsonData = XLSX.utils.sheet_to_json(firstSheet, { header: 1 }) as any[][]

          // 跳过表头，从第二行开始
          for (let i = 1; i < jsonData.length; i++) {
            const row = jsonData[i]
            if (row && row.length >= 2) {
              loras.push({
                id: `lora-${Date.now()}-${i}`,
                name: String(row[0] || '').trim(),
                loraName: String(row[1] || '').trim(),
                category: String(row[2] || '').trim(),
                description: String(row[3] || '').trim(),
                link: String(row[4] || '').trim(),
                preview: String(row[5] || '').trim(),
                triggerWords: String(row[6] || '').trim()
              })
            }
          }
        } else {
          // 处理CSV文件 - 使用xlsx库读取
          const workbook = XLSX.read(data, { type: 'string' })
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
          const jsonData = XLSX.utils.sheet_to_json(firstSheet, { header: 1 }) as any[][]

          for (let i = 1; i < jsonData.length; i++) {
            const row = jsonData[i]
            if (row && row.length >= 2) {
              loras.push({
                id: `lora-${Date.now()}-${i}`,
                name: String(row[0] || '').trim(),
                loraName: String(row[1] || '').trim(),
                category: String(row[2] || '').trim(),
                description: String(row[3] || '').trim(),
                link: String(row[4] || '').trim(),
                preview: String(row[5] || '').trim(),
                triggerWords: String(row[6] || '').trim()
              })
            }
          }
        }
      } catch (error) {
        console.error('解析文件错误:', error)
        alert('文件解析失败，请确保文件格式正确')
        return
      }

      // 保存到 Supabase
      const saveToSupabase = async (loraList: LoraEntry[]) => {
        const savedLoras: LoraEntry[] = []

        for (const lora of loraList) {
          try {
            const { data, error } = await supabase
              .from('loras')
              .insert({
                name: lora.name,
                lora_name: lora.loraName,
                category: lora.category,
                description: lora.description,
                link: lora.link,
                preview: lora.preview,
                trigger_words: lora.triggerWords
              })
              .select()
              .single()

            if (!error && data) {
              // 更新本地数据，关联远程 ID
              setLoraLibrary(prev => prev.map(l =>
                l.id === lora.id ? { ...l, id: data.id, remoteId: data.id } : l
              ))
              savedLoras.push({
                ...lora,
                id: data.id,
                remoteId: data.id
              })
            } else {
              console.error('保存 LoRA 失败:', lora.name, error)
              savedLoras.push(lora)
            }
          } catch (e) {
            console.error('保存 LoRA 失败:', lora.name, e)
            savedLoras.push(lora)
          }
        }

        return savedLoras
      }

      // 先显示本地数据，同时异步保存到云端
      setLoraLibrary(prev => [...prev, ...loras])

      // 异步保存到 Supabase
      saveToSupabase(loras).then(savedLoras => {
        console.log('已保存到云端:', savedLoras.length, '个')
      })

      alert(`成功导入 ${loras.length} 个LoRA配置`)
    }

    // 读取为ArrayBuffer以支持xlsx库
    reader.readAsArrayBuffer(file)
  }, [])

  // 更新节点值
  const updateNodeValue = useCallback((index: number, field: 'fieldValue' | 'nodeId' | 'fieldName', value: string) => {
    console.log('[DEBUG] updateNodeValue called:', { index, field, value })
    setEditedNodeList(prev => {
      const newList = [...prev]
      newList[index] = { ...newList[index], [field]: value }
      console.log('[DEBUG] updateNodeValue newList:', newList.map(n => n.fieldValue))
      return newList
    })
    setHasChanges(true)
  }, [])

  // 从 LoRA 库填充 lora_name
  const fillLoraName = useCallback((loraName: string) => {
    if (editingLoraIndex !== null) {
      updateNodeValue(editingLoraIndex, 'fieldValue', loraName)
      setShowLoraPicker(false)
      setEditingLoraIndex(null)
      setLoraPickerSearch('')
    }
  }, [editingLoraIndex, updateNodeValue])

  // 处理 base_payload 粘贴解析
  const handleBasePayloadPaste = useCallback((content: string) => {
    try {
      // 使用 extractNodeInfoFromString 解析内容
      const nodeInfoList = extractNodeInfoFromString(content)

      if (nodeInfoList.length > 0) {
        setEditedNodeList(nodeInfoList)
        setHasChanges(true)
        alert(`成功解析 ${nodeInfoList.length} 个配置项`)
      } else {
        alert('未能解析到配置项，请确保格式正确')
      }
    } catch (e) {
      console.error('解析 base_payload 失败:', e)
      alert('解析失败，请检查格式是否正确')
    }
  }, [])

  // 更新目录
  const updateDirectory = useCallback((field: keyof DirectoryConfig, value: string) => {
    setDirectories(prev => ({ ...prev, [field]: value }))
    setHasChanges(true)
  }, [])

  // 更新APIKEY
  const updateApiKey = useCallback((value: string) => {
    setEditedApiKey(value)
    setHasChanges(true)
  }, [])

  // 更新WorkflowId
  const updateWorkflowId = useCallback((value: string) => {
    setEditedWorkflowId(value)
    setHasChanges(true)
  }, [])

  // 保存当前配置到模板记录
  const handleSaveToTemplates = useCallback(() => {
    console.log('💾 [handleSaveToTemplates] 保存当前配置到模板记录')
    console.log('🔑 当前API Key:', editedApiKey)
    console.log('🆔 当前Workflow ID:', editedWorkflowId)
    console.log('📊 当前节点数量:', editedNodeList.length)
    console.log('📝 rawPayload长度:', rawPayload?.length || 0)
    
    if (editedNodeList.length === 0 && !rawPayload) {
      alert('当前没有可保存的配置，请先编辑节点配置或上传base_payload')
      return
    }
    
    const filename = selectedFile?.name || '当前配置'
    console.log('📁 使用文件名:', filename)
    
    // 方法1: 通过事件系统同步（如果模板记录组件已加载）
    dispatchTemplateSync({
      apiKey: editedApiKey,
      workflowId: editedWorkflowId,
      hasWorkflowIdVariable: hasWorkflowIdVariable,
      nodeList: editedNodeList,
      rawPayload: rawPayload || '',
      directories: directories,
      filename: filename
    })
    
    // 方法2: 保存到localStorage作为备份（防止事件监听器未注册）
    const pendingTemplate = {
      apiKey: editedApiKey,
      workflowId: editedWorkflowId,
      hasWorkflowIdVariable: hasWorkflowIdVariable,
      nodeList: editedNodeList,
      rawPayload: rawPayload || '',
      directories: directories,
      filename: filename,
      timestamp: new Date().toISOString()
    }
    localStorage.setItem('pendingTemplateSync', JSON.stringify(pendingTemplate))
    console.log('📦 配置已保存到localStorage备份:', pendingTemplate)
    
    alert('配置已保存到模板记录！\n\n请切换到"模板记录"标签页查看保存的配置。\n\n如果"模板记录"标签页已打开，可能需要刷新页面或重新切换标签页才能看到新记录。')
  }, [editedApiKey, editedWorkflowId, hasWorkflowIdVariable, editedNodeList, rawPayload, directories, selectedFile, dispatchTemplateSync])


  // 处理raw payload上传
  const handleRawPayloadUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    
    console.log('📁 [handleRawPayloadUpload] 处理raw payload上传:', file.name)

    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result as string
      console.log('📝 raw payload内容长度:', content.length)
      console.log('📄 当前编辑的API Key:', editedApiKey)
      console.log('🆔 当前编辑的Workflow ID:', editedWorkflowId)
      console.log('📊 当前编辑的节点数量:', editedNodeList.length)
      
      setRawPayload(content)
      setHasChanges(true)
      alert('base_payload配置已更新')
      
      // 同步配置到模板记录
      console.log('🔄 准备同步配置到模板记录...')
      dispatchTemplateSync({
        apiKey: editedApiKey,
        workflowId: editedWorkflowId,
        hasWorkflowIdVariable: hasWorkflowIdVariable,
        nodeList: editedNodeList,
        rawPayload: content,
        directories: directories,
        filename: file.name
      })
    }
    reader.readAsText(file)
    event.target.value = ''
  }, [editedApiKey, editedWorkflowId, hasWorkflowIdVariable, editedNodeList, directories, dispatchTemplateSync, setRawPayload, setHasChanges])

  // 打开目录（复制路径到剪贴板）
  const handleOpenDirectory = useCallback((path: string) => {
    if (!path) {
      alert('请先输入目录路径')
      return
    }
    // 复制路径到剪贴板
    navigator.clipboard.writeText(path).then(() => {
      alert(`目录路径已复制: ${path}\n您可以在文件管理器中粘贴并打开`)
    }).catch(() => {
      // 如果剪贴板不可用，直接提示
      alert(`目录路径: ${path}\n请手动复制并打开文件管理器`)
    })
  }, [])

  // 复制路径
  const handleCopyPath = useCallback((path: string) => {
    if (!path) return
    navigator.clipboard.writeText(path).then(() => {
      alert('路径已复制到剪贴板')
    }).catch(() => {
      alert('路径: ' + path)
    })
  }, [])

  // 回退方案：替换整个 base_payload
  const generateNewPyContentFallback = (fullContent: string): string => {
    // 生成新的 base_payload 内容
    const payloadObj = {
      apiKey: editedApiKey,
      workflowId: hasWorkflowIdVariable ? 'WORKFLOW_ID' : editedWorkflowId,
      nodeInfoList: editedNodeList.map(node => ({
        nodeId: node.nodeId,
        fieldName: node.fieldName,
        fieldValue: node.fieldValue
      }))
    }
    const newPayload = 'base_payload = ' + JSON.stringify(payloadObj, null, 2)

    // 找到并替换整个 base_payload 块
    const basePayloadStartMatch = fullContent.match(/base_payload\s*=\s*\{/)
    if (!basePayloadStartMatch) {
      return fullContent
    }

    const startIndex = basePayloadStartMatch.index!

    let braceCount = 0
    let inString = false
    let stringChar = ''
    let endIndex = startIndex

    for (let i = startIndex; i < fullContent.length; i++) {
      const char = fullContent[i]
      if (!inString && (char === '"' || char === "'")) {
        inString = true
        stringChar = char
      } else if (inString && char === stringChar && fullContent[i-1] !== '\\') {
        inString = false
      } else if (!inString) {
        if (char === '{') braceCount++
        if (char === '}') {
          braceCount--
          if (braceCount === 0) {
            endIndex = i + 1
            break
          }
        }
      }
    }

    const beforePayload = fullContent.substring(0, startIndex)
    const afterPayload = fullContent.substring(endIndex)

    return beforePayload + newPayload + afterPayload
  }

  // 生成base_payload预览内容（标准JSON格式）
  const generatePayloadPreview = useCallback(() => {
    if (!selectedFile?.payload) return ''

    // 标准JSON格式
    const payloadObj = {
      apiKey: editedApiKey,
      workflowId: editedWorkflowId,
      nodeInfoList: editedNodeList.map(node => ({
        nodeId: node.nodeId,
        fieldName: node.fieldName,
        fieldValue: node.fieldValue
      }))
    }

    return JSON.stringify(payloadObj, null, 2)
  }, [selectedFile, editedNodeList, editedApiKey, editedWorkflowId])

  // 生成仅包含 nodeInfoList 的内容（用于文件替换）
  const generateNodeListOnly = useCallback(() => {
    if (!selectedFile?.payload && editedNodeList.length === 0) return ''

    // 标准JSON格式
    const nodeListObj = {
      nodeInfoList: editedNodeList.map(node => ({
        nodeId: node.nodeId,
        fieldName: node.fieldName,
        fieldValue: node.fieldValue
      }))
    }

    return JSON.stringify(nodeListObj, null, 2)
  }, [editedNodeList, selectedFile])

  // 复制payload内容
  const handleCopyPayload = useCallback(() => {
    const content = generatePayloadPreview()
    if (!content) return
    navigator.clipboard.writeText(content).then(() => {
      alert('payload内容已复制到剪贴板')
    }).catch(() => {
      alert('复制失败')
    })
  }, [generatePayloadPreview])

  // 生成PY内容（纯函数，接受所有参数）
  const generatePyContent = (
    fullContent: string,
    nodeList: NodeInfo[],
    dirConfig?: DirectoryConfig,  // 可选的目录配置参数
    apiKey?: string,  // 可选的API Key
    workflowConfig?: {workflowId: string, hasWorkflowIdVariable: boolean}  // 可选的Workflow配置
  ): string => {
    console.log('[DEBUG] generatePyContent called with', nodeList.length, 'nodes')
    console.log('[DEBUG] nodeList values:', nodeList.map(n => n.fieldValue))
    console.log('[DEBUG] apiKey parameter:', apiKey)
    console.log('[DEBUG] workflowConfig parameter:', workflowConfig)

    let result = fullContent

    // ========== 目录路径替换 ==========
    // 如果提供了目录配置，则替换文件中的目录变量
    if (dirConfig) {
      // 替换 INPUT_DIR1
      if (dirConfig.inputDir1) {
        // 匹配多种格式: INPUT_DIR1 = r"..." 或 INPUT_DIR1 = "..." 或 INPUT_DIR = r"..." (兼容没有1的情况)
        result = result.replace(/INPUT_DIR1\s*=\s*r?["'][^"']*["']/g, `INPUT_DIR1 = r"${dirConfig.inputDir1}"`)
        // 兼容 INPUT_DIR (单目录情况)
        result = result.replace(/INPUT_DIR\s*=\s*r?["'][^"']*["']/g, `INPUT_DIR = r"${dirConfig.inputDir1}"`)
      }

      // 替换 INPUT_DIR2
      if (dirConfig.inputDir2) {
        result = result.replace(/INPUT_DIR2\s*=\s*r?["'][^"']*["']/g, `INPUT_DIR2 = r"${dirConfig.inputDir2}"`)
      }

      // 替换 OUTPUT_DIR
      if (dirConfig.outputDir) {
        result = result.replace(/OUTPUT_DIR\s*=\s*r?["'][^"']*["']/g, `OUTPUT_DIR = r"${dirConfig.outputDir}"`)
      }

      console.log('[DEBUG] Directories replaced:', dirConfig)
    }

    // ========== API Key 替换 ==========
    if (apiKey) {
      console.log('[DEBUG] Before API Key replacement - searching for API_KEY pattern')
      const apiKeyVarMatch = result.match(/API_KEY\s*=\s*r?["'][^"']*["']/)
      console.log('[DEBUG] API_KEY variable match:', apiKeyVarMatch)
      const apiKeyFieldMatch = result.match(/["']?apiKey["']?\s*:\s*[^,\n\r}]*/)
      console.log('[DEBUG] apiKey field match:', apiKeyFieldMatch)
      
      // 替换 API_KEY 变量
      result = result.replace(/API_KEY\s*=\s*r?["'][^"']*["']/g, `API_KEY = "${apiKey}"`)
      // 替换 base_payload 中的 apiKey 字段 - 匹配 "apiKey": "value" 或 "apiKey": API_KEY
      result = result.replace(/["']?apiKey["']?\s*:\s*[^,\n\r}]*/g, `"apiKey": "${apiKey}"`)
      console.log('[DEBUG] API Key replaced:', apiKey)
    }

    // ========== Workflow ID 替换 ==========
    if (workflowConfig) {
      const { workflowId, hasWorkflowIdVariable } = workflowConfig
      console.log('[DEBUG] Before Workflow ID replacement - hasWorkflowIdVariable:', hasWorkflowIdVariable)
      
      if (hasWorkflowIdVariable) {
        const workflowIdVarMatch = result.match(/WORKFLOW_ID\s*=\s*"?[^"'\n\r]*"?/)
        console.log('[DEBUG] WORKFLOW_ID variable match:', workflowIdVarMatch)
        // 替换 WORKFLOW_ID 变量 - 匹配 WORKFLOW_ID = "123456" 或 WORKFLOW_ID = 123456
        result = result.replace(/WORKFLOW_ID\s*=\s*"?[^"'\n\r]*"?/g, `WORKFLOW_ID = "${workflowId}"`)
      }
      
      const workflowIdFieldMatch = result.match(/["']?workflowId["']?\s*:\s*[^,\n\r}]*/)
      console.log('[DEBUG] workflowId field match:', workflowIdFieldMatch)
      
      // 无论是否使用 WORKFLOW_ID 变量，都替换 base_payload 中的 workflowId 字段
      // 匹配 "workflowId": "value" 或 "workflowId": WORKFLOW_ID
      result = result.replace(/["']?workflowId["']?\s*:\s*[^,\n\r}]*/g, `"workflowId": "${workflowId}"`)
      console.log('[DEBUG] Workflow ID replaced:', workflowId, 'hasWorkflowIdVariable:', hasWorkflowIdVariable)
    }

    // 继续进行 nodeInfoList 的替换（使用替换后的 result）
    const contentAfterDirReplace = result

    // 找到最后一个 "nodeInfoList": [ 的位置（支持有空格和没有空格的情况）
    const nodeListPattern = /"nodeInfoList"\s*:\s*\[/g
    const allStartPositions: number[] = []
    let match
    while ((match = nodeListPattern.exec(contentAfterDirReplace)) !== null) {
      allStartPositions.push(match.index)
    }

    console.log('[DEBUG] Found', allStartPositions.length, 'nodeInfoList occurrences')

    if (allStartPositions.length === 0) {
      console.log('[DEBUG] No nodeInfoList found, returning original content')
      return contentAfterDirReplace
    }

    // 使用最后一个 nodeInfoList
    const startPos = allStartPositions[allStartPositions.length - 1]
    // 重新在开始位置匹配，获取完整匹配字符串的长度
    const matchResult = contentAfterDirReplace.substring(startPos).match(/"nodeInfoList"\s*:\s*\[/)
    const matchLength = matchResult ? matchResult[0].length : 0
    const bracketPos = contentAfterDirReplace.indexOf('[', startPos + matchLength - 1)
    console.log('[DEBUG] Using last nodeInfoList at position:', bracketPos, 'startPos:', startPos, 'matchLength:', matchLength)

    // 找数组结束位置 - 使用栈追踪
    // 注意：bracketPos 指向 '['，所以 depth 应该从 1 开始（'[''已经打开了一层）
    let depth = 1
    let inString = false
    let escaped = false
    let arrayEndPos = -1

    for (let i = bracketPos + 1; i < contentAfterDirReplace.length; i++) {
      const char = contentAfterDirReplace[i]

      if (escaped) {
        escaped = false
        continue
      }

      if (char === '\\' && inString) {
        escaped = true
        continue
      }

      if (char === '"') {
        inString = !inString
        continue
      }

      if (!inString) {
        if (char === '{' || char === '[') {
          depth++
        } else if (char === '}' || char === ']') {
          depth--
          if (char === ']' && depth === 0) {
            arrayEndPos = i
            console.log('[DEBUG] Found array end at position:', arrayEndPos)
            break
          }
        }
      }
    }

    console.log('[DEBUG] After loop, arrayEndPos:', arrayEndPos, 'depth:', depth, 'inString:', inString)

    // 显示从 bracketPos 开始的原始内容片段（用于调试）
    if (arrayEndPos === -1) {
      console.log('[DEBUG] ERROR: Could not find array end, returning original content!')
      const sample = contentAfterDirReplace.substring(bracketPos, Math.min(bracketPos + 500, contentAfterDirReplace.length))
      console.log('[DEBUG] Content from bracketPos (first 500 chars):', sample)
      return contentAfterDirReplace
    }

    // 提取缩进
    let indent = '    '
    for (let i = bracketPos + 1; i < contentAfterDirReplace.length; i++) {
      const char = contentAfterDirReplace[i]
      if (char === ' ' || char === '\t') {
        // 继续收集缩进
      } else if (char === '{') {
        const indentEnd = i
        const indentStart = bracketPos + 1
        indent = contentAfterDirReplace.substring(indentStart, indentEnd)
        if (indent.length === 0) indent = '    '
        break
      } else if (char === '\n' || char === '\r') {
        continue
      } else {
        break
      }
    }

    // 检查原文件格式 - 精确匹配原始格式
    const contentBetween = contentAfterDirReplace.substring(bracketPos + 1, arrayEndPos).trim()
    const hasNewlines = contentBetween.includes('\n')
    const hasInlineBrace = !hasNewlines && contentBetween.includes('{')

    // 提取原始格式的换行模式（每个对象之间的空行数量）
    // 原始文件格式: 每个对象之间有空行
    let newArrayContent: string
    if (hasInlineBrace) {
      // 单行格式
      newArrayContent = nodeList.map((node) => {
        return `{"nodeId": "${node.nodeId}", "fieldName": "${node.fieldName}", "fieldValue": "${node.fieldValue}"}`
      }).join(', ')
    } else {
      // 多行格式 - 保留原始的空行风格
      // 原始格式: 对象之间有空行，每个字段之间也有空行
      newArrayContent = nodeList.map((node, index) => {
        const comma = index < nodeList.length - 1 ? ',' : ''
        return `${indent}{\n${indent}\n${indent}  "nodeId": "${node.nodeId}",\n${indent}\n${indent}  "fieldName": "${node.fieldName}",\n${indent}\n${indent}  "fieldValue": "${node.fieldValue}"\n${indent}\n${indent}}${comma}`
      }).join('\n\n')
    }

    console.log('[DEBUG] Generated newArrayContent (first 300 chars):', newArrayContent.substring(0, 300))

    // beforeContent 包含从开始到 '[' 的内容（包括 '['）
    const beforeContent = contentAfterDirReplace.substring(0, bracketPos + 1)
    // afterContent 包含从 ']' 之后到文件末尾的内容
    const afterContent = contentAfterDirReplace.substring(arrayEndPos + 1)

    console.log('[DEBUG] beforeContent ends with:', beforeContent.slice(-20))
    console.log('[DEBUG] afterContent starts with:', afterContent.substring(0, 20))

    // 拼接：beforeContent + 换行 + newArrayContent + 换行 + ']' + afterContent
    // 关键：必须加上 ']' 来关闭数组
    const finalResult = beforeContent + '\n' + newArrayContent + '\n' + ']' + afterContent
    console.log('[DEBUG] Final result length:', finalResult.length)
    return finalResult
  }

  // 执行指定文件（支持单独执行）
  const executeFileById = useCallback(async (fileId: string) => {
    // 使用 ref 获取最新状态
    const currentFile = uploadedFilesRef.current.find(f => f.id === fileId)
    const currentNodeList = editedNodeListRef.current

    console.log('[DEBUG] executeFileById - file:', currentFile?.name, 'fileId:', fileId)
    console.log('[DEBUG] executeFileById - currentNodeList:', currentNodeList.map(n => ({ nodeId: n.nodeId, fieldValue: n.fieldValue })))

    if (!currentFile) {
      console.error('文件不存在:', fileId)
      return
    }

    const content = generatePyContent(
      currentFile.fullContent, 
      currentNodeList, 
      directories,
      editedApiKey,
      {workflowId: editedWorkflowId, hasWorkflowIdVariable}
    )
    console.log('[DEBUG] executeFileById - generated content length:', content?.length)
    if (!content) {
      alert('没有可执行的内容')
      return
    }

    setShowExecuteOutput(true)

    // 设置执行状态
    setExecutionStates(prev => ({
      ...prev,
      [fileId]: {
        isExecuting: true,
        executeTask: {
          task_id: '',
          status: 'starting',
          output: [{ type: 'info', content: `正在启动 ${currentFile.name}...`, time: new Date().toISOString() }],
          fileId: fileId
        }
      }
    }))

    try {
      const response = await fetch(`${PYTHON_API_URL}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: content, timeout: 300 })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.detail || '执行请求失败')
      }

      const result = await response.json()

      setExecutionStates(prev => ({
        ...prev,
        [fileId]: {
          isExecuting: true,
          executeTask: {
            task_id: result.task_id,
            status: 'running',
            output: [{ type: 'info', content: `任务已启动: ${result.task_id}`, time: new Date().toISOString() }],
            fileId: fileId
          }
        }
      }))

      // 开始轮询
      executePollingRefs.current[fileId] = setInterval(async () => {
        try {
          const outputResponse = await fetch(`${PYTHON_API_URL}/output/${result.task_id}`)
          if (outputResponse.ok) {
            const outputData = await outputResponse.json()

            setExecutionStates(prev => ({
              ...prev,
              [fileId]: {
                isExecuting: outputData.status === 'running',
                executeTask: { ...outputData, fileId: fileId }
              }
            }))

            if (outputData.status === 'completed' || outputData.status === 'error' || outputData.status === 'cancelled') {
              if (executePollingRefs.current[fileId]) {
                clearInterval(executePollingRefs.current[fileId])
                executePollingRefs.current[fileId] = null
              }
            }
          }
        } catch (e) {
          console.error('获取输出失败:', e)
        }
      }, 500)

    } catch (error: any) {
      setExecutionStates(prev => ({
        ...prev,
        [fileId]: {
          isExecuting: false,
          executeTask: {
            task_id: 'error',
            status: 'error',
            output: [{ type: 'error', content: `执行失败: ${error.message}`, time: new Date().toISOString() }],
            fileId: fileId
          }
        }
      }))
    }
  }, [directories, editedApiKey, editedWorkflowId, hasWorkflowIdVariable])

  // 执行PY文件（当前选中文件）
  const handleExecute = useCallback(async () => {
    if (!selectedFileId) {
      alert('请先选择一个PY文件')
      return
    }
    await executeFileById(selectedFileId)
  }, [selectedFileId, executeFileById])



  // 批量执行所有文件（并行）
  const handleExecuteAll = useCallback(async () => {
    if (uploadedFiles.length === 0) {
      alert('没有可执行的文件')
      return
    }

    setShowExecuteOutput(true)

    await Promise.all(uploadedFiles.map(async (file) => {
      const currentNodeList = editedNodeListRef.current
      const content = generatePyContent(
        file.fullContent, 
        currentNodeList, 
        directories,
        editedApiKey,
        {workflowId: editedWorkflowId, hasWorkflowIdVariable}
      )

      setExecutionStates(prev => ({
        ...prev,
        [file.id]: {
          isExecuting: true,
          executeTask: {
            task_id: '',
            status: 'starting',
            output: [{ type: 'info', content: `正在启动 ${file.name}...`, time: new Date().toISOString() }],
            fileId: file.id
          }
        }
      }))

      try {
        const response = await fetch(`${PYTHON_API_URL}/execute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: content, timeout: 300 })
        })

        if (!response.ok) {
          setExecutionStates(prev => ({
            ...prev,
            [file.id]: {
              isExecuting: false,
              executeTask: {
                task_id: 'error',
                status: 'error',
                output: [{ type: 'error', content: `请求失败: ${response.status}`, time: new Date().toISOString() }],
                fileId: file.id
              }
            }
          }))
          return
        }

        const result = await response.json()

        setExecutionStates(prev => ({
          ...prev,
          [file.id]: {
            isExecuting: true,
            executeTask: {
              task_id: result.task_id,
              status: 'running',
              output: [{ type: 'info', content: `任务已启动: ${result.task_id}`, time: new Date().toISOString() }],
              fileId: file.id
            }
          }
        }))

        executePollingRefs.current[file.id] = setInterval(async () => {
          try {
            const outputResponse = await fetch(`${PYTHON_API_URL}/output/${result.task_id}`)
            if (outputResponse.ok) {
              const outputData = await outputResponse.json()
              setExecutionStates(prev => ({
                ...prev,
                [file.id]: {
                  isExecuting: outputData.status === 'running',
                  executeTask: { ...outputData, fileId: file.id }
                }
              }))

              if (outputData.status === 'completed' || outputData.status === 'error' || outputData.status === 'cancelled') {
                if (executePollingRefs.current[file.id]) {
                  clearInterval(executePollingRefs.current[file.id])
                  executePollingRefs.current[file.id] = null
                }
              }
            }
          } catch (e) {
            console.error('获取输出失败:', e)
          }
        }, 500)
      } catch (error: any) {
        setExecutionStates(prev => ({
          ...prev,
          [file.id]: {
            isExecuting: false,
            executeTask: {
              task_id: 'error',
              status: 'error',
              output: [{ type: 'error', content: `执行失败: ${error.message}`, time: new Date().toISOString() }],
              fileId: file.id
            }
          }
        }))
      }
    }))

    if (uploadedFiles.length > 0) {
      setSelectedFileId(uploadedFiles[0].id)
    }
  }, [uploadedFiles, directories, editedApiKey, editedWorkflowId, hasWorkflowIdVariable])

  // 停止指定文件的执行
  const stopFileExecutionById = useCallback(async (fileId: string) => {
    const state = executionStates[fileId]
    if (!state?.executeTask?.task_id || state.executeTask.status === 'completed' || state.executeTask.status === 'error') return

    try {
      await fetch(`${PYTHON_API_URL}/task/${state.executeTask.task_id}`, {
        method: 'DELETE'
      })

      if (executePollingRefs.current[fileId]) {
        clearInterval(executePollingRefs.current[fileId])
        executePollingRefs.current[fileId] = null
      }

      setExecutionStates(prev => ({
        ...prev,
        [fileId]: {
          isExecuting: false,
          executeTask: {
            ...prev[fileId].executeTask!,
            status: 'cancelled'
          }
        }
      }))
    } catch (error) {
      console.error('停止执行失败:', error)
    }
  }, [executionStates])

  // 停止执行（当前选中文件的执行）
  const handleStopExecute = useCallback(async () => {
    if (!selectedFileId) return
    await stopFileExecutionById(selectedFileId)
  }, [selectedFileId, stopFileExecutionById])

  // 停止所有执行
  const handleStopAllExecute = useCallback(async () => {
    for (const fileId of Object.keys(executionStates)) {
      const state = executionStates[fileId]
      if (!state?.executeTask?.task_id || state.executeTask.status === 'completed' || state.executeTask.status === 'error') continue

      try {
        await fetch(`${PYTHON_API_URL}/task/${state.executeTask.task_id}`, {
          method: 'DELETE'
        })

        if (executePollingRefs.current[fileId]) {
          clearInterval(executePollingRefs.current[fileId])
          executePollingRefs.current[fileId] = null
        }
      } catch (error) {
        console.error('停止执行失败:', error)
      }

      setExecutionStates(prev => ({
        ...prev,
        [fileId]: {
          isExecuting: false,
          executeTask: {
            ...prev[fileId].executeTask!,
            status: 'cancelled'
          }
        }
      }))
    }
  }, [executionStates])

  // 生成PY文件并下载
  const downloadGeneratedFile = useCallback(() => {
    if (!selectedFileId || !selectedFile) return
    const content = generatePyContent(
      selectedFile.fullContent, 
      editedNodeListRef.current, 
      directories,
      editedApiKey,
      {workflowId: editedWorkflowId, hasWorkflowIdVariable}
    )
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = selectedFile.name || 'modified_script.py'
    a.click()
    URL.revokeObjectURL(url)
    setHasChanges(false)
  }, [selectedFileId, selectedFile, directories, editedApiKey, editedWorkflowId, hasWorkflowIdVariable])

  // 打开添加LoRA弹窗
  const addLora = useCallback(() => {
    setAddLoraForm({
      name: '',
      loraName: '',
      category: '',
      description: '',
      link: '',
      preview: '',
      triggerWords: ''
    })
    setShowAddLoraModal(true)
  }, [])

  // 提交添加LoRA（支持多文件名）
  const submitAddLora = useCallback(async () => {
    // 使用 addLoraForm 状态数据
    const loraData = addLoraForm

    if (!loraData.name || !loraData.loraName) {
      alert('请填写名称和 LoRA 文件名')
      return
    }

    // 支持多文件名：按逗号、换行、分号分隔
    const names = loraData.loraName
      .split(/[,\n;]/)
      .map(n => n.trim())
      .filter(n => n.length > 0)

    if (names.length === 0) {
      alert('请至少填写一个 LoRA 文件名')
      return
    }

    const insertedLoras: LoraEntry[] = []

    for (const loraName of names) {
      const tempId = `lora-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`
      const newLora: LoraEntry = {
        id: tempId,
        name: loraData.name || loraName,
        loraName: loraName,
        category: loraData.category,
        description: loraData.description,
        link: loraData.link,
        preview: loraData.preview,
        triggerWords: loraData.triggerWords
      }

      try {
        const { data, error } = await supabase
          .from('loras')
          .insert({
            name: newLora.name,
            lora_name: newLora.loraName,
            category: newLora.category,
            description: newLora.description,
            link: newLora.link,
            preview: newLora.preview,
            trigger_words: newLora.triggerWords
          })
          .select()
          .single()

        if (error) {
          console.error('保存到云端失败:', error)
          insertedLoras.push({ ...newLora, remoteId: undefined })
        } else if (data) {
          insertedLoras.push({ ...newLora, id: data.id, remoteId: data.id })
        }
      } catch (e) {
        console.error('云端同步失败:', e)
        insertedLoras.push({ ...newLora, remoteId: undefined })
      }
    }

    setLoraLibrary(prev => [...prev, ...insertedLoras])
    setShowAddLoraModal(false)

    if (names.length > 1) {
      alert(`已添加 ${names.length} 个LoRA`)
    } else {
      alert('已添加 LoRA')
    }
  }, [addLoraForm])

  // 切换视频显示/隐藏
  const toggleVideoHidden = useCallback((id: string) => {
    setHiddenVideoIds(prev => {
      const newSet = new Set(prev)
      if (newSet.has(id)) {
        newSet.delete(id)
      } else {
        newSet.add(id)
      }
      return newSet
    })
  }, [])

  // 更新LoRA配置
  const updateLora = useCallback(async (id: string, field: keyof LoraEntry, value: string) => {
    setLoraLibrary(prev => prev.map(l => l.id === id ? { ...l, [field]: value } : l))

    // 同步到 Supabase
    const lora = loraLibrary.find(l => l.id === id)
    if (!lora) return

    try {
      const updateData: any = {}
      if (field === 'name') updateData.name = value
      else if (field === 'loraName') updateData.lora_name = value
      else if (field === 'category') updateData.category = value
      else if (field === 'description') updateData.description = value
      else if (field === 'link') updateData.link = value
      else if (field === 'preview') updateData.preview = value
      else if (field === 'triggerWords') updateData.trigger_words = value

      if (lora.remoteId) {
        await supabase
          .from('loras')
          .update(updateData)
          .eq('id', lora.remoteId)
      }
    } catch (e) {
      console.log('同步失败:', e)
    }
  }, [loraLibrary])

  // 删除LoRA配置
  const deleteLora = useCallback(async (id: string) => {
    const lora = loraLibrary.find(l => l.id === id)

    setLoraLibrary(prev => prev.filter(l => l.id !== id))

    // 从云端删除
    if (lora?.remoteId) {
      try {
        await supabase
          .from('loras')
          .delete()
          .eq('id', lora.remoteId)
      } catch (e) {
        console.log('云端删除失败:', e)
      }
    }
  }, [loraLibrary])

  // 导出LoRA为Excel格式
  const exportLoraLibrary = useCallback(() => {
    const header = '名称,lora_name,模型分类,模型介绍,链接,lora预览,触发词\n'
    const rows = loraLibrary.map(l => {
      return `"${l.name}","${l.loraName}","${l.category}","${l.description}","${l.link}","${l.preview}","${l.triggerWords}"`
    }).join('\n')
    const csv = header + rows
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'lora_library.csv'
    a.click()
    URL.revokeObjectURL(url)
  }, [loraLibrary])

  // 过滤节点列表
  const filteredNodeList = editedNodeList.filter(node => {
    const matchesSearch = searchTerm === '' ||
      node.fieldName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      node.fieldValue.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesNodeId = filterNodeId === '' || node.nodeId === filterNodeId
    return matchesSearch && matchesNodeId
  })

  // 获取唯一节点ID列表
  const uniqueNodeIds = [...new Set(editedNodeList.map(n => n.nodeId))]

  // 过滤LoRA列表
  const filteredLoraList = loraLibrary.filter(lora => {
    return loraSearchTerm === '' ||
      lora.name.toLowerCase().includes(loraSearchTerm.toLowerCase()) ||
      lora.loraName.toLowerCase().includes(loraSearchTerm.toLowerCase()) ||
      lora.category.toLowerCase().includes(loraSearchTerm.toLowerCase()) ||
      lora.triggerWords.toLowerCase().includes(loraSearchTerm.toLowerCase())
  })

  // 按名称合并的LoRA列表（同名合并成一个卡片）
  interface MergedLora {
    id: string  // 使用第一个LoRA的ID
    name: string
    loraNames: string[]  // 所有lora文件名列表
    categories: string[]  // 所有分类
    previews: string[]  // 所有预览图
    descriptions: string[]  // 所有描述
    links: string[]  // 所有链接
    triggerWords: string[]  // 所有触发词
    count: number  // 合并的数量
  }

  const mergedLoraList = useCallback((): MergedLora[] => {
    const mergedMap: { [key: string]: MergedLora } = {}

    filteredLoraList.forEach(lora => {
      const key = lora.name || lora.loraName || '未命名'

      if (!mergedMap[key]) {
        mergedMap[key] = {
          id: lora.id,
          name: key,
          loraNames: [],
          categories: [],
          previews: [],
          descriptions: [],
          links: [],
          triggerWords: [],
          count: 0
        }
      }

      const merged = mergedMap[key]
      merged.count++

      if (lora.loraName && !merged.loraNames.includes(lora.loraName)) {
        merged.loraNames.push(lora.loraName)
      }
      if (lora.category && !merged.categories.includes(lora.category)) {
        merged.categories.push(lora.category)
      }
      if (lora.preview && !merged.previews.includes(lora.preview)) {
        merged.previews.push(lora.preview)
      }
      if (lora.description && !merged.descriptions.includes(lora.description)) {
        merged.descriptions.push(lora.description)
      }
      if (lora.link && !merged.links.includes(lora.link)) {
        merged.links.push(lora.link)
      }
      if (lora.triggerWords) {
        const words = lora.triggerWords.split(',').map(w => w.trim()).filter(w => w)
        words.forEach(w => {
          if (!merged.triggerWords.includes(w)) {
            merged.triggerWords.push(w)
          }
        })
      }

      // 如果当前lora有预览图且merged还没有，则更新ID
      if (lora.preview) {
        merged.id = lora.id
      }
    })

    return Object.values(mergedMap)
  }, [filteredLoraList])

  // 按名称分组的LoRA列表（用于兼容现有代码）
  const groupedLoraList = useCallback(() => {
    const groups: { [key: string]: LoraEntry[] } = {}
    filteredLoraList.forEach(lora => {
      const key = lora.name || '未命名'
      if (!groups[key]) {
        groups[key] = []
      }
      groups[key].push(lora)
    })
    return groups
  }, [filteredLoraList])

  // 判断是否为长文本字段
  const isLongTextField = (fieldName: string) => {
    return ['text', 'prompt'].includes(fieldName.toLowerCase())
  }

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      {/* 顶部导航 */}
      <nav className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg flex-shrink-0">
        <div className="max-w-full mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-8">
              <h1 className="text-xl font-bold">PY Payload 编辑器</h1>
              <div className="flex space-x-1">
                <button
                  onClick={() => setActiveTab('home')}
                  className={`flex items-center px-4 py-2 rounded-lg transition-all ${
                    activeTab === 'home'
                      ? 'bg-white text-blue-600'
                      : 'text-white hover:bg-white/20'
                  }`}
                >
                  <Home className="w-4 h-4 mr-2" />
                  首页
                </button>
                <button
                  onClick={() => setActiveTab('lora')}
                  className={`flex items-center px-4 py-2 rounded-lg transition-all ${
                    activeTab === 'lora'
                      ? 'bg-white text-blue-600'
                      : 'text-white hover:bg-white/20'
                  }`}
                >
                  <Database className="w-4 h-4 mr-2" />
                  LoRA库
                 </button>
                 <button
                   onClick={() => setActiveTab('templates')}
                   className={`flex items-center px-4 py-2 rounded-lg transition-all ${
                     activeTab === 'templates'
                       ? 'bg-white text-blue-600'
                       : 'text-white hover:bg-white/20'
                   }`}
                 >
                   <FileCode className="w-4 h-4 mr-2" />
                   模板记录
                 </button>
                  {/* 用户管理按钮 - 仅管理员可见 */}
                 {currentUser && isAdmin(currentUser.email) && (
                   <button
                     onClick={() => {
                       setActiveTab('admin')
                     }}
                     className={`flex items-center px-4 py-2 rounded-lg transition-all ${
                       activeTab === 'admin'
                         ? 'bg-white text-blue-600'
                         : 'text-white hover:bg-white/20'
                     }`}
                   >
                     <Shield className="w-4 h-4 mr-2" />
                     用户管理
                   </button>
                 )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              {/* 用户认证按钮 */}
              {authLoading ? (
                <div className="w-8 h-8 rounded-full bg-white/20 animate-pulse" />
              ) : currentUser ? (
                <div className="flex items-center gap-2">
                  <div className="flex items-center px-3 py-1.5 bg-white/10 rounded-lg text-white text-sm">
                    <User className="w-4 h-4 mr-2" />
                    {currentUser.email?.split('@')[0] || '用户'}
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center px-3 py-1.5 bg-red-500 hover:bg-red-600 rounded-lg text-white text-sm transition-colors"
                    title="登出"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setAuthMode('login')
                    setAuthError(null)
                    setAuthSuccess(null)
                    setShowAuthModal(true)
                  }}
                  className="flex items-center px-4 py-2 bg-white text-blue-600 rounded-lg hover:bg-gray-100 transition-colors text-sm font-medium"
                >
                  <LogIn className="w-4 h-4 mr-2" />
                  登录
                </button>
              )}
              {activeTab === 'home' && (
                <button
                  onClick={() => setShowSettings(!showSettings)}
                  className={`flex items-center px-4 py-2 rounded-lg transition-all ${
                    showSettings ? 'bg-white text-blue-600' : 'text-white hover:bg-white/20'
                  }`}
                >
                  <Settings className="w-4 h-4 mr-2" />
                  设置
                </button>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* 主内容区 - 需要登录 */}
      <main className="flex-1 p-4 overflow-hidden flex flex-col">
        {!currentUser && !authLoading ? (
          // 未登录时显示登录提示
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center bg-white rounded-xl shadow-lg p-12 max-w-md">
              <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-full flex items-center justify-center">
                <Lock className="w-10 h-10 text-white" />
              </div>
              <h2 className="text-2xl font-bold text-gray-800 mb-4">请先登录</h2>
              <p className="text-gray-500 mb-8">登录后即可使用 PY Payload 编辑器</p>
              <button
                onClick={() => {
                  setAuthMode('login')
                  setAuthError(null)
                  setAuthSuccess(null)
                  setShowAuthModal(true)
                }}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg font-medium hover:from-blue-700 hover:to-indigo-700 transition-all shadow-md flex items-center justify-center"
              >
                <LogIn className="w-5 h-5 mr-2" />
                登录 / 注册
              </button>
            </div>
          </div>
        ) : currentUser ? (
          // 已登录，显示内容
          <>
            {activeTab === 'home' && (
          <div className="h-full flex flex-col lg:flex-row gap-4 overflow-hidden">
            {/* 左侧：文件列表和设置 - 可折叠 */}
            {showSettings && (
              <div className="w-full lg:w-80 bg-white rounded-xl shadow-md p-4 flex-shrink-0 overflow-y-auto flex flex-col">
                <h2 className="text-lg font-semibold text-gray-800 mb-4 flex items-center">
                  <Upload className="w-5 h-5 mr-2 text-blue-600" />
                  上传PY文件
                </h2>

                {/* 文件上传区域 */}
                <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:border-blue-500 transition-colors mb-4">
                  <input
                    type="file"
                    accept=".py"
                    onChange={handlePyFilesUpload}
                    className="hidden"
                    id="py-files-upload"
                    multiple
                  />
                  <label htmlFor="py-files-upload" className="cursor-pointer">
                    <FolderOpen className="w-8 h-8 mx-auto text-gray-400 mb-2" />
                    <p className="text-gray-600 text-sm">点击上传多个PY文件</p>
                  </label>
                </div>

                {/* 默认模板文件 - 动态加载 */}
                <div className="mb-4">
                   <div className="flex items-center justify-between mb-2">
                     <h3 className="text-sm font-medium text-gray-700 flex items-center">
                       <FileCode className="w-4 h-4 mr-1 text-purple-600" />
                       模板文件
                     </h3>
                     <div className="flex gap-2">
                       <button
                         onClick={scanTemplates}
                         className="text-xs text-green-600 hover:text-green-700 flex items-center"
                          title="扫描并更新模板配置。如果Python后端运行，会自动保存到文件；否则会下载更新后的配置文件。"
                       >
                         <RefreshCw className="w-3 h-3 mr-1" />
                         刷新
                       </button>
                       <button
                         onClick={() => setShowTemplateOrderEditor(true)}
                         className="text-xs text-blue-600 hover:text-blue-700 flex items-center"
                         title="调整模板顺序"
                       >
                         <Settings className="w-3 h-3 mr-1" />
                         排序
                       </button>
                     </div>
                   </div>
                  <div className="grid grid-cols-2 gap-2">
                    {templateList.filter(t => t.enabled).map((template, index) => (
                      <div key={template.path} className="relative">
                        <button
                          onClick={() => loadDefaultFile(template.path)}
                          className="w-full p-2 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg text-left transition-colors"
                        >
                          <div className="text-xs font-medium text-purple-700 truncate">{template.name}</div>
                          {template.workflowId && (
                            <div className="text-xs text-gray-400 mt-0.5 truncate">WF: {template.workflowId}</div>
                          )}
                        </button>
                        <button
                          onClick={() => openTemplateEditor(template.name, template.path)}
                          className="absolute top-1 right-1 p-1 bg-purple-200 hover:bg-purple-300 rounded text-purple-700 opacity-0 hover:opacity-100 transition-opacity"
                          title="编辑模板"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400 mt-2">点击加载模板，悬停右上角编辑按钮可修改</p>
                </div>

                {/* 工作流配置 - 可保存/加载 */}
                <div className="mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium text-gray-700 flex items-center">
                      <FileJson className="w-4 h-4 mr-1 text-blue-600" />
                      工作流配置
                    </h3>
                    <span className="text-xs text-gray-500">{savedWorkflows.length}个</span>
                  </div>

                  {/* 保存按钮 */}
                  <button
                    onClick={() => setShowSaveWorkflowModal(true)}
                    disabled={editedNodeList.length === 0}
                    className="w-full p-2 mb-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-lg text-sm flex items-center justify-center transition-colors"
                  >
                    <Save className="w-4 h-4 mr-1" />
                    保存当前工作流
                  </button>

                  {/* 工作流列表 */}
                  {savedWorkflows.length === 0 ? (
                    <div className="text-xs text-gray-400 text-center py-4 border border-dashed border-gray-300 rounded-lg">
                      暂无保存的工作流<br/>
                      <span className="text-xs">在识别内容中编辑后点击上方按钮保存</span>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {savedWorkflows.map((workflow, index) => (
                        <div
                          key={workflow.id}
                          onClick={() => loadSavedWorkflow(workflow.id)}
                          className="relative p-2 bg-gray-50 hover:bg-blue-50 border border-gray-200 hover:border-blue-300 rounded-lg cursor-pointer transition-colors group"
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-medium text-gray-700 truncate">
                                {index + 1}. {workflow.name}
                              </div>
                              <div className="text-xs text-gray-400 mt-0.5">
                                Workflow: {workflow.workflowId} | {workflow.nodeList.length}个节点
                              </div>
                            </div>
                            <button
                              onClick={(e) => deleteSavedWorkflow(workflow.id, e)}
                              className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-100 rounded transition-all ml-1"
                              title="删除工作流"
                            >
                              <Trash2 className="w-3 h-3 text-red-500" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 目录配置 */}
                <div className="mb-4">
                  <h3 className="text-sm font-medium text-gray-700 mb-2">目录配置</h3>
                  <div className="space-y-2">
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs text-gray-600 mb-1">输入目录1</label>
                        <button
                          onClick={() => handleOpenDirectory(directories.inputDir1)}
                          className="text-xs text-blue-600 hover:text-blue-700 flex items-center"
                        >
                          <Folder className="w-3 h-3 mr-1" />
                          一键打开
                        </button>
                      </div>
                      <input
                        type="text"
                        value={directories.inputDir1}
                        onChange={(e) => updateDirectory('inputDir1', e.target.value)}
                        placeholder="输入目录1路径"
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs text-gray-600 mb-1">输入目录2</label>
                        <button
                          onClick={() => handleOpenDirectory(directories.inputDir2)}
                          className="text-xs text-blue-600 hover:text-blue-700 flex items-center"
                        >
                          <Folder className="w-3 h-3 mr-1" />
                          一键打开
                        </button>
                      </div>
                      <input
                        type="text"
                        value={directories.inputDir2}
                        onChange={(e) => updateDirectory('inputDir2', e.target.value)}
                        placeholder="输入目录2路径"
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs text-gray-600 mb-1">输出目录</label>
                        <button
                          onClick={() => handleOpenDirectory(directories.outputDir)}
                          className="text-xs text-blue-600 hover:text-blue-700 flex items-center"
                        >
                          <Folder className="w-3 h-3 mr-1" />
                          一键打开
                        </button>
                      </div>
                      <input
                        type="text"
                        value={directories.outputDir}
                        onChange={(e) => updateDirectory('outputDir', e.target.value)}
                        placeholder="输出目录路径"
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* base_payload 配置粘贴区域 */}
                <div className="mb-4">
                  <h3 className="text-sm font-medium text-gray-700 mb-2">粘贴 base_payload 配置</h3>
                  <textarea
                    value={rawPayload}
                    onChange={(e) => setRawPayload(e.target.value)}
                    rows={6}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-xs font-mono resize-y"
                    placeholder={`粘贴 base_payload 内容，例如：
{
    "nodeId": "263",
    "fieldName": "lora_name",
    "fieldValue": "xxx.safetensors"
}`}
                  />
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => handleBasePayloadPaste(rawPayload)}
                      disabled={!rawPayload.trim()}
                      className="flex-1 px-3 py-1.5 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors text-sm disabled:opacity-50"
                    >
                      解析配置
                    </button>
                    <button
                      onClick={() => {
                        setRawPayload('')
                        setEditedNodeList([])
                      }}
                      className="px-3 py-1.5 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors text-sm"
                    >
                      清空
                    </button>
                  </div>
                </div>

                {/* 文件列表 */}
                {uploadedFiles.length > 0 && (
                  <div className="mb-4">
                    <h3 className="text-sm font-medium text-gray-700 mb-2">已上传文件 ({uploadedFiles.length})</h3>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {uploadedFiles.map(file => (
                        <div
                          key={file.id}
                          onClick={() => handleSelectFile(file.id)}
                          className={`p-2 rounded-lg cursor-pointer flex items-center justify-between group ${
                            selectedFileId === file.id
                              ? 'bg-blue-100 border border-blue-300'
                              : 'bg-gray-50 hover:bg-gray-100'
                          }`}
                        >
                          <div className="flex items-center overflow-hidden">
                            <FileCode className="w-4 h-4 mr-2 flex-shrink-0 text-blue-500" />
                            <span className="text-sm truncate" title={file.name}>{file.name}</span>
                            {file.payload && (
                              <span className="ml-2 text-xs text-green-600 flex-shrink-0">
                                {file.payload.nodeInfoList.length}项
                              </span>
                            )}
                            {!file.payload && (
                              <span className="ml-2 text-xs text-red-500 flex-shrink-0">解析失败</span>
                            )}
                          </div>
                           <div className="flex items-center opacity-0 group-hover:opacity-100 transition-all">
                             {(() => {
                               const fileState = executionStates[file.id]
                               const isExecuting = fileState?.isExecuting
                               const status = fileState?.executeTask?.status
                               
                               if (isExecuting) {
                                 return (
                                   <button
                                     onClick={(e) => {
                                       e.stopPropagation()
                                       stopFileExecutionById(file.id)
                                     }}
                                     className="p-1 hover:bg-red-100 rounded transition-colors"
                                     title="停止执行"
                                   >
                                     <X className="w-4 h-4 text-red-500" />
                                   </button>
                                 )
                               } else if (status === 'completed') {
                                 return (
                                   <button
                                     onClick={(e) => {
                                       e.stopPropagation()
                                       executeFileById(file.id)
                                     }}
                                     className="p-1 hover:bg-green-100 rounded transition-colors"
                                     title="重新执行"
                                   >
                                     <CheckCircle className="w-4 h-4 text-green-500" />
                                   </button>
                                 )
                               } else if (status === 'error') {
                                 return (
                                   <button
                                     onClick={(e) => {
                                       e.stopPropagation()
                                       executeFileById(file.id)
                                     }}
                                     className="p-1 hover:bg-orange-100 rounded transition-colors"
                                     title="重新执行（之前失败）"
                                   >
                                     <AlertCircle className="w-4 h-4 text-orange-500" />
                                   </button>
                                 )
                               } else {
                                 return (
                                   <button
                                     onClick={(e) => {
                                       e.stopPropagation()
                                       executeFileById(file.id)
                                     }}
                                     className="p-1 hover:bg-green-100 rounded transition-colors"
                                     title="执行文件"
                                   >
                                     <Play className="w-4 h-4 text-green-500" />
                                   </button>
                                 )
                               }
                             })()}
                             <button
                               onClick={(e) => {
                                 e.stopPropagation()
                                 handleDeleteFile(file.id, e)
                               }}
                               className="p-1 hover:bg-red-100 rounded transition-colors"
                               title="删除文件"
                             >
                               <X className="w-4 h-4 text-red-500" />
                             </button>
                           </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 中间：识别内容 - 主区域 */}
            <div className="flex-1 bg-white rounded-xl shadow-md p-4 flex flex-col min-h-0 overflow-hidden">
              <div className="flex items-center justify-between mb-3 flex-shrink-0">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center">
                  <Edit3 className="w-5 h-5 mr-2 text-blue-600" />
                  识别内容
                  {selectedFile?.payload && (
                    <span className="ml-2 px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs">
                      Workflow: {selectedFile.payload.workflowId}
                    </span>
                  )}
                  {selectedFile && (
                    <span className="ml-2 text-sm text-gray-500">- {selectedFile.name}</span>
                  )}
                </h2>
                <div className="flex items-center gap-2">
                  {editedNodeList.length > 0 && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="搜索..."
                        className="w-32 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                      />
                      <select
                        value={filterNodeId}
                        onChange={(e) => setFilterNodeId(e.target.value)}
                        className="px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">所有节点</option>
                        {uniqueNodeIds.map(id => (
                          <option key={id} value={id}>节点 {id}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {hasChanges && (
                    <button
                      onClick={downloadGeneratedFile}
                      className="flex items-center px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm"
                    >
                      <Download className="w-4 h-4 mr-1" />
                      下载
                    </button>
                  )}
                </div>
              </div>

              {!selectedFile ? (
                <div className="flex-1 flex items-center justify-center text-gray-400">
                  <div className="text-center">
                    <FileJson className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p>请上传PY文件以查看解析内容</p>
                    <p className="text-xs mt-2">支持同时上传多个文件</p>
                  </div>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto pr-2">
                  {/* APIKEY 编辑框 */}
                  <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-medium text-blue-800">API Key</label>
                      <button
                        onClick={() => handleCopyPath(editedApiKey)}
                        className="text-xs text-blue-600 hover:text-blue-700 flex items-center"
                      >
                        <Copy className="w-3 h-3 mr-1" />
                        复制
                      </button>
                    </div>
                    <input
                      type="text"
                      value={editedApiKey}
                      onChange={(e) => updateApiKey(e.target.value)}
                      className="w-full px-3 py-2 border border-blue-300 rounded text-sm font-mono focus:ring-2 focus:ring-blue-500 mb-2"
                      placeholder="请输入API Key"
                    />
                    
                    {/* API Key 预设 */}
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-xs text-gray-500 mr-1">预设:</span>
                      {apiKeyPresets.length > 0 ? (
                        <>
                          {apiKeyPresets.map((preset, index) => (
                            <div key={index} className="flex items-center gap-0.5 bg-blue-100 rounded">
                              <button
                                onClick={() => selectApiKeyPreset(preset)}
                                className="px-2 py-0.5 text-xs text-blue-700 hover:bg-blue-200 transition-colors truncate max-w-[120px]"
                                title={preset}
                              >
                                {preset.length > 15 ? preset.substring(0, 12) + '...' : preset}
                              </button>
                              <button
                                onClick={() => deleteApiKeyPreset(index)}
                                className="px-1 py-0.5 text-xs text-red-500 hover:bg-red-200 rounded-r transition-colors"
                                title="删除预设"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                          <button
                            onClick={addApiKeyPreset}
                            disabled={!editedApiKey.trim() || apiKeyPresets.includes(editedApiKey)}
                            className="ml-1 px-2 py-0.5 text-xs bg-green-500 text-white rounded hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            title="添加当前值为预设"
                          >
                            +
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-gray-400">暂无预设</span>
                          <button
                            onClick={addApiKeyPreset}
                            disabled={!editedApiKey.trim()}
                            className="px-2 py-0.5 text-xs bg-green-500 text-white rounded hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            title="添加当前值为预设"
                          >
                            添加预设
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Workflow ID 编辑框 */}
                  <div className="p-3 bg-green-50 rounded-lg border border-green-200 mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-medium text-green-800">Workflow ID</label>
                      <button
                        onClick={() => handleCopyPath(editedWorkflowId)}
                        className="text-xs text-blue-600 hover:text-blue-700 flex items-center"
                      >
                        <Copy className="w-3 h-3 mr-1" />
                        复制
                      </button>
                    </div>
                    <input
                      type="text"
                      value={editedWorkflowId}
                      onChange={(e) => updateWorkflowId(e.target.value)}
                      className="w-full px-3 py-2 border border-green-300 rounded text-sm font-mono focus:ring-2 focus:ring-green-500 mb-2"
                      placeholder="请输入Workflow ID"
                    />
                    
                    {/* Workflow ID 预设 */}
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-xs text-gray-500 mr-1">预设:</span>
                      {workflowIdPresets.length > 0 ? (
                        <>
                          {workflowIdPresets.map((preset, index) => (
                            <div key={index} className="flex items-center gap-0.5 bg-green-100 rounded">
                              <button
                                onClick={() => selectWorkflowIdPreset(preset)}
                                className="px-2 py-0.5 text-xs text-green-700 hover:bg-green-200 transition-colors truncate max-w-[120px]"
                                title={preset}
                              >
                                {preset.length > 15 ? preset.substring(0, 12) + '...' : preset}
                              </button>
                              <button
                                onClick={() => deleteWorkflowIdPreset(index)}
                                className="px-1 py-0.5 text-xs text-red-500 hover:bg-red-200 rounded-r transition-colors"
                                title="删除预设"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                          <button
                            onClick={addWorkflowIdPreset}
                            disabled={!editedWorkflowId.trim() || workflowIdPresets.includes(editedWorkflowId)}
                            className="ml-1 px-2 py-0.5 text-xs bg-green-500 text-white rounded hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            title="添加当前值为预设"
                          >
                            +
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-gray-400">暂无预设</span>
                          <button
                            onClick={addWorkflowIdPreset}
                            disabled={!editedWorkflowId.trim()}
                            className="px-2 py-0.5 text-xs bg-green-500 text-white rounded hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            title="添加当前值为预设"
                          >
                            添加预设
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {filteredNodeList.length === 0 ? (
                    <p className="text-center py-8 text-gray-400">没有匹配的结果</p>
                  ) : (
                    <div className="space-y-2">
                      {filteredNodeList.map((node, index) => {
                        const isLongText = isLongTextField(node.fieldName)
                        const originalIndex = editedNodeList.indexOf(node)
                        return (
                          <div key={originalIndex} className="p-3 bg-gray-50 rounded-lg border border-gray-200 hover:border-blue-300 transition-colors">
                            <div className={`grid gap-2 ${isLongText ? 'grid-cols-1' : 'grid-cols-3'}`}>
                              <div>
                                <label className="text-xs text-gray-500 block mb-1">节点ID</label>
                                <input
                                  type="text"
                                  value={node.nodeId}
                                  onChange={(e) => updateNodeValue(originalIndex, 'nodeId', e.target.value)}
                                  className="w-full px-2 py-1 border border-gray-300 rounded text-sm font-mono"
                                />
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 block mb-1">字段名</label>
                                <input
                                  type="text"
                                  value={node.fieldName}
                                  onChange={(e) => updateNodeValue(originalIndex, 'fieldName', e.target.value)}
                                  className="w-full px-2 py-1 border border-gray-300 rounded text-sm font-mono"
                                />
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 block mb-1">
                                  字段值
                                  {isLongText && <span className="text-green-600 ml-1">(长文本)</span>}
                                  {node.fieldName.toLowerCase() === 'value' && (
                                    <span className="ml-2 text-xs text-orange-600">(可选快捷模板)</span>
                                  )}
                                  {node.fieldName.toLowerCase().includes('lora') && (
                                    <button
                                      onClick={() => {
                                        setEditingLoraIndex(originalIndex)
                                        setShowLoraPicker(true)
                                      }}
                                      className="ml-2 px-2 py-0.5 bg-purple-100 text-purple-700 rounded text-xs hover:bg-purple-200 transition-colors"
                                    >
                                      选择 LoRA
                                    </button>
                                  )}
                                </label>
                                {isLongText ? (
                                  <textarea
                                    value={node.fieldValue}
                                    onChange={(e) => updateNodeValue(originalIndex, 'fieldValue', e.target.value)}
                                    rows={8}
                                    className="w-full px-2 py-1 border border-gray-300 rounded text-sm font-mono resize-y min-h-[160px]"
                                    placeholder="请输入文本内容..."
                                  />
                                ) : (
                                  <>
                                    {/* value字段的快捷选项 - 直接替换内容 */}
                                    {node.fieldName.toLowerCase() === 'value' && (
                                      <div className="mb-1.5">
                                        <span className="text-xs text-gray-500 block mb-1">快捷模板（点击直接替换）:</span>
                                        <div className="flex gap-2">
                                          <button
                                            onClick={() => updateNodeValue(originalIndex, 'fieldValue', '{duration}')}
                                            className="flex-1 px-3 py-1.5 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg text-sm hover:from-blue-600 hover:to-blue-700 transition-all shadow-sm hover:shadow-md font-mono"
                                          >
                                            {'{duration}'}
                                          </button>
                                          <button
                                            onClick={() => updateNodeValue(originalIndex, 'fieldValue', '{resolution}')}
                                            className="flex-1 px-3 py-1.5 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-lg text-sm hover:from-green-600 hover:to-green-700 transition-all shadow-sm hover:shadow-md font-mono"
                                          >
                                            {'{resolution}'}
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                    <div className="flex gap-1">
                                      <input
                                        type="text"
                                        value={node.fieldValue}
                                        onChange={(e) => updateNodeValue(originalIndex, 'fieldValue', e.target.value)}
                                        className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm font-mono"
                                      />
                                      {node.fieldName.toLowerCase().includes('lora') && (
                                        <button
                                          onClick={() => {
                                            setEditingLoraIndex(originalIndex)
                                            setShowLoraPicker(true)
                                          }}
                                          className="px-2 py-1 bg-purple-600 text-white rounded text-sm hover:bg-purple-700 transition-colors"
                                          title="从 LoRA 库选择"
                                        >
                                          <Database className="w-4 h-4" />
                                        </button>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="mt-2 text-xs text-gray-500 flex-shrink-0">
                共识别 {editedNodeList.length} 个配置项
                {hasChanges && <span className="text-orange-500 ml-2">(有未保存的更改)</span>}
              </div>
            </div>

            {/* 右侧：生成文件预览 - 可折叠 */}
            {showSettings && (
              <div className="w-full lg:w-80 bg-white rounded-xl shadow-md p-4 flex-shrink-0 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between mb-3 flex-shrink-0">
                  <h2 className="text-lg font-semibold text-gray-800 flex items-center">
                    <FileJson className="w-5 h-5 mr-2 text-green-600" />
                    文件预览
                  </h2>
                  <div className="flex gap-2">
                    <button
                      onClick={handleExecute}
                      disabled={!selectedFile || isExecuting}
                      className="flex items-center px-3 py-1.5 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors text-sm disabled:opacity-50"
                    >
                      <Play className="w-4 h-4 mr-1" />
                      执行
                    </button>
                    {uploadedFiles.length > 1 && (
                      <button
                        onClick={isExecuting ? handleStopAllExecute : handleExecuteAll}
                        disabled={!isExecuting && uploadedFiles.length === 0}
                        className={`flex items-center px-3 py-1.5 rounded-lg transition-colors text-sm disabled:opacity-50 ${
                          isExecuting
                            ? 'bg-red-600 text-white hover:bg-red-700'
                            : 'bg-purple-600 text-white hover:bg-purple-700'
                        }`}
                      >
                        {isExecuting ? (
                          <>
                            <X className="w-4 h-4 mr-1" />
                            停止全部
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 mr-1" />
                            执行全部({uploadedFiles.length})
                          </>
                        )}
                      </button>
                    )}
                    {hasChanges && (
                      <button
                        onClick={downloadGeneratedFile}
                        className="flex items-center px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm"
                      >
                        <Download className="w-4 h-4 mr-1" />
                        下载
                      </button>
                    )}
                  </div>
                </div>

                {/* 配置上传框 */}
                <div className="mb-3 flex-shrink-0">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium text-gray-700">base_payload 配置</label>
                    <div className="flex gap-2">
                      <input
                        type="file"
                        accept=".py,.txt,.json"
                        onChange={handleRawPayloadUpload}
                        className="hidden"
                        id="raw-payload-upload"
                      />
                      <label htmlFor="raw-payload-upload" className="cursor-pointer">
                        <span className="inline-flex items-center px-2 py-1 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition-colors text-xs">
                          <FileUp className="w-3 h-3 mr-1" />
                          上传
                        </span>
                      </label>
                       <button
                         onClick={handleCopyPayload}
                         className="inline-flex items-center px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition-colors text-xs"
                       >
                         <Copy className="w-3 h-3 mr-1" />
                         一键复制
                       </button>
                       <button
                         onClick={handleSaveToTemplates}
                         className="inline-flex items-center px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors text-xs"
                       >
                         <Save className="w-3 h-3 mr-1" />
                         保存模板
                       </button>
                     </div>
                  </div>
                  <textarea
                    value={generatePayloadPreview() || rawPayload}
                    onChange={(e) => {
                      setRawPayload(e.target.value)
                      setHasChanges(true)
                    }}
                    rows={10}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs font-mono resize-y"
                    placeholder="payload配置将显示在这里"
                  />
                </div>

                {/* Python执行输出面板 - 内嵌在右侧，可调节高度 */}
                <div className="mb-3 flex-shrink-0 border border-orange-200 rounded-lg overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-2 bg-gradient-to-r from-orange-50 to-yellow-50 border-b border-orange-200">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-orange-600" />
                      <span className="text-sm font-medium text-orange-700">执行输出</span>
                      {isExecuting && (
                        <span className="px-1.5 py-0.5 rounded text-xs bg-blue-100 text-blue-700">
                          运行中 ({Object.values(executionStates).filter(s => s.isExecuting).length})
                        </span>
                      )}
                    </div>
                    <div className="flex gap-1">
                      {uploadedFiles.length > 1 && (
                        <>
                          {isExecuting ? (
                            <button
                              onClick={handleStopAllExecute}
                              className="p-1 hover:bg-red-100 rounded transition-colors"
                              title="停止所有"
                            >
                              <X className="w-4 h-4 text-red-500" />
                            </button>
                          ) : (
                            <button
                              onClick={handleExecuteAll}
                              className="p-1 hover:bg-green-100 rounded transition-colors"
                              title="执行所有"
                            >
                              <Play className="w-4 h-4 text-green-500" />
                            </button>
                          )}
                        </>
                      )}
                      {executeTask?.status === 'running' && (
                        <button
                          onClick={handleStopExecute}
                          className="p-1 hover:bg-red-100 rounded transition-colors"
                          title="停止"
                        >
                          <X className="w-4 h-4 text-red-500" />
                        </button>
                      )}
                      {(executeTask?.status === 'completed' || executeTask?.status === 'error' || executeTask?.status === 'cancelled') && (
                        <button
                          onClick={() => {
                            if (selectedFileId) {
                              setExecutionStates(prev => {
                                const newState = { ...prev }
                                delete newState[selectedFileId]
                                return newState
                              })
                            }
                          }}
                          className="p-1 hover:bg-gray-100 rounded transition-colors"
                          title="清除"
                        >
                          <Trash2 className="w-4 h-4 text-gray-500" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 执行文件标签页 */}
                  {Object.keys(executionStates).length > 0 && (
                    <div className="flex flex-wrap gap-1 px-2 py-1 bg-gray-100 border-b border-gray-200">
                      {Object.entries(executionStates).map(([fileId, state]) => {
                        const file = uploadedFiles.find(f => f.id === fileId)
                        return (
                          <button
                            key={fileId}
                            onClick={() => setSelectedFileId(fileId)}
                            className={`px-2 py-0.5 rounded text-xs flex items-center gap-1 transition-colors ${
                              selectedFileId === fileId
                                ? 'bg-orange-200 text-orange-800'
                                : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${
                              state.isExecuting ? 'bg-blue-500 animate-pulse' :
                              state.executeTask?.status === 'completed' ? 'bg-green-500' :
                              state.executeTask?.status === 'error' ? 'bg-red-500' :
                              state.executeTask?.status === 'cancelled' ? 'bg-yellow-500' :
                              'bg-gray-400'
                            }`} />
                            <span className="truncate max-w-[100px]">{file?.name || '未知'}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {/* 可调节高度的输出区域 */}
                  <div
                    className="overflow-auto p-2 bg-gray-900"
                    style={{ height: `${executeOutputHeight}px`, minHeight: '64px', maxHeight: '500px' }}
                  >
                    {executeTask?.output && executeTask.output.length > 0 ? (
                      <div className="font-mono text-xs space-y-0.5">
                        {executeTask.output.map((line, index) => (
                          <div
                            key={index}
                            className={`${
                              line.type === 'error' ? 'text-red-400' :
                              line.type === 'info' ? 'text-blue-400' :
                              'text-green-400'
                            }`}
                          >
                            {line.type === 'error' && <span className="text-red-500 mr-1">ERROR:</span>}
                            {line.content}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center justify-center h-full text-gray-500 text-xs">
                        {isExecuting ? (
                          <div className="flex items-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                            <span>正在执行...</span>
                          </div>
                        ) : (
                          <span>点击执行按钮运行Python脚本</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 高度调节控制 */}
                  <div className="flex items-center justify-center py-1 bg-gray-100 border-t border-gray-200 cursor-ns-resize select-none">
                    <div
                      className="w-full h-4 flex items-center justify-center hover:bg-gray-200 transition-colors"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        const startY = e.clientY
                        const startHeight = executeOutputHeight
                        const onMouseMove = (moveEvent: MouseEvent) => {
                          const delta = startY - moveEvent.clientY
                          const newHeight = Math.min(500, Math.max(64, startHeight + delta))
                          setExecuteOutputHeight(newHeight)
                        }
                        const onMouseUp = () => {
                          document.removeEventListener('mousemove', onMouseMove)
                          document.removeEventListener('mouseup', onMouseUp)
                        }
                        document.addEventListener('mousemove', onMouseMove)
                        document.addEventListener('mouseup', onMouseUp)
                      }}
                    >
                      <div className="w-8 h-1 bg-gray-400 rounded-full" />
                    </div>
                  </div>
                </div>

                {/* 文件替换预览 - 只显示 nodeInfoList 部分 */}
                <div className="flex-1 flex flex-col flex-shrink-0">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium text-gray-700">文件替换</label>
                    <button
                      onClick={() => {
                        const nodeListContent = generateNodeListOnly()
                        if (nodeListContent) {
                          navigator.clipboard.writeText(nodeListContent).then(() => {
                            alert('已复制到剪贴板')
                          })
                        }
                      }}
                      className="inline-flex items-center px-2 py-1 bg-purple-100 text-purple-700 rounded hover:bg-purple-200 transition-colors text-xs"
                    >
                      <Copy className="w-3 h-3 mr-1" />
                      一键复制
                    </button>
                  </div>
                  <div className="flex-1 bg-gray-900 rounded-lg p-3 overflow-auto">
                    <pre className="text-green-400 text-xs font-mono whitespace-pre-wrap">
                      {generateNodeListOnly() || '# 上传文件后将显示替换内容'}
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'lora' && (
          <div className="h-full flex gap-4" style={{ height: 'calc(100vh - 120px)' }}>
            {/* 左侧：LoRA卡片列表（可滚动区域） */}
            <div className="flex-1 bg-white rounded-xl shadow-md flex flex-col overflow-hidden min-w-0" style={{ maxHeight: '100%' }}>
              {/* 顶部工具栏 */}
              <div className="px-3 py-2 border-b flex items-center justify-between flex-shrink-0">
                <div className="flex items-center">
                  <h2 className="text-base font-semibold text-gray-800 flex items-center">
                    <Database className="w-4 h-4 mr-2 text-purple-600" />
                    LoRA 库
                    <span className="ml-2 text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">
                      {mergedLoraList().length}个
                    </span>
                  </h2>
                  {/* 同步状态指示器 */}
                  <div className="ml-3 flex items-center gap-1.5">
                    {isSyncing ? (
                      <RefreshCw className="w-3.5 h-3.5 text-blue-500 animate-spin" />
                    ) : syncStatus === 'connected' ? (
                      <Cloud className="w-3.5 h-3.5 text-green-500" />
                    ) : (
                      <CloudOff className="w-3.5 h-3.5 text-gray-400" />
                    )}
                    <span className={`text-xs ${
                      isSyncing ? 'text-blue-500' :
                      syncStatus === 'connected' ? 'text-green-600' : 'text-gray-500'
                    }`}>
                      {isSyncing ? '同步中...' :
                       syncStatus === 'connected' ? '已连接' : '未连接'}
                    </span>
                    {lastSyncTime && (
                      <span className="text-xs text-gray-400 ml-1">
                        {lastSyncTime.toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={handleExcelUpload}
                    className="hidden"
                    id="excel-upload"
                  />
                  <label htmlFor="excel-upload">
                    <span className="inline-flex items-center px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer transition-colors text-xs">
                      <Upload className="w-3 h-3 mr-1" />
                      导入
                    </span>
                  </label>
                  <button
                    onClick={exportLoraLibrary}
                    className="flex items-center px-2 py-1 bg-green-600 text-white rounded hover:bg-green-700 transition-colors text-xs"
                  >
                    <Save className="w-3 h-3 mr-1" />
                    导出
                  </button>
                  <button
                    onClick={addLora}
                    className="flex items-center px-2 py-1 bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors text-xs"
                  >
                    <Plus className="w-3 h-3 mr-1" />
                    添加
                  </button>
                </div>
              </div>

              {/* 搜索框 */}
              <div className="px-3 py-2 border-b flex-shrink-0">
                <input
                  type="text"
                  value={loraSearchTerm}
                  onChange={(e) => setLoraSearchTerm(e.target.value)}
                  placeholder="搜索..."
                  className="w-full px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-purple-500"
                />
              </div>

              {/* 错误消息提示 */}
              {syncError && (
                <div className="mx-3 mt-2 p-2 bg-red-50 border border-red-200 rounded text-xs text-red-600 flex-shrink-0">
                  <div className="font-medium mb-1">连接失败</div>
                  <div>{syncError}</div>
                  <div className="mt-1 text-red-400">
                    请在 Supabase 控制台执行以下 SQL 创建表：
                  </div>
                  <pre className="mt-1 p-2 bg-white border rounded text-xs overflow-x-auto whitespace-pre-wrap">
{`CREATE TABLE IF NOT EXISTS public.loras (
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

-- 允许公开插入/读取/更新/删除
GRANT ALL ON public.loras TO anon, authenticated, postgres;
ALTER TABLE public.loras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all" ON public.loras FOR ALL USING (true) WITH CHECK (true);`}
                  </pre>
                </div>
              )}

              {/* LoRA卡片网格 - 可滚动，滚动条始终可见 */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent hover:scrollbar-thumb-gray-400">
                {mergedLoraList().length === 0 ? (
                  <div className="text-center py-12 text-gray-400 text-sm">
                    暂无LoRA配置
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {mergedLoraList().map(merged => {
                      const isSelected = selectedLoraId === merged.id
                      const primaryPreview = merged.previews[0] || ''
                      const isVideo = primaryPreview && (
                        primaryPreview.endsWith('.mp4') ||
                        primaryPreview.endsWith('.webm') ||
                        primaryPreview.includes('video')
                      )

                      return (
                        <div
                          key={merged.id}
                          onClick={() => setSelectedLoraId(merged.id)}
                          className={`rounded-lg border cursor-pointer transition-all overflow-hidden ${
                            isSelected
                              ? 'border-purple-500 ring-2 ring-purple-200 bg-purple-50'
                              : 'border-gray-200 hover:border-purple-300 hover:shadow-md bg-white'
                          }`}
                        >
                          {/* 预览图/视频 */}
                          {primaryPreview ? (
                            <div className="h-32 bg-gray-100 relative overflow-hidden flex items-center justify-center">
                              {isVideo && !hiddenVideoIds.has(merged.id) ? (
                                <video
                                  src={primaryPreview}
                                  className="max-w-full max-h-full object-contain"
                                  controls
                                  playsInline
                                  onError={(e) => {
                                    (e.target as HTMLVideoElement).style.display = 'none'
                                  }}
                                />
                              ) : (
                                <img
                                  src={primaryPreview}
                                  alt={merged.name}
                                  className="max-w-full max-h-full object-contain"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = 'none'
                                  }}
                                />
                              )}
                              {/* 视频隐藏/显示按钮 */}
                              {isVideo && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    toggleVideoHidden(merged.id)
                                  }}
                                  className="absolute top-1 right-1 bg-black/50 hover:bg-black/70 rounded-full p-1 transition-colors"
                                  title={hiddenVideoIds.has(merged.id) ? "显示视频" : "隐藏视频"}
                                >
                                  {hiddenVideoIds.has(merged.id) ? (
                                    <EyeOff className="w-3 h-3 text-white" />
                                  ) : (
                                    <Eye className="w-3 h-3 text-white" />
                                  )}
                                </button>
                              )}
                              {/* 选中标记 */}
                              {isSelected && !hiddenVideoIds.has(merged.id) && (
                                <div className="absolute top-1 right-1 bg-purple-500 text-white rounded-full p-0.5">
                                  <Eye className="w-3 h-3" />
                                </div>
                              )}
                              {/* 数量标记 */}
                              {merged.count > 1 && (
                                <div className="absolute top-1 left-1 bg-orange-500 text-white rounded-full px-1.5 py-0.5 text-xs">
                                  {merged.count}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="h-32 bg-gray-100 flex items-center justify-center">
                              <ImageIcon className="w-8 h-8 text-gray-300" />
                            </div>
                          )}

                          {/* 卡片内容 */}
                          <div className="p-2">
                            {/* 名称 */}
                            <p className="text-xs font-medium text-gray-800 truncate" title={merged.name}>
                              {merged.name}
                            </p>
                            {/* 文件名列表 - 完整显示 */}
                            {merged.loraNames.length > 0 && (
                              <div className="mt-0.5 space-y-0.5 max-h-16 overflow-y-auto scrollbar-thin">
                                {merged.loraNames.slice(0, merged.count > 1 ? 5 : 3).map((loraName, idx) => (
                                  <p key={idx} className="text-xs text-gray-500 font-mono break-all leading-tight" title={loraName}>
                                    {loraName}
                                  </p>
                                ))}
                                {merged.loraNames.length > (merged.count > 1 ? 5 : 3) && (
                                  <p className="text-xs text-purple-500">
                                    +{merged.loraNames.length - (merged.count > 1 ? 5 : 3)}个文件
                                  </p>
                                )}
                              </div>
                            )}
                            {/* 分类标签 */}
                            {merged.categories[0] && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-xs truncate w-full">
                                {merged.categories[0]}
                              </span>
                            )}
                            {/* 触发词 */}
                            {merged.triggerWords.length > 0 && (
                              <p className="mt-0.5 text-xs text-gray-400 truncate" title={merged.triggerWords.join(', ')}>
                                {merged.triggerWords.slice(0, 2).join(', ')}{merged.triggerWords.length > 2 ? '...' : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 右侧：固定详情面板 - 不随左侧滚动 */}
            <div className="w-80 bg-white rounded-xl shadow-md flex flex-col flex-shrink-0 overflow-hidden">
              {/* 固定头部 */}
              <div className="px-4 py-3 border-b flex items-center justify-between flex-shrink-0 bg-white">
                <h3 className="text-sm font-semibold text-gray-800">详情</h3>
                {selectedLoraId && (
                  <button
                    onClick={() => deleteLora(selectedLoraId)}
                    className="p-1.5 hover:bg-red-100 rounded text-red-500 transition-colors"
                    title="删除"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* 详情内容 - 可滚动 */}
              <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-200 scrollbar-track-transparent">
                {/* 空状态提示 */}
                {!selectedLoraId && (
                  <div className="flex flex-col items-center justify-center h-full text-gray-400 text-sm p-4">
                    <Eye className="w-12 h-12 mb-2 text-gray-300" />
                    <p>点击左侧卡片查看详情</p>
                  </div>
                )}
                {selectedLoraId ? (() => {
                  const lora = loraLibrary.find(l => l.id === selectedLoraId)
                  if (!lora) return (
                    <div className="flex items-center justify-center h-full text-gray-400 text-sm p-4">
                      未找到该 LoRA
                    </div>
                  )

                  const merged = mergedLoraList().find(m => m.id === selectedLoraId)
                  const isVideo = lora.preview && (
                    lora.preview.endsWith('.mp4') ||
                    lora.preview.endsWith('.webm') ||
                    lora.preview.includes('video')
                  )

                  return (
                    <div className="pb-4">
                      {/* 大预览 - 合并组显示所有预览 */}
                      {merged && merged.count > 1 ? (
                        <div className="grid grid-cols-2 gap-1 p-1">
                          {merged.previews.map((preview, idx) => (
                            preview ? (
                              <div key={idx} className="aspect-square bg-gray-900">
                                {preview.endsWith('.mp4') || preview.endsWith('.webm') || preview.includes('video') ? (
                                  <video
                                    src={preview}
                                    controls
                                    className="w-full h-full object-contain"
                                    muted
                                    playsInline
                                  />
                                ) : (
                                  <img
                                    src={preview}
                                    alt={`预览 ${idx + 1}`}
                                    className="w-full h-full object-contain"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).style.display = 'none'
                                    }}
                                  />
                                )}
                              </div>
                            ) : null
                          ))}
                          {merged.previews.length === 0 && (
                            <div className="col-span-2 aspect-video bg-gray-100 flex items-center justify-center">
                              <ImageIcon className="w-12 h-12 text-gray-300" />
                            </div>
                          )}
                        </div>
                      ) : lora.preview ? (
                        <div className="aspect-video bg-gray-900">
                          {isVideo ? (
                            <video
                              src={lora.preview}
                              controls
                              className="w-full h-full object-contain"
                              muted
                              playsInline
                            />
                          ) : (
                            <img
                              src={lora.preview}
                              alt={lora.name}
                              className="w-full h-full object-contain"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none'
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="aspect-video bg-gray-100 flex items-center justify-center">
                          <ImageIcon className="w-12 h-12 text-gray-300" />
                        </div>
                      )}

                      {/* 详情表单 */}
                      <div className="p-4 space-y-3">
                        {/* 合并数量提示 */}
                        {merged && merged.count > 1 && (
                          <div className="bg-orange-50 border border-orange-200 rounded px-3 py-2 text-xs text-orange-700">
                            此LoRA已与 {merged.count - 1} 个同名LoRA合并
                          </div>
                        )}

                        <div>
                          <label className="block text-xs text-gray-500 mb-1">名称</label>
                          <input
                            type="text"
                            value={lora.name}
                            onChange={(e) => updateLora(lora.id, 'name', e.target.value)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">
                            LoRA 文件名 {merged && merged.count > 1 && <span className="text-purple-500">({merged.loraNames.length}个)</span>}
                          </label>
                          {merged && merged.count > 1 ? (
                            <div className="space-y-1 max-h-28 overflow-y-auto border border-gray-300 rounded p-2 bg-gray-50 mb-1">
                              {merged.loraNames.map((name, idx) => (
                                name && (
                                  <div key={idx} className="text-sm font-mono text-gray-700 break-all leading-tight" title={name}>
                                    {name}
                                  </div>
                                )
                              ))}
                            </div>
                          ) : null}
                          <input
                            type="text"
                            value={lora.loraName}
                            onChange={(e) => updateLora(lora.id, 'loraName', e.target.value)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm font-mono"
                            placeholder="输入 LoRA 文件名"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">模型分类</label>
                          <input
                            type="text"
                            value={lora.category}
                            onChange={(e) => updateLora(lora.id, 'category', e.target.value)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">触发词</label>
                          <textarea
                            value={merged?.triggerWords.join(', ') || lora.triggerWords}
                            onChange={(e) => updateLora(lora.id, 'triggerWords', e.target.value)}
                            rows={3}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm font-mono resize-y"
                            placeholder="逗号分隔"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">模型介绍</label>
                          <textarea
                            value={merged?.descriptions.join('\n---\n') || lora.description}
                            onChange={(e) => updateLora(lora.id, 'description', e.target.value)}
                            rows={4}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm resize-y"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">
                            链接 {merged && merged.count > 1 && <span className="text-purple-500">({merged.links.length}个)</span>}
                          </label>
                          {merged && merged.count > 1 && merged.links.length > 0 ? (
                            <div className="space-y-1 max-h-24 overflow-y-auto border border-gray-300 rounded p-2 bg-gray-50 mb-1">
                              {merged.links.map((link, idx) => (
                                link && (
                                  <div key={idx} className="flex items-center gap-1">
                                    <span className="text-xs text-gray-400 flex-shrink-0">{idx + 1}.</span>
                                    <a
                                      href={link.replace(/=HYPERLINK\("([^"]+)".*/, '$1')}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex-1 text-xs text-blue-600 hover:text-blue-800 truncate"
                                      title={link}
                                    >
                                      {link.length > 60 ? link.substring(0, 57) + '...' : link}
                                    </a>
                                  </div>
                                )
                              ))}
                            </div>
                          ) : null}
                          <input
                            type="text"
                            value={lora.link}
                            onChange={(e) => updateLora(lora.id, 'link', e.target.value)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                            placeholder="输入链接URL"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">
                            预览链接 {merged && merged.count > 1 && <span className="text-purple-500">({merged.previews.length}个)</span>}
                          </label>
                          {merged && merged.count > 1 && merged.previews.length > 0 ? (
                            <div className="space-y-1 max-h-32 overflow-y-auto border border-gray-300 rounded p-2 bg-gray-50">
                              {merged.previews.map((preview, idx) => (
                                <div key={idx} className="flex items-center gap-1">
                                  <span className="text-xs text-gray-400 flex-shrink-0">{idx + 1}.</span>
                                  <a
                                    href={preview}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 text-xs text-blue-600 hover:text-blue-800 truncate"
                                    title={preview}
                                  >
                                    {preview.length > 60 ? preview.substring(0, 57) + '...' : preview}
                                  </a>
                                </div>
                              ))}
                            </div>
                          ) : null}
                          <input
                            type="text"
                            value={lora.preview}
                            onChange={(e) => updateLora(lora.id, 'preview', e.target.value)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm font-mono mt-1"
                            placeholder="输入预览图片或视频URL"
                          />
                        </div>

                        {/* 操作按钮 */}
                        {merged && merged.count > 1 ? (
                          merged.links.length > 0 ? (
                            <div className="space-y-1">
                              {merged.links.map((link, idx) => (
                                link && (
                                  <a
                                    key={idx}
                                    href={link.replace(/=HYPERLINK\("([^"]+)".*/, '$1')}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block w-full px-3 py-2 bg-blue-600 text-white rounded text-sm text-center hover:bg-blue-700"
                                  >
                                    查看链接 {idx + 1}
                                  </a>
                                )
                              ))}
                            </div>
                          ) : (
                            <div className="text-xs text-gray-400 text-center py-2">暂无链接</div>
                          )
                        ) : lora.link ? (
                          <a
                            href={lora.link.replace(/=HYPERLINK\("([^"]+)".*/, '$1')}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block w-full px-3 py-2 bg-blue-600 text-white rounded text-sm text-center hover:bg-blue-700"
                          >
                            查看链接
                          </a>
                        ) : null}
                      </div>
                    </div>
                  )
                })() : (
                  <div className="flex-1 flex items-center justify-center text-gray-400 p-8">
                    <div className="text-center">
                      <Database className="w-12 h-12 mx-auto mb-3 opacity-50" />
                      <p className="text-sm">选择LoRA查看详情</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'templates' && (
          <TemplateRecords currentUser={currentUser} />
        )}

        {activeTab === 'admin' && (
          <UserManagement
            currentUser={currentUser as unknown as ManagedUser}
            onLoadUsers={loadUserList}
            onUserUpdated={loadUserList}
          />
        )}
          </>
        ) : null}
      </main>

      {/* LoRA 选择弹窗 - 使用合并后的列表，与 LoRA 库保持一致 */}
      {showLoraPicker && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
            {/* 弹窗头部 */}
            <div className="px-4 py-3 border-b flex items-center justify-between flex-shrink-0 bg-purple-50">
              <h3 className="text-lg font-semibold text-purple-800 flex items-center">
                <Database className="w-5 h-5 mr-2" />
                选择 LoRA
              </h3>
              <button
                onClick={() => {
                  setShowLoraPicker(false)
                  setEditingLoraIndex(null)
                  setLoraPickerSearch('')
                }}
                className="p-1 hover:bg-purple-200 rounded transition-colors"
              >
                <X className="w-5 h-5 text-purple-600" />
              </button>
            </div>

            {/* 搜索框 */}
            <div className="px-4 py-3 border-b flex-shrink-0">
              <input
                type="text"
                value={loraPickerSearch}
                onChange={(e) => setLoraPickerSearch(e.target.value)}
                placeholder="搜索 LoRA 名称、文件名或触发词..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500"
                autoFocus
              />
            </div>

            {/* LoRA 列表 - 使用合并后的列表 */}
            <div className="flex-1 overflow-y-auto p-4">
              {mergedLoraList().length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <Database className="w-12 h-12 mx-auto mb-3 opacity-50" />
                  <p>LoRA 库为空</p>
                  <p className="text-xs mt-1">请先在 LoRA 库页面导入数据</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {mergedLoraList()
                    .filter(merged => {
                      if (!loraPickerSearch) return true
                      const search = loraPickerSearch.toLowerCase()
                      return (
                        merged.name.toLowerCase().includes(search) ||
                        merged.loraNames.some(ln => ln.toLowerCase().includes(search)) ||
                        merged.categories.some(c => c.toLowerCase().includes(search)) ||
                        merged.triggerWords.some(tw => tw.toLowerCase().includes(search))
                      )
                    })
                    .map(merged => {
                      const primaryPreview = merged.previews[0] || ''
                      const isVideo = primaryPreview && (
                        primaryPreview.endsWith('.mp4') ||
                        primaryPreview.endsWith('.webm') ||
                        primaryPreview.includes('video')
                      )
                      const isExpanded = expandedLoraId === merged.id
                      const hasMultipleNames = merged.loraNames.length > 1

                      return (
                        <div
                          key={merged.id}
                          className="bg-gray-50 rounded-lg border border-gray-200 hover:border-purple-400 transition-all overflow-hidden"
                        >
                          {/* 点击卡片区域 - 选择第一个或展开 */}
                          <div
                            onClick={() => {
                              if (hasMultipleNames) {
                                setExpandedLoraId(isExpanded ? null : merged.id)
                              } else {
                                fillLoraName(merged.loraNames[0] || '')
                              }
                            }}
                            className="cursor-pointer"
                          >
                            {/* 预览图 */}
                            {primaryPreview ? (
                              <div className="h-32 bg-gray-100 relative overflow-hidden flex items-center justify-center">
                                {isVideo ? (
                                  <video
                                    src={primaryPreview}
                                    className="max-w-full max-h-full object-contain"
                                    muted
                                    playsInline
                                    onError={(e) => {
                                      (e.target as HTMLVideoElement).style.display = 'none'
                                    }}
                                  />
                                ) : (
                                  <img
                                    src={primaryPreview}
                                    alt={merged.name}
                                    className="max-w-full max-h-full object-contain"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).style.display = 'none'
                                    }}
                                  />
                                )}
                                {/* 数量标记 */}
                                {merged.count > 1 && (
                                  <div className="absolute top-1 left-1 bg-orange-500 text-white rounded-full px-1.5 py-0.5 text-xs">
                                    {merged.count}
                                  </div>
                                )}
                                {/* 展开箭头 */}
                                {hasMultipleNames && (
                                  <div className="absolute top-1 right-1 bg-purple-500 text-white rounded-full px-1.5 py-0.5 text-xs">
                                    {isExpanded ? '▼' : '▶'}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="h-32 bg-gray-100 flex items-center justify-center relative">
                                <ImageIcon className="w-8 h-8 text-gray-300" />
                                {hasMultipleNames && (
                                  <div className="absolute top-1 right-1 bg-purple-500 text-white rounded-full px-1.5 py-0.5 text-xs">
                                    {isExpanded ? '▼' : '▶'}
                                  </div>
                                )}
                              </div>
                            )}
                            {/* 卡片内容 */}
                            <div className="p-2">
                              {/* 名称 */}
                              <p className="text-xs font-medium text-gray-800 truncate" title={merged.name}>
                                {merged.name || '未命名'}
                              </p>
                              {/* 文件名 - 完整显示第一个 */}
                              {merged.loraNames[0] && (
                                <p className="text-xs text-gray-500 font-mono break-all leading-tight mt-0.5" title={merged.loraNames[0]}>
                                  {merged.loraNames[0]}
                                </p>
                              )}
                              {/* 分类 */}
                              {merged.categories[0] && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-xs truncate w-full">
                                  {merged.categories[0]}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* 展开的文件名列表 */}
                          {isExpanded && hasMultipleNames && (
                            <div className="border-t border-gray-200 bg-white">
                              {merged.loraNames.map((loraName, idx) => (
                                <div
                                  key={idx}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    fillLoraName(loraName)
                                    setExpandedLoraId(null)
                                  }}
                                  className="px-3 py-2 hover:bg-purple-50 cursor-pointer border-b border-gray-100 last:border-b-0"
                                >
                                  <div className="text-xs text-gray-700 font-mono truncate" title={loraName}>
                                    {idx + 1}. {loraName}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                </div>
              )}
            </div>

            {/* 提示 */}
            <div className="px-4 py-2 border-t bg-gray-50 text-xs text-gray-500 flex-shrink-0">
              点击 LoRA 卡片将自动填入字段值
            </div>
          </div>
        </div>
      )}

      {/* 模板编辑器弹窗 */}
      {showTemplateEditor && editingTemplate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b bg-gradient-to-r from-purple-600 to-pink-600">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-white flex items-center">
                  <FileCode className="w-5 h-5 mr-2" />
                  编辑模板: {editingTemplate.name}
                </h3>
                <button
                  onClick={() => setShowTemplateEditor(false)}
                  className="p-1 hover:bg-white/20 rounded transition-colors"
                >
                  <X className="w-5 h-5 text-white" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-hidden p-4">
              <textarea
                value={editingTemplate.content}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, content: e.target.value })}
                className="w-full h-full px-4 py-3 border border-gray-300 rounded-lg font-mono text-sm resize-none focus:ring-2 focus:ring-purple-500 focus:border-purple-500 bg-gray-900 text-green-400"
                spellCheck={false}
              />
            </div>
            <div className="px-6 py-4 border-t bg-gray-50 flex justify-between items-center">
              <p className="text-xs text-gray-500">
                修改后将下载文件，请保存到 <code className="bg-gray-200 px-1 rounded">public/defaults/</code> 目录
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowTemplateEditor(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
                >
                  取消
                </button>
                <button
                  onClick={saveTemplate}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors text-sm flex items-center"
                >
                  <Download className="w-4 h-4 mr-1" />
                  下载保存
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 模板排序编辑器弹窗 */}
      {showTemplateOrderEditor && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-600 to-purple-600">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-white flex items-center">
                  <Settings className="w-5 h-5 mr-2" />
                  模板排序设置
                </h3>
                <button
                  onClick={() => setShowTemplateOrderEditor(false)}
                  className="p-1 hover:bg-white/20 rounded transition-colors"
                >
                  <X className="w-5 h-5 text-white" />
                </button>
              </div>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto">
              <p className="text-sm text-gray-600 mb-4">
                点击上下箭头调整顺序，勾选控制显示/隐藏
              </p>
              <div className="space-y-2">
                {templateList.map((template, index) => (
                  <div key={template.path} className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg">
                    <input
                      type="checkbox"
                      checked={template.enabled}
                      onChange={() => toggleTemplateEnabled(template.path)}
                      className="w-4 h-4 text-blue-600 rounded"
                    />
                    <span className="flex-1 text-sm truncate">{template.name}</span>
                    <div className="flex gap-1">
                      <button
                        onClick={() => moveTemplate(index, 'up')}
                        disabled={index === 0}
                        className="p-1 hover:bg-gray-200 rounded disabled:opacity-30 disabled:cursor-not-allowed"
                        title="上移"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                        </svg>
                      </button>
                      <button
                        onClick={() => moveTemplate(index, 'down')}
                        disabled={index === templateList.length - 1}
                        className="p-1 hover:bg-gray-200 rounded disabled:opacity-30 disabled:cursor-not-allowed"
                        title="下移"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-6 py-4 border-t bg-gray-50 flex justify-between items-center">
              <div className="flex gap-2">
                <button
                  onClick={resetTemplateOrder}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
                >
                  重置默认
                </button>
                 <button
                   onClick={scanTemplates}
                   className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors text-sm flex items-center"
                   title="扫描并更新模板配置。如果Python后端运行，会自动保存到文件；否则会下载更新后的配置文件。"
                 >
                  <RefreshCw className="w-4 h-4 mr-1" />
                  扫描并更新
                </button>
                <button
                  onClick={exportTemplateConfig}
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg transition-colors text-sm flex items-center"
                >
                  <Download className="w-4 h-4 mr-1" />
                  导出配置
                </button>
              </div>
              <button
                onClick={() => setShowTemplateOrderEditor(false)}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 保存工作流弹窗 */}
      {showSaveWorkflowModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-600 to-indigo-600">
              <h3 className="text-lg font-semibold text-white flex items-center">
                <FileJson className="w-5 h-5 mr-2" />
                保存工作流配置
              </h3>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  工作流名称
                </label>
                <input
                  type="text"
                  value={workflowName}
                  onChange={(e) => setWorkflowName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="请输入工作流名称"
                  autoFocus
                />
              </div>
              <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-600">
                <p className="font-medium mb-1">将保存以下配置:</p>
                <ul className="space-y-0.5">
                  <li>• API Key: {editedApiKey || '(未设置)'}</li>
                  <li>• Workflow ID: {editedWorkflowId || '(未设置)'}</li>
                  <li>• 节点数量: {editedNodeList.length} 个</li>
                </ul>
              </div>
            </div>
            <div className="px-6 py-4 bg-gray-50 border-t flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowSaveWorkflowModal(false)
                  setWorkflowName('')
                }}
                className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
              >
                取消
              </button>
              <button
                onClick={saveCurrentWorkflow}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm flex items-center"
              >
                <Save className="w-4 h-4 mr-1" />
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 模板编辑器弹窗 */}
      {showTemplateEditor && editingTemplate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b bg-gradient-to-r from-purple-600 to-pink-600">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-white flex items-center">
                  <FileCode className="w-5 h-5 mr-2" />
                  编辑模板: {editingTemplate.name}
                </h3>
                <button
                  onClick={() => setShowTemplateEditor(false)}
                  className="p-1 hover:bg-white/20 rounded transition-colors"
                >
                  <X className="w-5 h-5 text-white" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-hidden p-4">
              <textarea
                value={editingTemplate.content}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, content: e.target.value })}
                className="w-full h-full px-4 py-3 border border-gray-300 rounded-lg font-mono text-sm resize-none focus:ring-2 focus:ring-purple-500 focus:border-purple-500 bg-gray-900 text-green-400"
                spellCheck={false}
              />
            </div>
            <div className="px-6 py-4 border-t bg-gray-50 flex justify-between items-center">
              <p className="text-xs text-gray-500">
                修改后将下载文件，请保存到 <code className="bg-gray-200 px-1 rounded">public/defaults/</code> 目录
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowTemplateEditor(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
                >
                  取消
                </button>
                <button
                  onClick={saveTemplate}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors text-sm flex items-center"
                >
                  <Download className="w-4 h-4 mr-1" />
                  下载保存
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 添加 LoRA 弹窗 */}
      {showAddLoraModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
            {/* 弹窗头部 */}
            <div className="px-6 py-4 border-b flex items-center justify-between bg-gradient-to-r from-purple-600 to-pink-600">
              <h3 className="text-lg font-semibold text-white flex items-center">
                <Plus className="w-5 h-5 mr-2" />
                添加 LoRA
              </h3>
              <button
                onClick={() => setShowAddLoraModal(false)}
                className="p-1 hover:bg-white/20 rounded transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

            {/* 表单内容 */}
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {/* 名称 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  LoRA 名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={addLoraForm.name}
                  onChange={(e) => setAddLoraForm({ ...addLoraForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                  placeholder="例如: 写实风格增强"
                />
              </div>

              {/* LoRA 文件名 - 支持多行 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  LoRA 文件名 <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={addLoraForm.loraName}
                  onChange={(e) => setAddLoraForm({ ...addLoraForm, loraName: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 font-mono resize-none"
                  rows={3}
                  placeholder="支持多个文件名，用逗号、换行或分号分隔&#10;例如:&#10;lora1.safetensors&#10;lora2.safetensors&#10;lora3.safetensors"
                />
                <p className="mt-1 text-xs text-gray-500">
                  支持多个文件名，用逗号、换行或分号分隔，将为每个文件名创建一条记录
                </p>
              </div>

              {/* 分类 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  分类
                </label>
                <input
                  type="text"
                  value={addLoraForm.category}
                  onChange={(e) => setAddLoraForm({ ...addLoraForm, category: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                  placeholder="例如: 风格, 人物, 服装"
                />
              </div>

              {/* 描述 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  描述
                </label>
                <textarea
                  value={addLoraForm.description}
                  onChange={(e) => setAddLoraForm({ ...addLoraForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 resize-none"
                  rows={2}
                  placeholder="描述这个 LoRA 的用途和特点"
                />
              </div>

              {/* 链接 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  链接
                </label>
                <input
                  type="text"
                  value={addLoraForm.link}
                  onChange={(e) => setAddLoraForm({ ...addLoraForm, link: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                  placeholder="https://..."
                />
              </div>

              {/* 预览图/视频 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  预览图/视频 URL
                </label>
                <input
                  type="text"
                  value={addLoraForm.preview}
                  onChange={(e) => setAddLoraForm({ ...addLoraForm, preview: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                  placeholder="支持图片或视频 URL"
                />
              </div>

              {/* 触发词 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  触发词
                </label>
                <input
                  type="text"
                  value={addLoraForm.triggerWords}
                  onChange={(e) => setAddLoraForm({ ...addLoraForm, triggerWords: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                  placeholder="用逗号分隔多个触发词"
                />
              </div>
            </div>

            {/* 底部按钮 */}
            <div className="px-6 py-4 bg-gray-50 border-t flex justify-end gap-3">
              <button
                onClick={() => setShowAddLoraModal(false)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm"
              >
                取消
              </button>
              <button
                onClick={submitAddLora}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors text-sm flex items-center"
              >
                <Plus className="w-4 h-4 mr-1" />
                添加
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 登录/注册弹窗 */}
      {showAuthModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            {/* 弹窗头部 */}
            <div className="px-6 py-4 border-b flex items-center justify-between bg-gradient-to-r from-blue-600 to-indigo-600">
              <h3 className="text-lg font-semibold text-white flex items-center">
                {authMode === 'login' ? (
                  <>
                    <LogIn className="w-5 h-5 mr-2" />
                    登录账号
                  </>
                ) : (
                  <>
                    <UserPlus className="w-5 h-5 mr-2" />
                    注册账号
                  </>
                )}
              </h3>
              <button
                onClick={() => {
                  setShowAuthModal(false)
                  setAuthEmail('')
                  setAuthPassword('')
                  setAuthError(null)
                  setAuthSuccess(null)
                }}
                className="p-1 hover:bg-white/20 rounded transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

            {/* 登录/注册表单 */}
            <form onSubmit={authMode === 'login' ? handleLogin : handleRegister} className="p-6 space-y-4">
              {/* 错误提示 */}
              {authError && (
                <div className="flex items-center p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  <AlertCircle className="w-5 h-5 mr-2 flex-shrink-0" />
                  {authError}
                </div>
              )}

              {/* 成功提示 */}
              {authSuccess && (
                <div className="flex items-center p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">
                  <Eye className="w-5 h-5 mr-2 flex-shrink-0" />
                  {authSuccess}
                </div>
              )}

              {/* 邮箱输入 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  <Mail className="w-4 h-4 inline mr-1" />
                  邮箱地址
                </label>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="your@email.com"
                  required
                />
              </div>

              {/* 密码输入 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  <Lock className="w-4 h-4 inline mr-1" />
                  密码
                </label>
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="••••••••"
                  required
                  minLength={6}
                />
                {authMode === 'register' && (
                  <p className="mt-1 text-xs text-gray-500">密码至少需要6个字符</p>
                )}
              </div>

              {/* 提交按钮 */}
              <button
                type="submit"
                className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg font-medium hover:from-blue-700 hover:to-indigo-700 transition-all shadow-md"
              >
                {authMode === 'login' ? '登录' : '注册'}
              </button>

              {/* 切换登录/注册 */}
              <div className="text-center pt-2 border-t">
                {authMode === 'login' ? (
                  <p className="text-sm text-gray-600">
                    还没有账号？{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register')
                        setAuthError(null)
                        setAuthSuccess(null)
                      }}
                      className="text-blue-600 hover:text-blue-700 font-medium"
                    >
                      立即注册
                    </button>
                  </p>
                ) : (
                  <p className="text-sm text-gray-600">
                    已有账号？{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login')
                        setAuthError(null)
                        setAuthSuccess(null)
                      }}
                      className="text-blue-600 hover:text-blue-700 font-medium"
                    >
                      立即登录
                    </button>
                  </p>
                )}
              </div>
            </form>

            {/* 提示信息 */}
            <div className="px-6 py-3 bg-gray-50 border-t text-xs text-gray-500">
              注册后请查收验证邮件完成账号激活
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
