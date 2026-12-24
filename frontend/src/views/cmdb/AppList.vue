<script setup lang="ts">
// 应用管理：分页列表 + 创建/编辑（仅生产环境主机穿梭框全量替换关联）+ 删除/批量删除 + 详情主机清单（cmdb:read / cmdb:write）
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import {
  AppstoreAddOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons-vue'
import * as cmdbApi from '@/api/cmdb'
import * as configApi from '@/api/applicationConfig'
import * as jobApi from '@/api/job'
import * as databaseApi from '@/api/database'
import { engineNames as databaseEngineNames } from '@/views/database/runtime'
import { makeResizable, onResizeColumn } from '@/utils/table'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()
const canWrite = userStore.hasPerm('cmdb:write')
const canDelete = userStore.hasPerm('cmdb:delete')
const canReadConfigs = userStore.hasPerm('config:read')
const canReadTemplates = userStore.hasPerm('template:read')
const canManageConfigs = canWrite && canReadConfigs && userStore.hasPerm('config:write')
const canManageTemplates = canWrite && canReadTemplates && userStore.hasPerm('template:write')
const canManageDatabases = canWrite && userStore.hasPerm('database:write')
const canReadDatabases = ['database:read','database:write','database:delete','database:grant'].some(perm => userStore.hasPerm(perm))

// 部署方式彩色标签（与 M1 列表标签风格一致）
const deployText: Record<string, { text: string; color: string }> = {
  shell: { text: 'Shell', color: 'orange' },
  docker: { text: 'Docker', color: 'geekblue' },
  k8s: { text: 'K8s', color: 'purple' },
}
const deployOptions = Object.entries(deployText).map(([value, v]) => ({ label: v.text, value }))
const projectTypeText: Record<string, { text: string; color: string }> = {
  frontend: { text: '前端', color: 'blue' },
  backend: { text: '后端', color: 'green' },
}
const projectTypeOptions = Object.entries(projectTypeText).map(([value, v]) => ({ label: v.text, value }))
const businessLineText: Record<string, { text: string; color: string }> = {
  mitrade: { text: 'mitrade', color: 'blue' },
  tradingkey: { text: 'tradingkey', color: 'green' },
}
const businessLineOptions = Object.entries(businessLineText).map(([value, v]) => ({ label: v.text, value }))
const systemOptions = ref<{ label: string; value: string }[]>([])
const serviceLevelText: Record<string, { text: string; color: string }> = {
  核心服务: { text: '核心服务', color: 'red' },
  一般服务: { text: '一般服务', color: 'default' },
}
const serviceLevelOptions = Object.entries(serviceLevelText).map(([value, v]) => ({ label: v.text, value }))
const configMountText: Record<cmdbApi.AppConfigMountType, { text: string; color: string }> = {
  nacos: { text: 'nacos', color: 'blue' },
  gitlab: { text: 'gitlab仓库', color: 'purple' },
  server_local: { text: '服务器本地', color: 'green' },
}
const configMountOptions = Object.entries(configMountText).map(([value, v]) => ({ label: v.text, value }))

// ---------- 列表 ----------
const loading = ref(false)
const items = ref<cmdbApi.AppItem[]>([])
const total = ref(0)
const route = useRoute()
const router = useRouter()
const focusedAppId = ref<number | undefined>()
let listRequestId = 0

const query = reactive({
  page: 1,
  page_size: 20,
  keyword: '',
  deploy_type: undefined as string | undefined,
  project_type: undefined as cmdbApi.AppProjectType | undefined,
  business_line: undefined as cmdbApi.AppBusinessLine | undefined,
  system_name: undefined as string | undefined,
  service_level: undefined as cmdbApi.AppServiceLevel | undefined,
  sort_by: undefined as cmdbApi.AppQuery['sort_by'],
  sort_order: undefined as 'asc' | 'desc' | undefined,
})

// 列宽尽量均匀；操作列固定右侧，其余列可拖拽调宽（响应式包装使 width 变更生效）
const columns = ref(makeResizable([
  { title: '应用名', dataIndex: 'name', key: 'name', width: 140, ellipsis: true, sorter: true },
  { title: '语言', dataIndex: 'language', key: 'language', width: 100, ellipsis: true, sorter: true },
  { title: '部署方式', dataIndex: 'deploy_type', key: 'deploy_type', width: 100, sorter: true },
  { title: '项目类型', dataIndex: 'project_type', key: 'project_type', width: 100, sorter: true },
  { title: '关联主机', dataIndex: 'host_count', key: 'host_count', width: 95, sorter: true },
  { title: '所属业务线', dataIndex: 'business_line', key: 'business_line', width: 110, sorter: true },
  { title: '所属系统', dataIndex: 'system_name', key: 'system_name', width: 130, ellipsis: true, sorter: true },
  { title: '服务级别', dataIndex: 'service_level', key: 'service_level', width: 100, sorter: true },
  { title: '配置挂载方式', dataIndex: 'config_mount_type', key: 'config_mount_type', width: 125, sorter: true },
  { title: '运维负责人', dataIndex: 'ops_owner', key: 'ops_owner', width: 110, ellipsis: true, sorter: true },
  { title: '开发负责人', dataIndex: 'dev_owner', key: 'dev_owner', width: 110, ellipsis: true, sorter: true },
  { title: '服务端口', dataIndex: 'service_port', key: 'service_port', width: 100, ellipsis: true, sorter: true },
  { title: 'CPU 配额', dataIndex: 'cpu_quota', key: 'cpu_quota', width: 100, ellipsis: true, sorter: true },
  { title: 'MEM 配额', dataIndex: 'mem_quota', key: 'mem_quota', width: 100, ellipsis: true, sorter: true },
  { title: '说明', dataIndex: 'description', key: 'description', width: 180, ellipsis: true, sorter: true },
  { title: '创建时间', dataIndex: 'created_at', key: 'created', width: 155, sorter: true },
  { title: '操作', key: 'action', width: canDelete ? 244 : canWrite ? 171 : 98, fixed: 'right' as const },
]))

/** 拉取应用列表（items 含关联主机数） */
async function loadList() {
  const requestId = ++listRequestId
  loading.value = true
  try {
    const data = await cmdbApi.listApps({
      page: query.page,
      page_size: query.page_size,
      keyword: query.keyword || undefined,
      app_id: focusedAppId.value,
      deploy_type: query.deploy_type,
      project_type: query.project_type,
      business_line: query.business_line,
      system_name: query.system_name,
      service_level: query.service_level,
      sort_by: query.sort_by,
      sort_order: query.sort_order,
    })
    if (requestId === listRequestId) {
      items.value = data.items
      total.value = data.total
      selectedKeys.value = []
    }
  } finally {
    if (requestId === listRequestId) loading.value = false
  }
}

// ---------- 批量删除（多选；单个删除保护失败不影响其余） ----------
const selectedKeys = ref<number[]>([])
const rowSelection = computed(() =>
  canWrite || canDelete
    ? {
        fixed: true, // 选择框列固定左侧
        selectedRowKeys: selectedKeys.value,
        onChange: (keys: (string | number)[]) => (selectedKeys.value = keys as number[]),
      }
    : undefined,
)
const batchLoading = ref(false)

/** 批量删除：逐个调删除接口，被引用（42201 删除保护）的失败计数，原因由拦截器逐条提示 */
async function onBatchDelete() {
  if (!selectedKeys.value.length) return
  batchLoading.value = true
  try {
    const results = await Promise.allSettled(
      selectedKeys.value.map((id) => cmdbApi.deleteApp(id)),
    )
    const okCount = results.filter((r) => r.status === 'fulfilled').length
    if (okCount < results.length) message.warning(`已删除 ${okCount} 个，${results.length - okCount} 个失败（被引用等）`)
    else message.success(`已删除 ${okCount} 个应用`)
    refreshAll()
  } finally {
    batchLoading.value = false
  }
}

// ---------- 横幅统计（全局口径，不受筛选影响，page_size=1 只取 total） ----------
const stats = reactive({ all: 0, docker: 0, k8s: 0 })

async function loadStats() {
  const [all, docker, k8s] = await Promise.all([
    cmdbApi.listApps({ page: 1, page_size: 1 }),
    cmdbApi.listApps({ page: 1, page_size: 1, deploy_type: 'docker' }),
    cmdbApi.listApps({ page: 1, page_size: 1, deploy_type: 'k8s' }),
  ])
  stats.all = all.total
  stats.docker = docker.total
  stats.k8s = k8s.total
}

async function loadSystems() {
  const data = await cmdbApi.listAppSystems()
  systemOptions.value = data.items.map((name) => ({ label: name, value: name }))
}

/** 列表 + 统计一起刷新（变更操作后调用） */
function refreshAll() {
  loadList()
  loadStats()
  loadSystems()
}

function onSearch() {
  if (focusedAppId.value !== undefined && query.keyword !== detail.value?.name) {
    focusedAppId.value = undefined
    void router.replace({ path: route.path })
  }
  query.page = 1
  loadList()
}

function onKeywordChange(event: Event) {
  if (event.type === 'click' || (focusedAppId.value !== undefined && query.keyword !== detail.value?.name)) onSearch()
}

function onTableChange(
  pagination: { current?: number; pageSize?: number },
  _: unknown,
  sorter: { field?: string; order?: 'ascend' | 'descend' | null } | { field?: string; order?: 'ascend' | 'descend' | null }[],
) {
  const current = Array.isArray(sorter) ? sorter[0] : sorter
  const sortBy = current.order ? current.field as cmdbApi.AppQuery['sort_by'] : undefined
  const sortOrder = current.order === 'ascend' ? 'asc' : current.order === 'descend' ? 'desc' : undefined
  const sortChanged = query.sort_by !== sortBy || query.sort_order !== sortOrder
  query.sort_by = sortBy
  query.sort_order = sortOrder
  query.page = sortChanged ? 1 : pagination.current || 1
  query.page_size = pagination.pageSize || query.page_size
  loadList()
}

async function onExport() {
  try {
    await cmdbApi.exportApps({
      keyword: query.keyword || undefined,
      app_id: focusedAppId.value,
      deploy_type: query.deploy_type,
      project_type: query.project_type,
      business_line: query.business_line,
      system_name: query.system_name,
      service_level: query.service_level,
    })
  } catch {
    message.error('导出失败')
  }
}

// ---------- 主机穿梭框数据源（page_size 上限 100，分页拉全量） ----------
interface TransferItem {
  key: string
  title: string
  description: string
}
const allHosts = ref<TransferItem[]>([])
const hostsLoading = ref(false)

/** 分页拉取全部生产环境主机作为穿梭框数据源（应用仅可关联生产主机，上限 20 页兜底） */
async function loadAllHosts(requestId: number) {
  hostsLoading.value = true
  try {
    const result: TransferItem[] = []
    let page = 1
    for (;;) {
      const data = await cmdbApi.listHosts({ page, page_size: 100, environment: 'prod' })
      result.push(
        ...data.items.map((h) => ({
          key: String(h.id),
          title: `${h.hostname}（${h.ip}）`,
          description: h.ip,
        })),
      )
      if (result.length >= data.total || page >= 20) break
      page += 1
    }
    if (requestId === editRequestId && editVisible.value) allHosts.value = result
  } finally {
    if (requestId === editRequestId) hostsLoading.value = false
  }
}

// ---------- 创建 / 编辑 ----------
const editVisible = ref(false)
const editLoading = ref(false)
const formStep = ref<1 | 2>(1)
const editing = ref<cmdbApi.AppItem | null>(null) // null=创建
const editForm = reactive<{
  name: string
  language: string
  deploy_type: string
  project_type: cmdbApi.AppProjectType
  business_line: cmdbApi.AppBusinessLine
  system_name: string
  service_level: cmdbApi.AppServiceLevel
  ops_owner: string
  dev_owner: string
  repo_url: string
  config_mount_type: cmdbApi.AppConfigMountType | undefined
  service_port: string
  cpu_quota: string
  mem_quota: string
  description: string
}>({
  name: '',
  language: '',
  deploy_type: 'shell',
  project_type: 'frontend',
  business_line: 'mitrade',
  system_name: '',
  service_level: '核心服务',
  ops_owner: '',
  dev_owner: '',
  repo_url: '',
  config_mount_type: undefined,
  service_port: '',
  cpu_quota: '',
  mem_quota: '',
  description: '',
})
// a-transfer 的 targetKeys 为字符串，提交时转回 number[]
const targetKeys = ref<string[]>([])
const configFileIds = ref<number[]>([])
const ticketTemplateIds = ref<number[]>([])
const databaseInstanceIds = ref<number[]>([])
const databaseOptions = ref<{label:string;value:number}[]>([])
const configOptions = ref<{ label: string; value: number }[]>([])
const templateOptions = ref<{ label: string; value: number }[]>([])
let editRequestId = 0

/** 关联候选按页加载，包含归档配置文件和停用模板。 */
async function loadConfigOptions() {
  if (!canManageConfigs) return []
  const options: { label: string; value: number }[] = []
  for (let page = 1; ; page += 1) {
    const data = await configApi.listConfigFiles({ page, page_size: 100 })
    options.push(...data.items.map((file) => ({
      label: `${file.name}（${file.platform_instance_name || '未知实例'}${file.status === 'archived' ? '，已归档' : ''}）`,
      value: file.id,
    })))
    if (!data.items.length || options.length >= data.total) break
  }
  return options
}

async function loadTemplateOptions() {
  if (!canManageTemplates) return []
  const options: { label: string; value: number }[] = []
  for (let page = 1; ; page += 1) {
    const data = await jobApi.listTemplates({ page, page_size: 100 })
    options.push(...data.items.map((template) => ({
      label: `${template.name}${template.status === 'disabled' ? '（已停用）' : ''}`,
      value: template.id,
    })))
    if (!data.items.length || options.length >= data.total) break
  }
  return options
}

/** 数据库关系候选使用管理范围；无维护权限时只回显现有关联，不请求候选。 */
async function loadDatabaseOptions() {
  if (!canManageDatabases) return []
  const options: {label:string;value:number}[] = []
  for (let page=1;;page++) {
    const data=await databaseApi.listInstances({scope:'management',page,page_size:100})
    options.push(...data.items.map(item=>({label:item.name,value:item.id})))
    if (!data.items.length || options.length>=data.total) break
  }
  return options
}

/** 创建时也等待全部关联候选就绪，避免在数据未加载完时提交。 */
async function openCreate() {
  const requestId = ++editRequestId
  editLoading.value = true
  editing.value = null
  Object.assign(editForm, {
    name: '', language: '', deploy_type: 'shell', project_type: 'frontend', business_line: 'mitrade',
    system_name: '', service_level: '核心服务', ops_owner: '', dev_owner: '', repo_url: '',
    config_mount_type: undefined,
    service_port: '', cpu_quota: '', mem_quota: '', description: '',
  })
  targetKeys.value = []
  configFileIds.value = []
  ticketTemplateIds.value = []
  databaseInstanceIds.value = []
  allHosts.value = []
  configOptions.value = []
  templateOptions.value = []
  databaseOptions.value = []
  formStep.value = 1
  editVisible.value = true
  try {
    const [, configs, templates, databases] = await Promise.all([
      loadAllHosts(requestId), loadConfigOptions(), loadTemplateOptions(), loadDatabaseOptions(),
    ])
    if (requestId !== editRequestId || !editVisible.value) return
    configOptions.value = configs
    templateOptions.value = templates
    databaseOptions.value = databases
  } catch {
    if (requestId === editRequestId) editVisible.value = false
  } finally {
    if (requestId === editRequestId) editLoading.value = false
  }
}

/** 编辑：详情与完整候选加载完成后才允许保存，避免未回显时清空关联。 */
async function openEdit(row: cmdbApi.AppItem) {
  const requestId = ++editRequestId
  editing.value = row
  Object.assign(editForm, {
    name: row.name,
    language: row.language || '',
    deploy_type: row.deploy_type,
    project_type: row.project_type,
    business_line: row.business_line,
    system_name: row.system_name || '',
    service_level: row.service_level,
    ops_owner: row.ops_owner || '',
    dev_owner: row.dev_owner || '',
    repo_url: row.repo_url || '',
    config_mount_type: row.config_mount_type || undefined,
    service_port: row.service_port || '',
    cpu_quota: row.cpu_quota || '',
    mem_quota: row.mem_quota || '',
    description: row.description || '',
  })
  formStep.value = 1
  editVisible.value = true
  editLoading.value = true
  targetKeys.value = []
  configFileIds.value = []
  ticketTemplateIds.value = []
  databaseInstanceIds.value = []
  allHosts.value = []
  try {
    const [appDetail, , configs, templates, databases] = await Promise.all([
      cmdbApi.getApp(row.id), loadAllHosts(requestId), loadConfigOptions(), loadTemplateOptions(), loadDatabaseOptions(),
    ])
    if (requestId !== editRequestId || !editVisible.value) return
    targetKeys.value = appDetail.hosts.map((host) => String(host.id))
    configFileIds.value = appDetail.config_files.map((file) => file.id)
    ticketTemplateIds.value = appDetail.ticket_templates.map((template) => template.id)
    configOptions.value = canManageConfigs ? configs : appDetail.config_files.map((file) => ({ label: file.name, value: file.id }))
    templateOptions.value = canManageTemplates ? templates : appDetail.ticket_templates.map((template) => ({ label: template.name, value: template.id }))
    databaseInstanceIds.value = (appDetail.database_instances || []).map(item=>item.id)
    databaseOptions.value = canManageDatabases ? databases : (appDetail.database_instances || []).map(item=>({label:item.name,value:item.id}))
  } catch {
    if (requestId === editRequestId) editVisible.value = false
  } finally {
    if (requestId === editRequestId) editLoading.value = false
  }
}

function nextFormStep() {
  if (!editForm.name) {
    message.warning('请填写应用名')
    return
  }
  formStep.value = 2
}

function previousFormStep() {
  formStep.value = 1
}

/** 提交创建/编辑（host_ids 全量替换关联；名称冲突 40901 由拦截器提示） */
async function onSubmitEdit() {
  if (editLoading.value) return
  if (!editForm.name) {
    message.warning('请填写应用名')
    return
  }
  editLoading.value = true
  try {
    const payload = {
      name: editForm.name,
      language: editForm.language || undefined,
      deploy_type: editForm.deploy_type,
      project_type: editForm.project_type,
      business_line: editForm.business_line,
      system_name: editForm.system_name || undefined,
      service_level: editForm.service_level,
      ops_owner: editForm.ops_owner || undefined,
      dev_owner: editForm.dev_owner || undefined,
      repo_url: editForm.repo_url || undefined,
      config_mount_type: editForm.config_mount_type || undefined,
      service_port: editForm.service_port || undefined,
      cpu_quota: editForm.cpu_quota || undefined,
      mem_quota: editForm.mem_quota || undefined,
      description: editForm.description || undefined,
      host_ids: targetKeys.value.map(Number),
      ...(canManageConfigs ? { config_file_ids: configFileIds.value } : {}),
      ...(canManageTemplates ? { ticket_template_ids: ticketTemplateIds.value } : {}),
      ...(canManageDatabases ? { database_instance_ids: databaseInstanceIds.value } : {}),
    }
    if (editing.value) {
      await cmdbApi.updateApp(editing.value.id, payload)
      message.success('已保存')
    } else {
      await cmdbApi.createApp(payload)
      message.success('应用已创建')
    }
    editVisible.value = false
    formStep.value = 1
    refreshAll()
  } catch {
    /* 错误提示由拦截器统一弹出 */
  } finally {
    editLoading.value = false
  }
}

/** 删除应用（被进行中工单引用时后端 42201 删除保护，拦截器提示原因） */
async function onDelete(row: cmdbApi.AppItem) {
  try {
    await cmdbApi.deleteApp(row.id)
    message.success('已删除')
    refreshAll()
  } catch {
    /* 42201 删除保护等提示由拦截器统一弹出 */
  }
}

// ---------- 详情抽屉（关联主机清单） ----------
const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref<cmdbApi.AppDetail | null>(null)

function configLocatorText(file: cmdbApi.AppConfigFile) {
  if (file.provider === 'nacos') return `${file.locator.namespace || 'public'} / ${file.locator.group} / ${file.locator.data_id}`
  if (file.provider === 'apollo') return `${file.locator.app_id} / ${file.locator.cluster} / ${file.locator.namespace}`
  return `${file.locator.datacenter} / ${file.locator.kv_prefix}`
}

function configStatus(file: cmdbApi.AppConfigFile) {
  if (file.status === 'archived') return { text: '已归档', color: 'default' }
  if (file.drift_status === 'drifted') return { text: '存在漂移', color: 'warning' }
  if (file.drift_status === 'remote_missing') return { text: '远端缺失', color: 'error' }
  if (file.drift_status === 'sync_failed') return { text: '同步失败', color: 'error' }
  return { text: '正常', color: 'success' }
}

function isSafeRepoUrl(url: string | null): boolean {
  return !!url && /^https?:\/\//i.test(url)
}

/** 打开详情：拉取应用信息及关联主机、配置文件元信息 */
async function openDetail(row: Pick<cmdbApi.AppItem, 'id'>) {
  detailVisible.value = true
  detailLoading.value = true
  try {
    const app = await cmdbApi.getApp(row.id)
    detail.value = app
    return app
  } finally {
    detailLoading.value = false
  }
}

/** 普通点击复用详情抽屉，修饰键点击保留浏览器打开详情链接的行为。 */
function onNameClick(event: MouseEvent, row: cmdbApi.AppItem) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void openDetail(row).catch(() => { detailVisible.value = false })
}

