// CMDB 主机 / 应用 API（04-API设计 §4）
import http, { request } from './http'
import type { PageResult } from './system'

export interface HostItem {
  id: number
  hostname: string
  ip: string
  project: 'mitrade' | 'tradingkey'
  public_ip: string | null
  ri: string | null
  host_series: string | null
  platform: string | null
  region: string | null
  os: string | null
  cpu_cores: number | null
  memory_gb: number | null
  disk_gb: number | null
  environment: string
  status: string
  ssh_port: number
  description: string | null
  created_at: string | null
  updated_at: string | null
}

export type AppProjectType = 'frontend' | 'backend'
export type AppBusinessLine = 'mitrade' | 'tradingkey'
export type AppServiceLevel = '核心服务' | '一般服务'
export type AppConfigMountType = 'nacos' | 'server_local' | 'gitlab'

export interface AppItem {
  id: number
  name: string
  description: string | null
  language: string | null
  deploy_type: string
  project_type: AppProjectType
  business_line: AppBusinessLine
  system_name: string | null
  service_level: AppServiceLevel
  ops_owner: string | null
  dev_owner: string | null
  repo_url: string | null
  config_mount_type: AppConfigMountType | null
  service_port: string | null
  cpu_quota: string | null
  mem_quota: string | null
  host_count: number
  // 关联主机 IP 清单（列表多行展示）
  host_ips: string[]
  created_at: string | null
}

/** 主机详情：附反查的关联应用 */
export interface HostDetail extends HostItem {
  apps: AppItem[]
  database_instances?: DatabaseInstanceSummary[]
}

export interface DatabaseInstanceSummary { id: number; name: string; engine: string; enabled: boolean }

export interface AppConfigFile {
  id: number
  name: string
  platform_instance_name: string
  provider: string
  locator: Record<string, string>
  status: string
  drift_status: string
}

/** 应用详情：附关联主机及配置文件元信息，不包含配置正文 */
export interface AppDetail extends AppItem {
  hosts: HostItem[]
  config_files: AppConfigFile[]
  database_instances?: DatabaseInstanceSummary[]
  ticket_templates: {
    id: number
    name: string
    status: 'enabled' | 'disabled'
    process_template_id: number
    process_template_name: string | null
  }[]
}

export interface HostQuery {
  page?: number
  page_size?: number
  keyword?: string
  host_id?: number
  name_only?: boolean
  platform?: string
  region?: string
  environment?: string
  status?: string
  sort_by?: 'hostname' | 'ip' | 'public_ip' | 'project' | 'ri' | 'host_series'
    | 'platform' | 'region' | 'os' | 'spec' | 'environment' | 'status' | 'ssh_port' | 'created_at'
  sort_order?: 'asc' | 'desc'
}

export interface HostForm {
  hostname: string
  ip: string
  project: 'mitrade' | 'tradingkey'
  public_ip?: string
  ri?: string
  host_series?: string
  platform?: string
  region?: string
  os?: string
  cpu_cores?: number | null
  memory_gb?: number | null
  disk_gb?: number | null
  environment: string
  status: string
  ssh_port: number
  description?: string
}

export interface ImportResult {
  success_count: number
  failed_rows: { row: number; reason: string }[]
}

// ---------- 主机 ----------

export function listHosts(params: HostQuery) {
  return request<PageResult<HostItem>>({ url: '/cmdb/hosts', method: 'get', params })
}

export function getHost(id: number) {
  return request<HostDetail>({ url: `/cmdb/hosts/${id}`, method: 'get' })
}

export function createHost(data: HostForm) {
  return request<{ id: number }>({ url: '/cmdb/hosts', method: 'post', data })
}

export function updateHost(id: number, data: HostForm) {
  return request<null>({ url: `/cmdb/hosts/${id}`, method: 'put', data })
}

export function deleteHost(id: number) {
  return request<null>({ url: `/cmdb/hosts/${id}`, method: 'delete' })
}

