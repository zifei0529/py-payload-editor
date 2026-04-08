import { useState, useEffect, useCallback } from 'react'
import { FileCode, Calendar, Edit2, Trash2, Save, X, Plus, Search, Copy, Download, Play, User } from 'lucide-react'
import { User as AuthUser } from '@supabase/supabase-js'

// 节点信息接口（与App.tsx保持一致）
interface NodeInfo {
  nodeId: string
  fieldName: string
  fieldValue: string
}
// 模板记录接口
interface TemplateRecord {
  id: string
  serialNumber: number  // 编号
  createdAt: string     // 创建时间
  updatedAt: string     // 更新时间
  name: string         // 模板名称
  createdBy?: string    // 创建者邮箱
  createdByNickname?: string  // 创建者昵称
  config: {
    apiKey: string
    workflowId: string
    hasWorkflowIdVariable: boolean
    nodeList: NodeInfo[]
    rawPayload?: string
    directories: {
      inputDir1: string
      inputDir2: string
      outputDir: string
    }
  }
}

// Props接口
interface TemplateRecordsProps {
  currentUser: AuthUser | null
}



export default function TemplateRecords({ currentUser }: TemplateRecordsProps) {
  console.log('🏗️ [TemplateRecords] 组件渲染')
  console.log('👤 当前用户:', currentUser?.email || '未登录')
  
  // 模板记录列表状态
  const [records, setRecords] = useState<TemplateRecord[]>([])
  const [loading, setLoading] = useState(true)
  
  // 搜索和筛选状态
  const [searchTerm, setSearchTerm] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<TemplateRecord | null>(null)
  
  // 新记录表单状态
  const [showNewForm, setShowNewForm] = useState(false)
  const [newRecord, setNewRecord] = useState<Omit<TemplateRecord, 'id' | 'createdAt' | 'updatedAt' | 'serialNumber'>>({
    name: '',
    config: {
      apiKey: '',
      workflowId: '',
      hasWorkflowIdVariable: false,
      nodeList: [],
      rawPayload: '',
      directories: {
        inputDir1: '',
        inputDir2: '',
        outputDir: ''
      }
    }
  })

  // 从localStorage加载模板记录
  const loadRecords = useCallback(() => {
    try {
      const saved = localStorage.getItem('templateRecords')
      let currentRecords: TemplateRecord[] = []
      if (saved) {
        const parsed = JSON.parse(saved)
        currentRecords = Array.isArray(parsed) ? parsed : []
        setRecords(currentRecords)
      } else {
        setRecords([])
      }
      
      // 检查是否有待处理的模板同步
      const pendingTemplate = localStorage.getItem('pendingTemplateSync')
      if (pendingTemplate) {
        console.log('📥 [loadRecords] 发现待处理的模板同步:', pendingTemplate)
        try {
          const pending = JSON.parse(pendingTemplate)
          
          // 直接处理待处理模板（不依赖createRecordFromConfig）
          const now = new Date().toISOString()
          const name = pending.filename ? `配置来自 ${pending.filename}` : `上传配置 ${new Date().toLocaleString('zh-CN')}`
          
          // 检查是否已存在相同配置的记录
          const isDuplicate = currentRecords.some(record => 
            record.config.apiKey === pending.apiKey &&
            record.config.workflowId === pending.workflowId &&
            record.config.hasWorkflowIdVariable === (pending.hasWorkflowIdVariable || false) &&
            JSON.stringify(record.config.nodeList) === JSON.stringify(pending.nodeList) &&
            (record.config.rawPayload || '') === (pending.rawPayload || '') &&
            JSON.stringify(record.config.directories) === JSON.stringify(pending.directories || { inputDir1: '', inputDir2: '', outputDir: '' })
          )
          
          if (!isDuplicate) {
            // 生成下一个编号
            const getNextSerialNumber = () => {
              if (currentRecords.length === 0) return 1
              const maxSerial = Math.max(...currentRecords.map(r => r.serialNumber))
              return maxSerial + 1
            }
            
            const newTemplate: TemplateRecord = {
              id: `template-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              serialNumber: getNextSerialNumber(),
              createdAt: now,
              updatedAt: now,
              name,
              config: {
                apiKey: pending.apiKey,
                workflowId: pending.workflowId,
                hasWorkflowIdVariable: pending.hasWorkflowIdVariable || false,
                nodeList: pending.nodeList,
                rawPayload: pending.rawPayload || '',
                directories: pending.directories || {
                  inputDir1: '',
                  inputDir2: '',
                  outputDir: ''
                }
              }
            }
            
            const updated = [...currentRecords, newTemplate]
            localStorage.setItem('templateRecords', JSON.stringify(updated))
            setRecords(updated)
            console.log('✅ 待处理模板已创建并保存:', newTemplate)
          } else {
            console.log('⏭️ 跳过重复的待处理模板')
          }
          
          // 清理待处理记录
          localStorage.removeItem('pendingTemplateSync')
          console.log('✅ 待处理模板已处理并清理')
        } catch (error) {
          console.error('处理待处理模板失败:', error)
          localStorage.removeItem('pendingTemplateSync')
        }
      }
    } catch (error) {
      console.error('加载模板记录失败:', error)
      setRecords([])
    } finally {
      setLoading(false)
    }
  }, [])

  // 保存记录到localStorage
  const saveRecords = useCallback((updatedRecords: TemplateRecord[]) => {
    localStorage.setItem('templateRecords', JSON.stringify(updatedRecords))
    setRecords(updatedRecords)
  }, [])

  // 生成下一个编号
  const getNextSerialNumber = useCallback(() => {
    if (records.length === 0) return 1
    const maxSerial = Math.max(...records.map(r => r.serialNumber))
    return maxSerial + 1
  }, [records])

  // 从配置自动创建记录
  const createRecordFromConfig = useCallback((config: { apiKey: string, workflowId: string, hasWorkflowIdVariable?: boolean, nodeList: NodeInfo[], rawPayload?: string, directories?: { inputDir1: string, inputDir2: string, outputDir: string }, filename?: string }) => {
    console.log('📝 [createRecordFromConfig] 开始创建模板记录:', config)
    console.log('📁 文件名:', config.filename)
    console.log('🔑 API Key:', config.apiKey || '(空)')
    console.log('🆔 Workflow ID:', config.workflowId || '(空)')
    console.log('⚙️ 使用WORKFLOW_ID变量:', config.hasWorkflowIdVariable || false)
    console.log('📊 节点数量:', config.nodeList.length)
    console.log('📝 rawPayload长度:', config.rawPayload?.length || 0)
    console.log('📁 目录配置:', config.directories || '(空)')
    
    const now = new Date().toISOString()
    const name = config.filename ? `配置来自 ${config.filename}` : `上传配置 ${new Date().toLocaleString('zh-CN')}`
    
    console.log('🏷️ 生成模板名称:', name)
    
    // 检查是否已存在相同配置的记录
    const isDuplicate = records.some(record => 
      record.config.apiKey === config.apiKey &&
      record.config.workflowId === config.workflowId &&
      record.config.hasWorkflowIdVariable === (config.hasWorkflowIdVariable || false) &&
      JSON.stringify(record.config.nodeList) === JSON.stringify(config.nodeList) &&
      (record.config.rawPayload || '') === (config.rawPayload || '') &&
      JSON.stringify(record.config.directories) === JSON.stringify(config.directories || { inputDir1: '', inputDir2: '', outputDir: '' })
    )
    
    console.log('🔍 重复检查结果:', isDuplicate ? '发现重复记录' : '无重复')
    
    if (isDuplicate) {
      console.log('⏭️ 跳过重复记录创建')
      alert('已存在相同配置的模板记录，跳过创建')
      return
    }
    
    // 获取当前用户的昵称
    const userMeta = currentUser?.user_metadata || {}
    const userNickname = userMeta.nickname || userMeta.full_name || ''
    const userEmail = currentUser?.email || ''
    const emailPrefix = userEmail.split('@')[0] || ''
    
    console.log('👤 用户信息:', { userNickname, userEmail, emailPrefix, currentUser })
    
    const newTemplate: TemplateRecord = {
      id: `template-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      serialNumber: getNextSerialNumber(),
      createdAt: now,
      updatedAt: now,
      name,
      createdBy: userEmail || undefined,
      createdByNickname: userNickname || emailPrefix || undefined,
      config: {
        apiKey: config.apiKey,
        workflowId: config.workflowId,
        hasWorkflowIdVariable: config.hasWorkflowIdVariable || false,
        nodeList: config.nodeList,
        rawPayload: config.rawPayload || '',
        directories: config.directories || {
          inputDir1: '',
          inputDir2: '',
          outputDir: ''
        }
      }
    }

    console.log('📋 新模板记录:', newTemplate)
    
    const updated = [...records, newTemplate]
    saveRecords(updated)
    console.log('💾 记录已保存到localStorage')
    alert(`已自动创建模板记录: ${name}`)
  }, [records, saveRecords, getNextSerialNumber, currentUser])

  // 应用模板到主页
  const applyTemplate = useCallback((record: TemplateRecord) => {
    const event = new CustomEvent('template-apply', { detail: record.config });
    window.dispatchEvent(event);
    alert(`已应用模板: ${record.name}`);
  }, [])

  // 初始化加载
  useEffect(() => {
    loadRecords()
  }, [loadRecords])

  // 监听模板同步事件
  useEffect(() => {
    const handleTemplateSync = (event: CustomEvent) => {
      console.log('🎯 [TemplateRecords] 收到template-sync事件:', event.detail)
      console.log('📥 事件详情:', JSON.stringify(event.detail, null, 2))
      createRecordFromConfig(event.detail)
    }
    console.log('👂 [TemplateRecords] 注册template-sync事件监听器')
    window.addEventListener('template-sync', handleTemplateSync as EventListener)
    return () => {
      console.log('🗑️ [TemplateRecords] 清理template-sync事件监听器')
      window.removeEventListener('template-sync', handleTemplateSync as EventListener)
    }
  }, [createRecordFromConfig])

  // 创建新记录
  const createRecord = useCallback(() => {
    if (!newRecord.name.trim()) {
      alert('请输入模板名称')
      return
    }

    const now = new Date().toISOString()
    // 获取当前用户的昵称
    const userNickname = currentUser?.user_metadata?.nickname || 
                         currentUser?.user_metadata?.full_name ||
                         currentUser?.email?.split('@')[0] || ''

    const newTemplate: TemplateRecord = {
      id: `template-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      serialNumber: getNextSerialNumber(),
      createdAt: now,
      updatedAt: now,
      createdBy: currentUser?.email || undefined,
      createdByNickname: userNickname || undefined,
      ...newRecord
    }

    const updated = [...records, newTemplate]
    saveRecords(updated)
    
    // 重置表单
    setNewRecord({
      name: '',
      config: {
        apiKey: '',
        workflowId: '',
        hasWorkflowIdVariable: false,
        nodeList: [],
        directories: {
          inputDir1: '',
          inputDir2: '',
          outputDir: ''
        }
      }
    })
    setShowNewForm(false)
    
    alert('模板记录已创建')
  }, [newRecord, records, saveRecords, getNextSerialNumber, currentUser])

  // 开始编辑记录
  const startEdit = useCallback((record: TemplateRecord) => {
    setEditingId(record.id)
    setEditForm({ ...record })
  }, [])

  // 保存编辑
  const saveEdit = useCallback(() => {
    if (!editForm) return

    const updated = records.map(record =>
      record.id === editForm.id
        ? { ...editForm, updatedAt: new Date().toISOString() }
        : record
    )
    
    saveRecords(updated)
    setEditingId(null)
    setEditForm(null)
    
    alert('模板记录已更新')
  }, [editForm, records, saveRecords])

  // 取消编辑
  const cancelEdit = useCallback(() => {
    setEditingId(null)
    setEditForm(null)
  }, [])

  // 删除记录
  const deleteRecord = useCallback((id: string) => {
    if (!confirm('确定要删除此模板记录吗？')) return
    
    const updated = records.filter(record => record.id !== id)
    saveRecords(updated)
    
    alert('模板记录已删除')
  }, [records, saveRecords])

  // 复制记录
  const duplicateRecord = useCallback((record: TemplateRecord) => {
    const now = new Date().toISOString()
    const duplicate: TemplateRecord = {
      ...record,
      id: `template-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      serialNumber: getNextSerialNumber(),
      name: `${record.name} (副本)`,
      createdAt: now,
      updatedAt: now
    }

    const updated = [...records, duplicate]
    saveRecords(updated)
    
    alert('模板记录已复制')
  }, [records, saveRecords, getNextSerialNumber])

  // 导出记录为JSON
  const exportRecord = useCallback((record: TemplateRecord) => {
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `template-${record.serialNumber}-${record.name}.json`
    a.click()
    URL.revokeObjectURL(url)
  }, [])

  // 导入记录
  const importRecord = useCallback(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return

      const reader = new FileReader()
      reader.onload = (e) => {
        try {
          const content = e.target?.result as string
          const imported = JSON.parse(content) as TemplateRecord
          
          // 验证数据格式
          if (!imported.name || !imported.config) {
            alert('导入的文件格式不正确')
            return
          }

          const now = new Date().toISOString()
          const newRecord: TemplateRecord = {
            ...imported,
            id: `template-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            serialNumber: getNextSerialNumber(),
            createdAt: imported.createdAt || now,
            updatedAt: now
          }

          const updated = [...records, newRecord]
          saveRecords(updated)
          
          alert('模板记录已导入')
        } catch (error) {
          console.error('导入失败:', error)
          alert('导入失败，请检查文件格式')
        }
      }
      reader.readAsText(file)
    }
    input.click()
  }, [records, saveRecords, getNextSerialNumber])

  // 筛选记录
  const filteredRecords = records.filter(record => {
    if (!searchTerm) return true
    const term = searchTerm.toLowerCase()
    return (
      record.name.toLowerCase().includes(term) ||
      record.config.apiKey.toLowerCase().includes(term) ||
      record.config.workflowId.toLowerCase().includes(term) ||
      record.serialNumber.toString().includes(term)
    )
  })

  // 格式化时间
  const formatTime = (timeString: string) => {
    return new Date(timeString).toLocaleString('zh-CN')
  }

  // 格式化短时间
  const formatShortTime = (timeString: string) => {
    return new Date(timeString).toLocaleDateString('zh-CN')
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-2"></div>
          <p className="text-sm text-gray-500">加载中...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-white rounded-xl shadow-md overflow-hidden">
      {/* 头部 */}
      <div className="px-6 py-4 border-b flex items-center justify-between bg-gradient-to-r from-purple-600 to-pink-600">
        <h2 className="text-lg font-semibold text-white flex items-center">
          <FileCode className="w-5 h-5 mr-2" />
          模板记录管理
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              // 批量更新所有记录的创建者信息
              if (!currentUser) {
                alert('请先登录')
                return
              }
              const userMeta = currentUser.user_metadata || {}
              const nickname = userMeta.nickname || userMeta.full_name || ''
              const email = currentUser.email || ''
              
              const updated = records.map(record => ({
                ...record,
                createdBy: record.createdBy || email,
                createdByNickname: record.createdByNickname || nickname || email.split('@')[0]
              }))
              
              saveRecords(updated)
              alert(`已更新 ${updated.length} 条记录的创建者信息`)
            }}
            className="flex items-center px-3 py-1.5 bg-yellow-500 hover:bg-yellow-600 text-white rounded-lg transition-colors text-sm"
            title="为所有记录添加当前用户作为创建者"
          >
            <User className="w-4 h-4 mr-1" />
            更新记录者
          </button>
          <button
            onClick={importRecord}
            className="flex items-center px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg transition-colors text-sm"
          >
            <Download className="w-4 h-4 mr-1" />
            导入
          </button>
          <button
            onClick={() => setShowNewForm(true)}
            className="flex items-center px-3 py-1.5 bg-white text-purple-600 hover:bg-gray-100 rounded-lg transition-colors text-sm font-medium"
          >
            <Plus className="w-4 h-4 mr-1" />
            新建记录
          </button>
        </div>
      </div>

      {/* 搜索框 */}
      <div className="px-6 py-4 border-b bg-gray-50">
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索模板名称、API Key、Workflow ID或编号..."
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />
          </div>
          <div className="text-sm text-gray-500">
            共 {records.length} 条记录，筛选出 {filteredRecords.length} 条
          </div>
        </div>
      </div>

      {/* 新建记录表单 */}
      {showNewForm && (
        <div className="px-6 py-4 border-b bg-blue-50">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-blue-800">新建模板记录</h3>
            <button
              onClick={() => setShowNewForm(false)}
              className="p-1 hover:bg-blue-200 rounded transition-colors"
            >
              <X className="w-4 h-4 text-blue-600" />
            </button>
          </div>
           <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <label className="block text-xs text-gray-600 mb-1">模板名称 *</label>
                <input
                  type="text"
                  value={newRecord.name}
                  onChange={(e) => setNewRecord(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-blue-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                  placeholder="请输入模板名称"
                />
              </div>
              <div className="ml-3">
                <button
                  type="button"
                  onClick={() => {
                    // 尝试从App.tsx的localStorage获取当前配置
                    try {
                      // 尝试从可能的localStorage键获取配置
                      const uploadedFiles = localStorage.getItem('uploadedFiles')
                      const editedNodeList = localStorage.getItem('editedNodeList')
                      const editedApiKey = localStorage.getItem('editedApiKey')
                      const editedWorkflowId = localStorage.getItem('editedWorkflowId')
                      
                      const importedConfig = {
                        apiKey: '',
                        workflowId: '',
                        nodeList: [] as NodeInfo[]
                      }
                      
                      if (editedApiKey) {
                        importedConfig.apiKey = JSON.parse(editedApiKey)
                      }
                      if (editedWorkflowId) {
                        importedConfig.workflowId = JSON.parse(editedWorkflowId)
                      }
                      if (editedNodeList) {
                        importedConfig.nodeList = JSON.parse(editedNodeList)
                      }
                      
                      // 如果没有直接找到，尝试从uploadedFiles中解析
                      if (uploadedFiles && importedConfig.nodeList.length === 0) {
                        const files = JSON.parse(uploadedFiles)
                        if (files.length > 0 && files[0].payload) {
                          importedConfig.apiKey = files[0].payload.apiKey || importedConfig.apiKey
                          importedConfig.workflowId = files[0].payload.workflowId || importedConfig.workflowId
                          importedConfig.nodeList = files[0].payload.nodeInfoList || importedConfig.nodeList
                        }
                      }
                      
                      if (importedConfig.nodeList.length > 0 || importedConfig.apiKey || importedConfig.workflowId) {
                        setNewRecord(prev => ({
                          ...prev,
                          config: {
                            ...prev.config,
                            apiKey: importedConfig.apiKey,
                            workflowId: importedConfig.workflowId,
                            nodeList: importedConfig.nodeList
                          }
                        }))
                        alert(`已导入配置:\nAPI Key: ${importedConfig.apiKey || '无'}\nWorkflow ID: ${importedConfig.workflowId || '无'}\n节点: ${importedConfig.nodeList.length}个`)
                      } else {
                        alert('未找到可导入的配置，请确保已在首页编辑过配置')
                      }
                    } catch (error) {
                      console.error('导入配置失败:', error)
                      alert('导入配置失败，请手动输入')
                    }
                  }}
                  className="mt-6 px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded text-sm transition-colors"
                >
                  从首页配置导入
                </button>
              </div>
            </div>
            
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-gray-600 mb-1">Workflow ID</label>
                <input
                  type="text"
                  value={newRecord.config.workflowId}
                  onChange={(e) => setNewRecord(prev => ({
                    ...prev,
                    config: { ...prev.config, workflowId: e.target.value }
                  }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded text-sm font-mono"
                  placeholder="Workflow ID"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">API Key</label>
                <input
                  type="text"
                  value={newRecord.config.apiKey}
                  onChange={(e) => setNewRecord(prev => ({
                    ...prev,
                    config: { ...prev.config, apiKey: e.target.value }
                  }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded text-sm font-mono"
                  placeholder="API Key"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">模板配置</label>
                <div className="px-3 py-2 bg-gray-100 rounded text-sm">
                  {newRecord.config.nodeList.length} 个节点
                  {newRecord.config.nodeList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const configStr = JSON.stringify(newRecord.config.nodeList, null, 2)
                        alert(`节点配置预览:\n\n${configStr}`)
                      }}
                      className="ml-2 text-xs text-blue-600 hover:text-blue-800"
                    >
                      预览
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const jsonStr = prompt('请输入JSON格式的节点配置:', JSON.stringify(newRecord.config.nodeList, null, 2))
                        if (jsonStr) {
                          const parsed = JSON.parse(jsonStr)
                          if (Array.isArray(parsed)) {
                            setNewRecord(prev => ({
                              ...prev,
                              config: { ...prev.config, nodeList: parsed }
                            }))
                            alert('配置已更新')
                          } else {
                            alert('请输入有效的节点配置数组')
                          }
                        }
                      } catch (e) {
                        alert('JSON格式错误: ' + e)
                      }
                    }}
                    className="ml-2 text-xs text-green-600 hover:text-green-800"
                  >
                    编辑JSON
                  </button>
                </div>
              </div>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={createRecord}
                disabled={!newRecord.name.trim()}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                创建记录
              </button>
              <button
                onClick={() => setShowNewForm(false)}
                className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded text-sm transition-colors"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 记录列表 */}
      <div className="flex-1 overflow-y-auto">
        {filteredRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <FileCode className="w-16 h-16 mb-4 opacity-50" />
            <p className="mb-2">暂无模板记录</p>
            <p className="text-sm">点击右上角"新建记录"按钮开始添加</p>
          </div>
        ) : (
          <div className="overflow-auto">
            {/* 表头 */}
            <table className="w-full min-w-[800px]">
              <thead className="bg-gray-50 border-b-2 border-gray-200 sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-12">序号</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">名称</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-36">Workflow ID</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-36">API Key</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-20">节点数</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-24">记录者</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-24">时间</th>
                  <th className="px-3 py-2 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider w-28">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
            {filteredRecords.map(record => (
              <tr key={record.id} className="hover:bg-gray-50 transition-colors">
                {editingId === record.id && editForm ? (
                   // 编辑模式
                  <div className="space-y-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded text-xs font-medium">
                          编号: {record.serialNumber}
                        </span>
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(e) => setEditForm(prev => prev ? { ...prev, name: e.target.value } : null)}
                          className="px-3 py-1 border border-purple-300 rounded text-sm font-medium focus:ring-2 focus:ring-purple-500"
                          placeholder="模板名称"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={saveEdit}
                          className="flex items-center px-3 py-1 bg-green-500 hover:bg-green-600 text-white rounded text-sm transition-colors"
                        >
                          <Save className="w-3 h-3 mr-1" />
                          保存
                        </button>
                        <button
                          onClick={cancelEdit}
                          className="flex items-center px-3 py-1 bg-gray-500 hover:bg-gray-600 text-white rounded text-sm transition-colors"
                        >
                          <X className="w-3 h-3 mr-1" />
                          取消
                        </button>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-gray-600 mb-1">Workflow ID</label>
                        <input
                          type="text"
                          value={editForm.config.workflowId}
                          onChange={(e) => setEditForm(prev => prev ? {
                            ...prev,
                            config: { ...prev.config, workflowId: e.target.value }
                          } : null)}
                          className="w-full px-3 py-2 border border-gray-300 rounded text-sm font-mono"
                          placeholder="Workflow ID"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-600 mb-1">API Key</label>
                        <input
                          type="text"
                          value={editForm.config.apiKey}
                          onChange={(e) => setEditForm(prev => prev ? {
                            ...prev,
                            config: { ...prev.config, apiKey: e.target.value }
                          } : null)}
                          className="w-full px-3 py-2 border border-gray-300 rounded text-sm font-mono"
                          placeholder="API Key"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-600 mb-1">节点配置数量</label>
                        <div className="px-3 py-2 bg-gray-100 rounded text-sm">
                          {editForm.config.nodeList.length} 个节点
                          {editForm.config.nodeList.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const configStr = JSON.stringify(editForm.config.nodeList, null, 2)
                                alert(`当前节点配置:\n\n${configStr}`)
                              }}
                              className="ml-2 text-xs text-blue-600 hover:text-blue-800"
                            >
                              查看详情
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    
                    {/* 模板配置JSON编辑 */}
                    <div>
                      <label className="block text-xs text-gray-600 mb-1 flex items-center justify-between">
                        <span>模板配置 (JSON格式)</span>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              const jsonStr = prompt('请输入JSON格式的节点配置:', JSON.stringify(editForm.config.nodeList, null, 2))
                              if (jsonStr) {
                                const parsed = JSON.parse(jsonStr)
                                if (Array.isArray(parsed)) {
                                  setEditForm(prev => prev ? {
                                    ...prev,
                                    config: { ...prev.config, nodeList: parsed }
                                  } : null)
                                  alert('配置已更新')
                                } else {
                                  alert('请输入有效的节点配置数组')
                                }
                              }
                            } catch (e) {
                              alert('JSON格式错误: ' + e)
                            }
                          }}
                          className="text-xs text-blue-600 hover:text-blue-800"
                        >
                          编辑JSON
                        </button>
                      </label>
                      <textarea
                        value={JSON.stringify(editForm.config.nodeList, null, 2)}
                        readOnly
                        rows={4}
                        className="w-full px-3 py-2 border border-gray-300 rounded text-sm font-mono bg-gray-50 resize-none"
                        placeholder="节点配置将显示在这里"
                      />
                    </div>
                    
                    <div className="text-xs text-gray-500 flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <span>创建时间: {formatTime(record.createdAt)}</span>
                        <span>更新时间: {formatTime(record.updatedAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="flex items-center">
                          <input
                            type="checkbox"
                            checked={editForm.config.hasWorkflowIdVariable}
                            onChange={(e) => setEditForm(prev => prev ? {
                              ...prev,
                              config: { ...prev.config, hasWorkflowIdVariable: e.target.checked }
                            } : null)}
                            className="mr-1"
                          />
                          <span className="text-xs">使用变量</span>
                        </label>
                      </div>
                    </div>
                  </div>
                ) : (
                  // 查看模式 - 表格行布局
                  <>
                    {/* 序号列 */}
                    <td className="px-3 py-3">
                      <div className="px-2 py-1 bg-purple-100 text-purple-700 rounded text-xs font-medium text-center inline-block">
                        {record.serialNumber}
                      </div>
                    </td>
                    
                    {/* 模板名称列 */}
                    <td className="px-3 py-3">
                      <div className="text-sm font-medium text-gray-900 truncate max-w-[200px]" title={record.name}>
                        {record.name}
                      </div>
                    </td>
                    
                    {/* Workflow ID列 */}
                    <td className="px-3 py-3">
                      <div className="text-xs font-mono text-gray-700 bg-gray-50 px-2 py-1 rounded truncate max-w-[130px]" title={record.config.workflowId}>
                        {record.config.workflowId || '(未设置)'}
                      </div>
                    </td>
                    
                    {/* API Key列 */}
                    <td className="px-3 py-3">
                      <div className="text-xs font-mono text-gray-700 bg-gray-50 px-2 py-1 rounded truncate max-w-[130px]" title={record.config.apiKey}>
                        {record.config.apiKey || '(未设置)'}
                      </div>
                    </td>
                    
                    {/* 节点数列 */}
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-600">
                          {record.config.nodeList.length}
                        </span>
                        {record.config.nodeList.length > 0 && (
                          <button
                            onClick={() => {
                              const configPreview = JSON.stringify(record.config.nodeList.slice(0, 3), null, 2)
                              alert(`模板配置预览（前3项）:\n\n${configPreview}`)
                            }}
                            className="text-xs text-blue-600 hover:text-blue-800"
                          >
                            [预览]
                          </button>
                        )}
                      </div>
                    </td>
                    
                    {/* 记录者列 */}
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1 text-xs">
                        <User className="w-3 h-3 text-gray-400" />
                        <span className="text-gray-700 truncate max-w-[80px]" title={record.createdByNickname || record.createdBy || ''}>
                          {record.createdByNickname || record.createdBy?.split('@')[0] || '-'}
                        </span>
                      </div>
                    </td>
                    
                    {/* 时间列 */}
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1 text-xs text-gray-500">
                        <Calendar className="w-3 h-3" />
                        {formatShortTime(record.updatedAt)}
                      </div>
                    </td>
                    
                    {/* 操作按钮列 */}
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => startEdit(record)}
                          className="p-1 text-blue-600 hover:bg-blue-100 rounded transition-colors"
                          title="编辑"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => duplicateRecord(record)}
                          className="p-1 text-green-600 hover:bg-green-100 rounded transition-colors"
                          title="复制"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => applyTemplate(record)}
                          className="p-1 text-purple-600 hover:bg-purple-100 rounded transition-colors"
                          title="应用"
                        >
                          <Play className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => deleteRecord(record.id)}
                          className="p-1 text-red-600 hover:bg-red-100 rounded transition-colors"
                          title="删除"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 底部统计 */}
      <div className="px-6 py-3 border-t bg-gray-50 text-xs text-gray-500 flex items-center justify-between">
        <span>模板记录总数: {records.length}</span>
        <span>最后更新: {records.length > 0 ? formatTime(records[records.length - 1].updatedAt) : '暂无记录'}</span>
      </div>
    </div>
  )
}