onMounted(() => {
  // 详情链接按 ID 查询，不依赖分页列表中是否包含目标应用。
  const qid = typeof route.query.id === 'string' ? Number(route.query.id) : NaN
  if (Number.isSafeInteger(qid) && qid > 0) {
    if (['host', 'ticket', 'config', 'database'].includes(String(route.query.related))) focusedAppId.value = qid
    void openDetail({ id: qid }).then((app) => {
      if (focusedAppId.value === qid) query.keyword = app.name
    }).catch(() => {
      detailVisible.value = false
      if (focusedAppId.value === qid) {
        focusedAppId.value = undefined
        void router.replace({ path: route.path })
        loadList()
      }
    })
  }
  // 全局搜索跳转：?keyword= 带入搜索框自动过滤，随后清掉 query 避免刷新残留（SEARCH-04）
  const qkw = route.query.keyword
  if (typeof qkw === 'string' && qkw) {
    query.keyword = qkw
    router.replace({ path: route.path })
  }
  refreshAll()
})
</script>

<template>
  <div>
    <!-- 彩色横幅：页面标识 + 全局统计（与 M1 用户管理页同构） -->
    <div class="op-hero op-hero--amber">
      <div class="op-hero-icon"><AppstoreAddOutlined /></div>
      <div>
        <div class="op-hero-title">应用管理</div>
        <div class="op-hero-sub">应用台账维护与主机关联拓扑（穿梭框全量替换）</div>
      </div>
      <div class="op-hero-extra">
        <div class="op-hero-stat"><b>{{ stats.all }}</b><span>总应用</span></div>
        <div class="op-hero-stat"><b>{{ stats.docker }}</b><span>Docker</span></div>
        <div class="op-hero-stat"><b>{{ stats.k8s }}</b><span>K8s</span></div>
      </div>
    </div>

    <!-- 工具栏 -->
    <div class="toolbar">
      <a-input
        v-model:value="query.keyword"
        placeholder="搜索应用信息"
        class="kw"
        allow-clear
        @press-enter="onSearch"
        @change="onKeywordChange"
      >
        <template #prefix><SearchOutlined /></template>
      </a-input>
      <a-select
        v-model:value="query.deploy_type"
        placeholder="部署方式"
        class="deploy-sel"
        allow-clear
        :options="deployOptions"
        @change="onSearch"
      />
      <a-select
        v-model:value="query.project_type"
        placeholder="项目类型"
        class="deploy-sel"
        allow-clear
        :options="projectTypeOptions"
        @change="onSearch"
      />
      <a-select
        v-model:value="query.business_line"
        placeholder="所属业务线"
        class="deploy-sel"
        allow-clear
        :options="businessLineOptions"
        @change="onSearch"
      />
      <a-select
        v-model:value="query.system_name"
        placeholder="所属系统"
        class="deploy-sel"
        allow-clear
        show-search
        option-filter-prop="label"
        :options="systemOptions"
        @change="onSearch"
      />
      <a-select
        v-model:value="query.service_level"
        placeholder="服务级别"
        class="deploy-sel"
        allow-clear
        :options="serviceLevelOptions"
        @change="onSearch"
      />
      <!-- 右侧操作组：批量删除 + 新建整体钉右 -->
      <div class="toolbar-actions">
        <a-popconfirm
          v-if="canDelete"
          :title="`确认删除选中的 ${selectedKeys.length} 个应用？`"
          :disabled="!selectedKeys.length"
          @confirm="onBatchDelete"
        >
          <a-button danger :disabled="!selectedKeys.length" :loading="batchLoading">
            <template #icon><DeleteOutlined /></template>批量删除{{ selectedKeys.length ? `（${selectedKeys.length}）` : '' }}
          </a-button>
        </a-popconfirm>
        <a-button @click="onExport"><DownloadOutlined />导出</a-button>
        <a-button v-if="canWrite" type="primary" @click="openCreate"><PlusOutlined />新建应用</a-button>
      </div>
    </div>

    <!-- 列表：列间分割线 + 选择框/操作列固定 + 其余列可拖拽调宽 -->
    <a-table
      :columns="columns"
      :data-source="items"
      :show-sorter-tooltip="false"
      :loading="loading"
      row-key="id"
      bordered
      :scroll="{ x: 2050 }"
      :row-selection="rowSelection"
      @resize-column="onResizeColumn"
      @change="onTableChange"
      :pagination="{
        current: query.page,
        pageSize: query.page_size,
        total,
        showSizeChanger: true,
        showQuickJumper: true,
        showTotal: (t: number) => `共 ${t} 个应用`,
      }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'name'">
          <a :href="`/cmdb/apps?id=${record.id}`" @click="onNameClick($event, record as cmdbApi.AppItem)">{{ record.name }}</a>
        </template>
        <template v-else-if="column.key === 'language'">{{ record.language || '—' }}</template>
        <template v-else-if="column.key === 'deploy_type'">
          <a-tag :color="deployText[record.deploy_type]?.color">
            {{ deployText[record.deploy_type]?.text || record.deploy_type }}
          </a-tag>
        </template>
        <template v-else-if="column.key === 'project_type'">
          <a-tag :color="projectTypeText[record.project_type]?.color">
            {{ projectTypeText[record.project_type]?.text || record.project_type }}
          </a-tag>
        </template>
        <template v-else-if="column.key === 'host_count'">
          <a-tag color="cyan">{{ record.host_count }} 台</a-tag>
        </template>
        <template v-else-if="column.key === 'business_line'">
          <a-tag :color="businessLineText[record.business_line]?.color">
            {{ businessLineText[record.business_line]?.text || record.business_line }}
          </a-tag>
        </template>
        <template v-else-if="column.key === 'service_level'">
          <a-tag :color="serviceLevelText[record.service_level]?.color">
            {{ serviceLevelText[record.service_level]?.text || record.service_level }}
          </a-tag>
        </template>
        <template v-else-if="column.key === 'config_mount_type'">
          <a-tag v-if="record.config_mount_type" :color="configMountText[record.config_mount_type]?.color">
            {{ configMountText[record.config_mount_type]?.text || record.config_mount_type }}
          </a-tag>
          <span v-else>—</span>
        </template>
        <template v-else-if="['system_name', 'ops_owner', 'dev_owner', 'service_port', 'cpu_quota', 'mem_quota'].includes(column.key)">
          {{ record[column.key] || '—' }}
        </template>
        <template v-else-if="column.key === 'description'">{{ record.description || '—' }}</template>
        <template v-else-if="column.key === 'created'">
          {{ record.created_at ? new Date(record.created_at).toLocaleString() : '—' }}
        </template>
        <template v-else-if="column.key === 'action'">
          <a-space>
            <a-button size="small" class="op-btn-cyan" @click="openDetail(record as cmdbApi.AppItem)"><EyeOutlined />详情</a-button>
            <template v-if="canWrite || canDelete">
              <a-button size="small" class="op-btn-blue" @click="openEdit(record as cmdbApi.AppItem)"><EditOutlined />编辑</a-button>
              <a-popconfirm v-if="canDelete" title="确认删除该应用？" @confirm="onDelete(record as cmdbApi.AppItem)">
                <a-button size="small" danger><DeleteOutlined />删除</a-button>
              </a-popconfirm>
            </template>
          </a-space>
        </template>
      </template>
    </a-table>

    <!-- 创建/编辑弹窗：含主机穿梭框 -->
    <a-modal
      v-model:open="editVisible"
      :title="editing ? '编辑应用' : '新建应用'"
      :confirm-loading="editLoading"
      :width="720"
    >
      <a-form layout="vertical">
        <a-steps :current="formStep - 1" size="small" class="form-steps">
          <a-step title="基本信息" />
          <a-step title="关联信息" />
        </a-steps>
        <template v-if="formStep === 1">
          <a-form-item label="应用名" required>
            <a-input v-model:value="editForm.name" placeholder="如 订单服务" />
          </a-form-item>
          <div class="form-row">
            <a-form-item label="开发语言" class="form-col">
              <a-input v-model:value="editForm.language" placeholder="如 Java / Go / Python" />
            </a-form-item>
            <a-form-item label="部署方式" required class="form-col">
              <a-select v-model:value="editForm.deploy_type" :options="deployOptions" />
            </a-form-item>
            <a-form-item label="项目类型" required class="form-col">
              <a-select v-model:value="editForm.project_type" :options="projectTypeOptions" />
            </a-form-item>
          </div>
          <div class="form-row">
            <a-form-item label="所属业务线" required class="form-col">
              <a-select v-model:value="editForm.business_line" :options="businessLineOptions" />
            </a-form-item>
            <a-form-item label="所属系统" class="form-col">
              <a-input v-model:value="editForm.system_name" />
            </a-form-item>
            <a-form-item label="服务级别" required class="form-col">
              <a-select v-model:value="editForm.service_level" :options="serviceLevelOptions" />
            </a-form-item>
          </div>
          <div class="form-row">
            <a-form-item label="服务端口" class="form-col">
              <a-input v-model:value="editForm.service_port" placeholder="如 8080" />
            </a-form-item>
            <a-form-item label="配置挂载方式" class="form-col">
              <a-select v-model:value="editForm.config_mount_type" data-testid="app-config-mount" :options="configMountOptions" allow-clear placeholder="请选择配置来源" />
            </a-form-item>
          </div>
          <a-form-item label="说明">
            <a-textarea v-model:value="editForm.description" :rows="2" />
          </a-form-item>
        </template>
        <template v-else>
          <div class="form-row">
            <a-form-item label="运维负责人" class="form-col">
              <a-input v-model:value="editForm.ops_owner" />
            </a-form-item>
            <a-form-item label="开发负责人" class="form-col">
              <a-input v-model:value="editForm.dev_owner" />
            </a-form-item>
          </div>
          <a-form-item label="代码仓库地址">
            <a-input v-model:value="editForm.repo_url" placeholder="https://git.example.com/group/project" />
          </a-form-item>
          <div class="form-row">
            <a-form-item label="CPU 配额" class="form-col">
              <a-input v-model:value="editForm.cpu_quota" placeholder="如 2 Core" />
            </a-form-item>
            <a-form-item label="MEM 配额" class="form-col">
              <a-input v-model:value="editForm.mem_quota" placeholder="如 4 GiB" />
            </a-form-item>
          </div>
          <a-form-item label="关联主机（仅可选生产环境主机，右侧为已关联，保存时全量替换）">
            <a-spin :spinning="hostsLoading">
              <a-transfer
                v-model:target-keys="targetKeys"
                :data-source="allHosts"
                :render="(item: TransferItem) => item.title"
                :titles="['可选生产主机', '已关联']"
                :list-style="{ width: '306px', height: '320px' }"
                show-search
                :filter-option="
                  (input: string, item: TransferItem) => item.title.toLowerCase().includes(input.toLowerCase())
                "
              />
            </a-spin>
          </a-form-item>
            <a-form-item label="关联配置文件">
              <a-select v-model:value="configFileIds" data-testid="app-config-links" mode="multiple"
                show-search allow-clear option-filter-prop="label" :options="configOptions"
                :loading="editLoading" :disabled="editLoading || !canManageConfigs" placeholder="搜索并选择配置文件" />
            </a-form-item>
            <a-form-item label="关联工单模板">
              <a-select v-model:value="ticketTemplateIds" data-testid="app-template-links" mode="multiple"
                show-search allow-clear option-filter-prop="label" :options="templateOptions"
                :loading="editLoading" :disabled="editLoading || !canManageTemplates" placeholder="搜索并选择工单模板" />
            </a-form-item>
            <a-form-item label="关联数据库实例">
              <a-select v-model:value="databaseInstanceIds" data-testid="app-database-links" mode="multiple"
                show-search allow-clear option-filter-prop="label" :options="databaseOptions"
                :loading="editLoading" :disabled="editLoading || !canManageDatabases" placeholder="搜索并选择数据库实例" />
            </a-form-item>
        </template>
      </a-form>
      <template #footer>
        <a-button @click="editVisible = false">取消</a-button>
        <template v-if="formStep === 1">
          <a-button type="primary" @click="nextFormStep">下一步</a-button>
        </template>
        <template v-else>
          <a-button @click="previousFormStep">上一步</a-button>
          <a-button type="primary" :loading="editLoading" @click="onSubmitEdit">
            {{ editing ? '保存' : '创建' }}
          </a-button>
        </template>
      </template>
    </a-modal>

    <!-- 详情抽屉：应用信息 + 关联主机和配置文件元信息 -->
    <a-drawer v-model:open="detailVisible" :title="detail?.name || '应用详情'" :width="650">
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <a-descriptions :column="1" bordered size="small" class="op-desc-table">
            <a-descriptions-item label="应用名">{{ detail.name }}</a-descriptions-item>
            <a-descriptions-item label="开发语言">{{ detail.language || '—' }}</a-descriptions-item>
            <a-descriptions-item label="部署方式">
              <a-tag :color="deployText[detail.deploy_type]?.color">
                {{ deployText[detail.deploy_type]?.text || detail.deploy_type }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="项目类型">
              <a-tag :color="projectTypeText[detail.project_type]?.color">
                {{ projectTypeText[detail.project_type]?.text || detail.project_type }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="所属业务线">
              <a-tag :color="businessLineText[detail.business_line]?.color">
                {{ businessLineText[detail.business_line]?.text || detail.business_line }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="所属系统">{{ detail.system_name || '—' }}</a-descriptions-item>
            <a-descriptions-item label="服务级别">
              <a-tag :color="serviceLevelText[detail.service_level]?.color">
                {{ serviceLevelText[detail.service_level]?.text || detail.service_level }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="配置挂载方式">
              <a-tag v-if="detail.config_mount_type" :color="configMountText[detail.config_mount_type]?.color">
                {{ configMountText[detail.config_mount_type]?.text || detail.config_mount_type }}
              </a-tag>
              <span v-else>—</span>
            </a-descriptions-item>
            <a-descriptions-item label="运维负责人">{{ detail.ops_owner || '—' }}</a-descriptions-item>
            <a-descriptions-item label="开发负责人">{{ detail.dev_owner || '—' }}</a-descriptions-item>
            <a-descriptions-item label="代码仓库地址">
              <a v-if="isSafeRepoUrl(detail.repo_url)" :href="detail.repo_url || undefined" target="_blank" rel="noopener noreferrer">
                {{ detail.repo_url }}
              </a>
              <template v-else>{{ detail.repo_url || '—' }}</template>
            </a-descriptions-item>
            <a-descriptions-item label="服务端口">{{ detail.service_port || '—' }}</a-descriptions-item>
            <a-descriptions-item label="CPU 配额">{{ detail.cpu_quota || '—' }}</a-descriptions-item>
            <a-descriptions-item label="MEM 配额">{{ detail.mem_quota || '—' }}</a-descriptions-item>
            <a-descriptions-item label="说明">{{ detail.description || '—' }}</a-descriptions-item>
            <a-descriptions-item label="创建时间">
              {{ detail.created_at ? new Date(detail.created_at).toLocaleString() : '—' }}
            </a-descriptions-item>
          </a-descriptions>

          <div class="detail-hosts-title">关联主机（{{ detail.hosts.length }}）</div>
          <a-empty v-if="!detail.hosts.length" description="暂无关联主机" />
          <a-table
            v-else
            bordered
            :columns="[
              { title: '主机名', dataIndex: 'hostname', key: 'hostname' },
              { title: 'IP 地址', dataIndex: 'ip', width: 130 },
              { title: '环境', dataIndex: 'environment', width: 80 },
            ]"
            :data-source="detail.hosts"
            row-key="id"
            size="small"
            :pagination="false"
          >
            <template #bodyCell="{ column, record }">
              <a v-if="column.key === 'hostname'" :href="`/cmdb/hosts?id=${record.id}&related=app`">{{ record.hostname }}</a>
            </template>
          </a-table>

          <div class="detail-hosts-title">关联工单模板（{{ detail.ticket_templates?.length || 0 }}）</div>
          <a-empty v-if="!detail.ticket_templates?.length" description="暂无关联工单模板" />
          <a-table
            v-else
            bordered
            :columns="[
              { title: '模板名称', dataIndex: 'name', key: 'name' },
              { title: '流程模板', dataIndex: 'process_template_name', key: 'process' },
              { title: '状态', key: 'status', width: 80 },
            ]"
            :data-source="detail.ticket_templates"
            row-key="id"
            size="small"
            :pagination="false"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'name'">
                <a v-if="canReadTemplates" :href="`/job/templates/tickets?id=${record.id}&related=app`">{{ record.name }}</a>
                <span v-else>{{ record.name }}</span>
              </template>
              <template v-else-if="column.key === 'process'">
                <a v-if="canReadTemplates && record.process_template_name" :href="`/job/templates/processes?id=${record.process_template_id}&related=app`">{{ record.process_template_name }}</a>
                <span v-else>{{ record.process_template_name || '—' }}</span>
              </template>
              <a-tag v-else-if="column.key === 'status'" :color="record.status === 'enabled' ? 'success' : 'default'">
                {{ record.status === 'enabled' ? '启用' : '停用' }}
              </a-tag>
            </template>
          </a-table>

          <div class="detail-hosts-title">关联数据库实例（{{ detail.database_instances?.length || 0 }}）</div>
          <a-empty v-if="!detail.database_instances?.length" description="暂无关联数据库实例" />
          <a-table
            v-else
            bordered
            :columns="[
              { title: '实例名称', dataIndex: 'name', key: 'name' },
              { title: '引擎', key: 'engine', width: 110 },
              { title: '状态', key: 'status', width: 80 },
            ]"
            :data-source="detail.database_instances"
            row-key="id"
            size="small"
            :pagination="false"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'name'">
                <a v-if="canReadDatabases" :href="`/database/instances?instance_id=${record.id}&related=app`">{{ record.name }}</a>
                <span v-else>{{ record.name }}</span>
              </template>
              <template v-else-if="column.key === 'engine'">{{ databaseEngineNames[record.engine as databaseApi.DatabaseEngine] }}</template>
              <a-tag v-else-if="column.key === 'status'" :color="record.enabled ? 'success' : 'default'">
                {{ record.enabled ? '启用' : '停用' }}
              </a-tag>
            </template>
          </a-table>
          <div class="detail-hosts-title">关联配置文件（{{ detail.config_files.length }}）</div>
          <a-empty v-if="!detail.config_files.length" description="暂无关联配置文件" />
          <a-table
            v-else
            bordered
            :columns="[
              { title: '配置文件', dataIndex: 'name', key: 'name', width: 145 },
              { title: '平台实例', dataIndex: 'platform_instance_name', width: 125 },
              { title: '远端定位', key: 'locator', width: 210 },
              { title: '状态', key: 'status', width: 90 },
            ]"
            :data-source="detail.config_files"
            row-key="id"
            size="small"
            :pagination="false"
            :scroll="{ x: 570 }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'name'">
                <a v-if="canReadConfigs" :href="`/application-configs?file_id=${record.id}&related=app`">{{ record.name }}</a>
                <span v-else>{{ record.name }}</span>
              </template>
              <span v-else-if="column.key === 'locator'" class="config-locator">{{ configLocatorText(record as cmdbApi.AppConfigFile) }}</span>
              <a-tag v-else-if="column.key === 'status'" :color="configStatus(record as cmdbApi.AppConfigFile).color">
                {{ configStatus(record as cmdbApi.AppConfigFile).text }}
              </a-tag>
            </template>
          </a-table>
        </template>
      </a-spin>
    </a-drawer>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 16px;
}
.kw {
  width: 220px;
}
.deploy-sel {
  width: 120px;
}
.toolbar-actions {
  margin-left: auto;
  display: flex;
  gap: 10px;
}
.form-row {
  display: flex;
  gap: 16px;
}
.form-col {
  flex: 1;
}
.detail-hosts-title {
  font-weight: 600;
  margin: 18px 0 10px;
}
.config-locator { overflow-wrap: anywhere; }
.form-steps {
  margin-bottom: 20px;
}
</style>