/** 平台/区域/主机系列自由文本自动补全 */
export function suggestHostField(field: 'platform' | 'region' | 'host_series', q?: string) {
  return request<{ items: string[] }>({
    url: '/cmdb/hosts/suggest',
    method: 'get',
    params: { field, q },
  })
}

/** Excel 导入（multipart）；upsert=存在（按 IP）即更新 */
export function importHosts(file: File, upsert: boolean) {
  const form = new FormData()
  form.append('file', file)
  return request<ImportResult>({
    url: '/cmdb/hosts/import',
    method: 'post',
    params: { upsert },
    data: form,
  })
}

/** blob 下载并触发浏览器保存（模板/导出共用） */
async function downloadXlsx(url: string, filename: string, params?: Record<string, unknown>) {
  const resp = await http.get(url, { params, responseType: 'blob' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(resp.data as Blob)
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}

export function downloadImportTemplate() {
  return downloadXlsx('/cmdb/hosts/import-template', '主机导入模板.xlsx')
}

/** 按当前筛选导出主机 */
export function exportHosts(params: Omit<HostQuery, 'page' | 'page_size'>) {
  return downloadXlsx('/cmdb/hosts/export', '主机列表.xlsx', params)
}

// ---------- 应用 ----------

export interface AppQuery {
  page?: number
  page_size?: number
  keyword?: string
  name_only?: boolean
  app_id?: number
  language?: string
  deploy_type?: string
  project_type?: AppProjectType
  business_line?: AppBusinessLine
  system_name?: string
  service_level?: AppServiceLevel
  sort_by?: 'name' | 'language' | 'deploy_type' | 'project_type' | 'host_count' | 'business_line'
    | 'system_name' | 'service_level' | 'ops_owner' | 'dev_owner' | 'service_port'
    | 'config_mount_type' | 'cpu_quota' | 'mem_quota' | 'description' | 'created_at'
  sort_order?: 'asc' | 'desc'
}

export function listApps(params: AppQuery) {
  return request<PageResult<AppItem>>({ url: '/cmdb/apps', method: 'get', params })
}

export function listAppSystems() {
  return request<{ items: string[] }>({ url: '/cmdb/apps/systems', method: 'get' })
}

/** 按当前筛选导出应用 */
export function exportApps(params: Omit<AppQuery, 'page' | 'page_size'>) {
  return downloadXlsx('/cmdb/apps/export', '应用列表.xlsx', params)
}

export function getApp(id: number) {
  return request<AppDetail>({ url: `/cmdb/apps/${id}`, method: 'get' })
}

export function createApp(data: {
  name: string
  description?: string
  language?: string
  deploy_type: string
  project_type: AppProjectType
  business_line: AppBusinessLine
  system_name?: string
  service_level: AppServiceLevel
  ops_owner?: string
  dev_owner?: string
  repo_url?: string
  config_mount_type?: AppConfigMountType
  service_port?: string
  cpu_quota?: string
  mem_quota?: string
  host_ids: number[]
  config_file_ids?: number[]
  ticket_template_ids?: number[]
  database_instance_ids?: number[]
}) {
  return request<{ id: number }>({ url: '/cmdb/apps', method: 'post', data })
}

export function updateApp(
  id: number,
  data: {
    name: string
    description?: string
    language?: string
    deploy_type: string
    project_type: AppProjectType
    business_line: AppBusinessLine
    system_name?: string
    service_level: AppServiceLevel
    ops_owner?: string
    dev_owner?: string
    repo_url?: string
    config_mount_type?: AppConfigMountType
    service_port?: string
    cpu_quota?: string
    mem_quota?: string
    host_ids: number[]
    config_file_ids?: number[]
    ticket_template_ids?: number[]
    database_instance_ids?: number[]
  },
) {
  return request<null>({ url: `/cmdb/apps/${id}`, method: 'put', data })
}

export function deleteApp(id: number) {
  return request<null>({ url: `/cmdb/apps/${id}`, method: 'delete' })
}
