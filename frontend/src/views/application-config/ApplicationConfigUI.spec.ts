// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount, shallowMount } from '@vue/test-utils'
import Antd, { message } from 'ant-design-vue'
import { createPinia } from 'pinia'
import { reactive } from 'vue'
import { EditorView } from 'codemirror'
import ConfigContentEditor from './ConfigContentEditor.vue'
import CodeEditor from '@/components/CodeEditor.vue'
import DriftCompareDrawer from './DriftCompareDrawer.vue'
import ApplicationConfigList from './ApplicationConfigList.vue'
import NewConfigDrawer from './NewConfigDrawer.vue'
import ApplicationConfigDetail from './ApplicationConfigDetail.vue'
import ConfigVersionCompare from './ConfigVersionCompare.vue'
import ConfigDiscoverPanel from './ConfigDiscoverPanel.vue'
import TodoList from '@/views/ticket/TodoList.vue'

const api = vi.hoisted(() => ({
  userId: 7,
  getConfigFile: vi.fn(), getDriftView: vi.fn(), listVersions: vi.fn(),
  importDrift: vi.fn(), publishVersion: vi.fn(), getConfigTask: vi.fn(),
  listConfigFiles: vi.fn(), searchConfigFiles: vi.fn(), listConfigImportTasks: vi.fn(), syncConfigFile: vi.fn(),
  listPlatformInstances: vi.fn(), listApprovalRoles: vi.fn(), listCmdbApplications: vi.fn(),
  listNacosNamespaces: vi.fn(), discoverConfigResources: vi.fn(), createConfigFile: vi.fn(),
  getDraft: vi.fn(), saveDraft: vi.fn(), discardDraft: vi.fn(), submitCandidate: vi.fn(),
  listConfigFileTasks: vi.fn(), getVersionContent: vi.fn(), getVersionComparison: vi.fn(),
  listConfigApprovalTodo: vi.fn(), getConfigApprovalContent: vi.fn(), readSecret: false,
  approveCandidate: vi.fn(), getApprovalPublishResult: vi.fn(),
}))
const permissionState = reactive({ configWrite: true })
vi.mock('@/api/applicationConfig', () => api)
vi.mock('@/stores/user', () => ({ useUserStore: () => ({ userInfo: { id: api.userId }, hasPerm: (perm: string) =>
  perm === 'config:read' || (perm === 'config:write' && permissionState.configWrite) || (perm === 'secret:read' && api.readSecret) }) }))
const routerActions = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => routerActions, useRoute: () => detailRoute }))
const detailRoute = reactive({ name: 'application-config-edit', params: { id: '2' },
  path: '/application-configs', query: {} as Record<string, string> })

const file = (id: number) => ({
  id, name: `test-${id}.yaml`, description: null, platform_instance_id: 1,
  platform_instance_name: 'nacos', provider: 'nacos', locator: { group: 'DEFAULT_GROUP', data_id: `test-${id}.yaml` },
  content_format: 'yaml', approval_role_id: 1, approval_role_name: '管理员', application_ids: [], application_count: 0,
  current_version_id: 6, current_version_no: 6, current_snapshot_id: 1, latest_snapshot_id: 1,
  status: 'active', drift_status: 'drifted', last_synced_at: null, last_sync_error: null, created_at: null, updated_at: null,
})
const drift = { drift_status: 'drifted', latest_snapshot_id: 1, baseline_version_id: 6,
  baseline_content: 'key: internal', external_exists: true, external_content: 'key: external' }
const task = (id: number, fileId: number, status: string) => ({
  id, kind: 'sync', config_file_id: fileId, config_version_id: null, status, total_count: 1,
  success_count: 0, skipped_count: 0, failed_count: 0, last_error: null, created_at: null, finished_at: null,
})

config.global.plugins = [Antd, createPinia()]
class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', TestResizeObserver)
const getComputedStyle = window.getComputedStyle.bind(window)
window.getComputedStyle = ((element: Element) => getComputedStyle(element)) as typeof window.getComputedStyle
Range.prototype.getClientRects = () => [new DOMRect(0, 0, 0, 0)] as unknown as DOMRectList
Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0)
window.matchMedia = vi.fn().mockImplementation((media: string) => ({
  matches: false, media, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
  addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  api.userId = 7
  permissionState.configWrite = true
  detailRoute.name = 'application-config-edit'
  detailRoute.params.id = '2'
  detailRoute.query = {}
  api.readSecret = false
  api.getConfigFile.mockResolvedValue(file(2))
  api.getDriftView.mockResolvedValue(drift)
  api.listVersions.mockResolvedValue({ items: [{ id: 6, version_no: 6, status: 'published' }] })
  api.listConfigFiles.mockResolvedValue({ items: [file(1), file(2)], total: 2 })
  api.searchConfigFiles.mockResolvedValue({ items: [file(2)], total: 1 })
  api.listConfigImportTasks.mockResolvedValue({ items: [] })
  api.listPlatformInstances.mockResolvedValue({ items: [
    { id: 1, name: 'nacos-a', provider: 'nacos', enabled: true },
    { id: 2, name: 'nacos-b', provider: 'nacos', enabled: true },
  ] })
  api.listApprovalRoles.mockResolvedValue({ items: [{ id: 3, name: '审批角色' }] })
  api.listCmdbApplications.mockResolvedValue({ items: [] })
  api.listConfigFileTasks.mockResolvedValue({ items: [] })
  api.getVersionContent.mockResolvedValue({ content: '# 正式版本\nkey: published\n' })
  api.getVersionComparison.mockResolvedValue({ version_id: 6, version_no: 6, content_format: 'yaml',
    content: '# 新注释\nkey: updated\n', base_version_id: 4, base_version_no: 4,
    base_content: '# 旧注释\nkey: old\n', has_changes: true })
  api.listConfigApprovalTodo.mockResolvedValue({ items: [{ version_id: 6, file_id: 2, file_name: 'test-2.yaml',
    version_no: 6, approval_role_name: '审批角色', submitter_name: '提交人', submitted_at: '2026-10-09T10:00:00' }], total: 1 })
  api.getConfigApprovalContent.mockImplementation(() => api.getVersionComparison())
  api.getDraft.mockResolvedValue({ id: null, content: '# 正式版本\nkey: published\n', base_version_id: 6, base_snapshot_id: 1 })
  api.saveDraft.mockResolvedValue(null)
  api.discardDraft.mockResolvedValue(null)
  api.submitCandidate.mockResolvedValue({ id: 7 })
  api.listNacosNamespaces.mockResolvedValue({ items: [
    { id: '', name: 'public' }, { id: 'stage-id', name: 'stage' },
  ] })
  api.discoverConfigResources.mockResolvedValue({ items: [
    { locator: { namespace: 'stage-id', group: 'PAYMENT', data_id: 'a.yaml' }, display_name: 'a.yaml', revision: null },
    { locator: { namespace: 'stage-id', group: 'PAYMENT', data_id: 'b.yaml' }, display_name: 'b.yaml', revision: null },
    { locator: { namespace: 'stage-id', group: 'ORDERS', data_id: 'c.yaml' }, display_name: 'c.yaml', revision: null },
  ] })
})
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

describe('编辑页草稿恢复', () => {
  function mountDetail() {
    return mount(ApplicationConfigDetail, { attachTo: document.body,
      global: { stubs: { DriftCompareDrawer: true } } })
  }
  async function clickButton(wrapper: ReturnType<typeof mountDetail>, text: string) {
    await wrapper.findAll('button').find(button => button.text().includes(text))!.trigger('click')
    await flushPromises()
  }

  it('编辑页加载罩从读取文件持续到恢复已保存草稿', async () => {
    let resolveFile!: (value: ReturnType<typeof file>) => void
    let resolveDraft!: (value: unknown) => void
    api.getConfigFile.mockImplementationOnce(() => new Promise(resolve => { resolveFile = resolve }))
    api.getDraft.mockImplementationOnce(() => new Promise(resolve => { resolveDraft = resolve }))
    const wrapper = mountDetail()
    await flushPromises()
    expect(wrapper.find('.ant-spin-spinning').isVisible()).toBe(true)
    expect(wrapper.find('.op-hero-title').exists()).toBe(false)

    resolveFile(file(2))
    await flushPromises()
    expect(api.getDraft).toHaveBeenCalledWith(2)
    expect(wrapper.find('.ant-spin-spinning').isVisible()).toBe(true)

    resolveDraft({ id: 9, content: 'key: saved', base_version_id: 6, base_snapshot_id: 1 })
    await flushPromises()
    expect(wrapper.find('.ant-spin-spinning').exists()).toBe(false)
    expect(wrapper.get('.op-hero-title').text()).toBe('test-2.yaml')
    expect(wrapper.getComponent(ConfigContentEditor).props('modelValue')).toBe('key: saved')
    wrapper.unmount()
  })

  it('切换配置文件重新显示加载罩，读取失败后关闭', async () => {
    let rejectFile!: (error: Error) => void
    const errors: unknown[] = []
    api.getConfigFile.mockResolvedValueOnce(file(2))
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectFile = reject }))
    const wrapper = mount(ApplicationConfigDetail, { attachTo: document.body,
      global: { stubs: { DriftCompareDrawer: true }, config: { errorHandler: error => errors.push(error) } } })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.find('.ant-spin-spinning').exists()).toBe(false))
    detailRoute.params.id = '3'
    await vi.waitFor(() => expect(wrapper.find('.ant-spin-spinning').isVisible()).toBe(true))
    expect(api.getConfigFile).toHaveBeenLastCalledWith(3)
    expect(wrapper.text()).not.toContain('test-2.yaml')
    rejectFile(new Error('read failed'))
    await vi.waitFor(() => expect(wrapper.find('.ant-spin-spinning').exists()).toBe(false))
    expect(wrapper.text()).not.toContain('test-2.yaml')
    expect(errors).toHaveLength(0)
    wrapper.unmount()
  })

  it.each([
    ['保存草稿', '提交审批', 'saveDraft'],
    ['提交审批', '保存草稿', 'submitCandidate'],
  ])('点击%s时只有该按钮显示加载动画', async (action, other, method) => {
    api.getDraft.mockResolvedValue({ id: 9, content: 'key: draft', base_version_id: 6, base_snapshot_id: 1 })
    let finish!: (value: unknown) => void
    api[method as 'saveDraft' | 'submitCandidate'].mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mountDetail()
    await flushPromises()
    const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('.draft-actions button')]
      .find(item => item.textContent?.includes(text))!
    button(action).click()
    await flushPromises()
    expect(button(action).classList.contains('ant-btn-loading')).toBe(true)
    expect(button(other).classList.contains('ant-btn-loading')).toBe(false)
    finish(method === 'saveDraft' ? null : { id: 7 })
    await flushPromises()
    expect(button(action).classList.contains('ant-btn-loading')).toBe(false)
    wrapper.unmount()
  })

  it('重试发布从请求发起到任务结束保持加载，失败后可再次点击', async () => {
    api.getConfigFile.mockResolvedValue({ ...file(2), drift_status: 'clean' })
    api.listVersions.mockResolvedValue({ items: [{ id: 6, version_no: 6, status: 'approved' }] })
    api.listConfigFileTasks.mockResolvedValue({ items: [{ ...task(11, 2, 'failed'), kind: 'publish', config_version_id: 6 }] })
    let resolvePublish!: (value: unknown) => void
    let resolveTask!: (value: unknown) => void
    api.publishVersion.mockImplementation(() => new Promise((resolve) => { resolvePublish = resolve }))
    api.getConfigTask.mockImplementation(() => new Promise((resolve) => { resolveTask = resolve }))
    const wrapper = mountDetail()
    await flushPromises()
    await wrapper.find('[role="tab"][id$="-versions"]').trigger('click')
    const retry = () => wrapper.findAll('button').find(button => button.text().includes('重试发布'))!
    await retry().trigger('click')
    expect(retry().classes()).toContain('ant-btn-loading')
    expect(retry().attributes('disabled')).toBeDefined()
    resolvePublish({ ...task(12, 2, 'queued'), kind: 'publish', config_version_id: 6 })
    await flushPromises()
    expect(retry().classes()).toContain('ant-btn-loading')
    api.listVersions.mockResolvedValue({ items: [{ id: 6, version_no: 6, status: 'publishing' }] })
    await (wrapper.vm as unknown as { load: () => Promise<void> }).load()
    await flushPromises()
    expect(retry()).toBeDefined()
    expect(retry().classes()).toContain('ant-btn-loading')
    api.listVersions.mockResolvedValue({ items: [{ id: 6, version_no: 6, status: 'approved' }] })
    resolveTask({ ...task(12, 2, 'failed'), kind: 'publish', config_version_id: 6, last_error: '远端拒绝' })
    await flushPromises()
    expect(retry().classes()).not.toContain('ant-btn-loading')
    expect(retry().attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('版本记录展示名称、三项时间、审批人和失败原因', async () => {
    api.getConfigFile.mockResolvedValue({ ...file(2), last_synced_at: '2026-10-10T16:03:00' })
    api.listConfigFiles.mockResolvedValue({ items: [{ ...file(2), last_synced_at: '2026-10-10T16:03:00' }], total: 1 })
    api.listVersions.mockResolvedValue({ items: [{ id: 6, version_no: 6, status: 'approved', source: 'opspilot_publish',
      approval_role_id: 1, submitted_by: 1, approval_role_name: '生产审批', submitter_name: '张三', approver_name: '李四',
      submitted_at: '2026-10-10T13:00:00', approved_at: '2026-10-10T14:00:00', completed_at: '2026-10-10T15:02:00',
      failure_reason: '远端拒绝' }] })
    const wrapper = mountDetail()
    await flushPromises()
    await wrapper.find('[role="tab"][id$="-versions"]').trigger('click')
    const table = wrapper.find('.ant-table')
    for (const title of ['审批角色', '提交人', '提交时间', '审批时间', '完成时间', '审批人', '失败原因']) expect(table.text()).toContain(title)
    for (const text of ['生产审批', '张三', '李四', '远端拒绝']) expect(table.text()).toContain(text)
    expect(table.text()).not.toContain('角色 ID')
    for (const time of ['13:00:00', '14:00:00', '15:02:00']) expect(table.text()).toContain(time)
    expect(wrapper.text()).toContain('16:03:00')
    expect(wrapper.text()).not.toMatch(/\b(?:AM|PM)\b/)
    wrapper.unmount()
    const list = mount(ApplicationConfigList)
    await flushPromises()
    expect(list.find('.ant-table').text()).toContain('16:03:00')
    expect(list.find('.ant-table').text()).not.toMatch(/\b(?:AM|PM)\b/)
    list.unmount()
  })

  it('版本记录查看显示旧正式版本和所选版本的只读差异', async () => {
    const wrapper = mountDetail()
    await flushPromises()
    await wrapper.find('[role="tab"][id$="-versions"]').trigger('click')
    await wrapper.find('.ant-table button').trigger('click')
    await flushPromises()
    expect(api.getVersionComparison).toHaveBeenCalledWith(2, 6)
    const dialog = document.querySelector('.ant-modal-body')!
    expect(dialog.textContent).toContain('旧正式版本 v4')
    expect(dialog.textContent).toContain('当前查看版本 v6')
    expect(dialog.textContent).toContain('# 旧注释')
    expect(dialog.textContent).toContain('# 新注释')
    expect(dialog.querySelectorAll('.cm-mergeView').length).toBe(1)
    expect(dialog.querySelector('[contenteditable="true"]')).toBeNull()
    wrapper.unmount()
  })

  it('重新进入编辑页自动展示已保存草稿和未发布提示', async () => {
    api.getDraft.mockResolvedValue({ id: 9, content: '# 保存的注释\nkey: draft\n', base_version_id: 6, base_snapshot_id: 1 })
    const wrapper = mountDetail()
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('# 保存的注释\nkey: draft\n')
    expect(wrapper.text()).toContain('已保存草稿')
    expect(wrapper.text()).toContain('尚未发布')
    wrapper.unmount()
  })

  it('保存后持续提示未发布，再次进入仍显示保存正文', async () => {
    const wrapper = mountDetail()
    await flushPromises()
    await clickButton(wrapper, '编辑草稿')
    wrapper.findComponent(ConfigContentEditor).vm.$emit('update:modelValue', '# 新注释\nkey: modified\n')
    await flushPromises()
    expect(wrapper.text()).toContain('尚未保存')
    await clickButton(wrapper, '保存草稿')
    expect(wrapper.text()).toContain('已保存草稿')
    expect(wrapper.text()).not.toContain('尚未保存')
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('# 新注释\nkey: modified\n')
    api.getDraft.mockResolvedValue({ id: 9, content: '# 新注释\nkey: modified\n', base_version_id: 6, base_snapshot_id: 1 })
    wrapper.unmount()
    const reopened = mountDetail()
    await flushPromises()
    expect(reopened.findComponent(ConfigContentEditor).props('modelValue')).toBe('# 新注释\nkey: modified\n')
    reopened.unmount()
  })

  it('没有保存草稿时展示正式版本，手动打开草稿不显示已保存提示', async () => {
    const wrapper = mountDetail()
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('readonly')).toBe(true)
    expect(wrapper.text()).not.toContain('已保存草稿')
    await clickButton(wrapper, '编辑草稿')
    expect(wrapper.text()).not.toContain('已保存草稿')
    wrapper.unmount()
  })

  it('丢弃已保存草稿后恢复正式内容并清除提示', async () => {
    api.getDraft.mockResolvedValue({ id: 9, content: 'key: draft', base_version_id: 6, base_snapshot_id: 1 })
    const wrapper = mountDetail()
    await flushPromises()
    wrapper.findAllComponents({ name: 'APopconfirm' }).find(item => item.props('title') === '确认丢弃草稿？')!.vm.$emit('confirm')
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('# 正式版本\nkey: published\n')
    expect(wrapper.text()).not.toContain('已保存草稿')
    wrapper.unmount()
  })

  it('TEXT 无敏感信息读取权限时恢复草稿状态但不回填正文', async () => {
    api.getConfigFile.mockResolvedValue({ ...file(2), content_format: 'text' })
    api.getDraft.mockResolvedValue({ id: 9, content: '******', base_version_id: 6, base_snapshot_id: 1 })
    const wrapper = mountDetail()
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('')
    expect(wrapper.text()).toContain('已保存草稿')
    wrapper.unmount()
  })

  it('只有读取权限时编辑地址仍展示正式版本，不提供草稿编辑操作', async () => {
    permissionState.configWrite = false
    api.getDraft.mockResolvedValue({ id: 9, content: 'key: draft', base_version_id: 6, base_snapshot_id: 1 })
    const wrapper = mountDetail()
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('# 正式版本\nkey: published\n')
    expect(wrapper.findComponent(ConfigContentEditor).props('readonly')).toBe(true)
    expect(wrapper.text()).not.toContain('保存草稿')
    wrapper.unmount()
  })

  it('同一编辑地址获得写权限后恢复草稿，失去写权限后显示正式版本', async () => {
    permissionState.configWrite = false
    api.getDraft.mockResolvedValue({ id: 9, content: 'key: draft', base_version_id: 6, base_snapshot_id: 1 })
    const wrapper = mountDetail()
    await flushPromises()
    permissionState.configWrite = true
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('key: draft')
    permissionState.configWrite = false
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('# 正式版本\nkey: published\n')
    wrapper.unmount()
  })

  it('编辑信息刷新页面不会覆盖尚未保存的草稿输入', async () => {
    api.getDraft.mockResolvedValue({ id: 9, content: 'key: draft', base_version_id: 6, base_snapshot_id: 1 })
    const wrapper = mountDetail()
    await flushPromises()
    wrapper.findComponent(ConfigContentEditor).vm.$emit('update:modelValue', 'key: unsaved')
    // 漂移处理完成会刷新元信息，当前编辑缓冲仍应保留。
    wrapper.findComponent({ name: 'DriftCompareDrawer' }).vm.$emit('resolved')
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('key: unsaved')
    expect(wrapper.text()).toContain('尚未保存')
    wrapper.unmount()
  })

  it('提交审批后清除草稿提示并展示候选版本', async () => {
    api.getDraft.mockResolvedValue({ id: 9, content: 'key: draft', base_version_id: 6, base_snapshot_id: 1 })
    const wrapper = mountDetail()
    await flushPromises()
    api.getDraft.mockResolvedValue({ id: null, content: '# 正式版本\nkey: published\n', base_version_id: 6, base_snapshot_id: 1 })
    api.listVersions.mockResolvedValue({ items: [{ id: 6, version_no: 6, status: 'published' },
      { id: 7, version_no: 7, status: 'pending_approval', source: 'opspilot_publish' }] })
    await clickButton(wrapper, '提交审批')
    expect(wrapper.text()).not.toContain('已保存草稿')
    expect(wrapper.text()).toContain('待审批')
    wrapper.unmount()
  })

  it('保存失败时保留未保存提示，不误报草稿已保存', async () => {
    const errors: unknown[] = []
    const wrapper = mount(ApplicationConfigDetail, { attachTo: document.body,
      global: { stubs: { DriftCompareDrawer: true }, config: { errorHandler: error => errors.push(error) } } })
    await flushPromises()
    await clickButton(wrapper, '编辑草稿')
    wrapper.findComponent(ConfigContentEditor).vm.$emit('update:modelValue', 'key: unsaved')
    api.saveDraft.mockRejectedValueOnce(new Error('save failed'))
    await clickButton(wrapper, '保存草稿')
    expect(errors).toHaveLength(1)
    expect(wrapper.text()).toContain('尚未保存')
    expect(wrapper.text()).not.toContain('已保存草稿')
    wrapper.unmount()
  })

  it('草稿请求返回前失去写权限，不回填草稿或暴露编辑操作', async () => {
    let resolveDraft!: (draft: unknown) => void
    api.getDraft.mockImplementationOnce(() => new Promise(resolve => { resolveDraft = resolve }))
    const wrapper = mountDetail()
    await flushPromises()
    permissionState.configWrite = false
    await flushPromises()
    resolveDraft({ id: 9, content: 'key: draft', base_version_id: 6, base_snapshot_id: 1 })
    await flushPromises()
    expect(wrapper.findComponent(ConfigContentEditor).props('readonly')).toBe(true)
    expect(wrapper.findComponent(ConfigContentEditor).props('modelValue')).toBe('# 正式版本\nkey: published\n')
    expect(wrapper.text()).not.toContain('保存草稿')
    wrapper.unmount()
  })
})

describe('版本差异与审批预览', () => {
  async function openApproval() {
    const wrapper = shallowMount(TodoList)
    await flushPromises()
    ;(wrapper.vm as unknown as { selectedConfig: { file_id: number; version_id: number } }).selectedConfig = {
      file_id: 2, version_id: 6,
    }
    return wrapper
  }

  it('审批后等待发布任务完成才提示成功', async () => {
    const success = vi.spyOn(message, 'success')
    api.approveCandidate.mockResolvedValue({ id: 6, status: 'approved' })
    api.getApprovalPublishResult.mockResolvedValueOnce({ status: 'queued', last_error: null })
      .mockResolvedValueOnce({ status: 'success', last_error: null })
    const wrapper = await openApproval()
    vi.useFakeTimers()
    await (wrapper.vm as unknown as { decideConfig: (approved: boolean) => Promise<void> }).decideConfig(true)
    await flushPromises()
    expect(success).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1500)
    expect(success).toHaveBeenCalledWith(expect.stringContaining('发布成功'))
    wrapper.unmount()
    success.mockRestore()
  })

  it('审批后的发布任务失败时提示失败原因', async () => {
    const warning = vi.spyOn(message, 'warning')
    const success = vi.spyOn(message, 'success')
    api.approveCandidate.mockResolvedValue({ id: 6, status: 'approved' })
    api.getApprovalPublishResult.mockResolvedValue({ status: 'failed', last_error: '远端回读不一致' })
    const wrapper = await openApproval()
    await (wrapper.vm as unknown as { decideConfig: (approved: boolean) => Promise<void> }).decideConfig(true)
    await flushPromises()
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('远端回读不一致'))
    expect(success).not.toHaveBeenCalled()
    wrapper.unmount()
    warning.mockRestore()
    success.mockRestore()
  })

  it('发布结果请求异常时提示未确认，不误报成功', async () => {
    const warning = vi.spyOn(message, 'warning')
    const success = vi.spyOn(message, 'success')
    api.approveCandidate.mockResolvedValue({ id: 6, status: 'approved' })
    const wrapper = await openApproval()
    vi.useFakeTimers()
    api.getApprovalPublishResult.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 181_000)
      throw new Error('offline')
    })
    await (wrapper.vm as unknown as { decideConfig: (approved: boolean) => Promise<void> }).decideConfig(true)
    await vi.advanceTimersByTimeAsync(1500)
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('发布结果暂未确认'))
    expect(success).not.toHaveBeenCalled()
    wrapper.unmount()
    warning.mockRestore()
    success.mockRestore()
  })

  it('发布任务等待超时后提示未确认，不误报成功', async () => {
    const warning = vi.spyOn(message, 'warning')
    const success = vi.spyOn(message, 'success')
    api.approveCandidate.mockResolvedValue({ id: 6, status: 'approved' })
    const wrapper = await openApproval()
    vi.useFakeTimers()
    api.getApprovalPublishResult.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 181_000)
      return { status: 'queued', last_error: null }
    })
    await (wrapper.vm as unknown as { decideConfig: (approved: boolean) => Promise<void> }).decideConfig(true)
    await vi.advanceTimersByTimeAsync(1500)
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('发布结果暂未确认'))
    expect(success).not.toHaveBeenCalled()
    wrapper.unmount()
    warning.mockRestore()
    success.mockRestore()
  })

  it('审批详情直接使用授权响应的双方正文，不借用历史读取权限', async () => {
    const wrapper = mount(TodoList, { attachTo: document.body, global: { stubs: { TicketDetailDrawer: true } } })
    await flushPromises()
    await wrapper.find('.ant-table button').trigger('click')
    await flushPromises()
    expect(api.getConfigApprovalContent).toHaveBeenCalledWith(6)
    const drawer = document.querySelector('.ant-drawer-body')!
    expect(drawer.textContent).toContain('旧正式版本 v4')
    expect(drawer.textContent).toContain('# 旧注释')
    expect(drawer.textContent).toContain('# 新注释')
    expect(drawer.querySelector('[contenteditable="true"]')).toBeNull()
    wrapper.unmount()
  })

  it('首版显示空基准，纯敏感差异不能误报无变更', async () => {
    const comparison = { version_id: 1, version_no: 1, content_format: 'yaml' as const, content: 'password: masked\n',
      base_version_id: null, base_version_no: null, base_content: '', has_changes: true }
    const wrapper = mount(ConfigVersionCompare, { props: { comparison } })
    expect(wrapper.text()).toContain('空内容（无旧正式版本）')
    await wrapper.setProps({ comparison: { ...comparison, base_version_id: 2, base_version_no: 2, base_content: comparison.content } })
    expect(wrapper.text()).toContain('当前权限无法查看具体变化')
    expect(wrapper.text()).not.toContain('无变更')
    await wrapper.setProps({ comparison: { ...comparison, base_content: comparison.content, has_changes: false } })
    expect(wrapper.text()).toContain('无变更')
    wrapper.unmount()
  })
})

describe('漂移确认', () => {
  it('注释漂移高亮双方差异，选择导入后按覆盖预览重新比较', async () => {
    api.getDriftView.mockResolvedValue({ ...drift,
      baseline_content: '# test1\nkey: same\n', external_content: '# test3\nkey: same\n' })
    const wrapper = mount(DriftCompareDrawer, { props: { open: true, fileId: 2, canWrite: true }, attachTo: document.body })
    await flushPromises()
    const modal = document.querySelector('.ant-modal-body')!
    expect(modal.querySelector('.cm-merge-a .cm-changedText')?.textContent).toContain('1')
    expect(modal.querySelector('.cm-merge-b .cm-changedText')?.textContent).toContain('3')
    expect(modal.querySelector('[contenteditable="true"]')).toBeNull()
    ;(modal.querySelector('button[aria-label="导入外部内容为新版本"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(modal.querySelectorAll('.cm-changedLine')).toHaveLength(0)
    expect(modal.querySelector('.cm-merge-a .cm-content')?.textContent).toContain('# test3')
    expect(modal.querySelector('.cm-merge-b .cm-content')?.textContent).toContain('# test3')
    expect(api.importDrift).not.toHaveBeenCalled()
    expect(api.publishVersion).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('切换版本重新高亮，重新发布方向只预览所选版本', async () => {
    const wrapper = mount(DriftCompareDrawer, { props: { open: true, fileId: 2, canWrite: true }, attachTo: document.body })
    await flushPromises()
    api.getDriftView.mockResolvedValue({ ...drift, baseline_version_id: 4, baseline_content: 'key: previous\n' })
    wrapper.findComponent({ name: 'ASelect' }).vm.$emit('change', 4)
    await flushPromises()
    const modal = document.querySelector('.ant-modal-body')!
    expect(modal.querySelector('.cm-merge-a .cm-content')?.textContent).toContain('key: previous')
    expect(modal.querySelectorAll('.cm-changedLine').length).toBeGreaterThan(0)
    ;(modal.querySelector('button[aria-label="重新发布 OpsPilot 版本"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(modal.querySelectorAll('.cm-changedLine')).toHaveLength(0)
    expect(modal.querySelector('.cm-merge-b .cm-content')?.textContent).toContain('key: previous')
    expect(api.publishVersion).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('远端缺失时显示说明并高亮本地内容，保留重新发布预览', async () => {
    api.getDriftView.mockResolvedValue({ ...drift, drift_status: 'remote_missing', external_exists: false, external_content: null })
    const wrapper = mount(DriftCompareDrawer, { props: { open: true, fileId: 2, canWrite: true }, attachTo: document.body })
    await flushPromises()
    const modal = document.querySelector('.ant-modal-body')!
    expect(modal.textContent).toContain('远端缺失')
    expect(modal.querySelectorAll('.cm-merge-a .cm-changedLine').length).toBeGreaterThan(0)
    expect((modal.querySelector('button[aria-label="导入外部内容为新版本"]') as HTMLButtonElement).disabled).toBe(true)
    ;(modal.querySelector('button[aria-label="重新发布 OpsPilot 版本"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(modal.querySelector('.cm-merge-b .cm-content')?.textContent).toContain('key: internal')
    wrapper.unmount()
  })

  it('导入成功后关闭弹窗并通知刷新', async () => {
    api.importDrift.mockResolvedValue({})
    const wrapper = mount(DriftCompareDrawer, { props: { open: true, fileId: 2, canWrite: true }, attachTo: document.body })
    await flushPromises()
    ;(document.querySelector('button[aria-label="导入外部内容为新版本"]') as HTMLButtonElement).click()
    await flushPromises()
    ;(document.querySelector('.ant-modal-footer .ant-btn-primary') as HTMLButtonElement).click()
    await flushPromises()
    expect(wrapper.emitted('resolved')).toHaveLength(1)
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    wrapper.unmount()
  })

  it('重新发布失败时保留弹窗以展示错误', async () => {
    api.publishVersion.mockResolvedValue(task(10, 2, 'failed'))
    const wrapper = mount(DriftCompareDrawer, { props: { open: true, fileId: 2, canWrite: true }, attachTo: document.body })
    await flushPromises()
    ;(document.querySelector('button[aria-label="重新发布 OpsPilot 版本"]') as HTMLButtonElement).click()
    await flushPromises()
    ;(document.querySelector('.ant-modal-footer .ant-btn-primary') as HTMLButtonElement).click()
    await flushPromises()
    expect(wrapper.emitted('update:open')).toBeUndefined()
    wrapper.unmount()
  })

  it('重新发布任务成功后关闭弹窗', async () => {
    api.publishVersion.mockResolvedValue(task(10, 2, 'success'))
    const wrapper = mount(DriftCompareDrawer, { props: { open: true, fileId: 2, canWrite: true }, attachTo: document.body })
    await flushPromises()
    ;(document.querySelector('button[aria-label="重新发布 OpsPilot 版本"]') as HTMLButtonElement).click()
    await flushPromises()
    ;(document.querySelector('.ant-modal-footer .ant-btn-primary') as HTMLButtonElement).click()
    await flushPromises()
    expect(wrapper.emitted('resolved')).toHaveLength(1)
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    wrapper.unmount()
  })
})

describe('列表同步', () => {
  it('高级搜索按回车查询正文并组合其他条件，折叠保留结果和输入', async () => {
    sessionStorage.setItem('opspilot:app-config-list:7', JSON.stringify({
      page: 3, page_size: 20, keyword: 'test', status: 'drifted',
    }))
    const wrapper = mount(ApplicationConfigList, {
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    vi.useFakeTimers()
    try {
      const toggle = wrapper.get('button[aria-controls="config-advanced-search"]')
      expect(toggle.text()).toContain('高级搜索')
      expect(toggle.attributes('aria-expanded')).toBe('false')
      const collapsedIcon = toggle.find('[data-icon="down"]').exists()
      expect(wrapper.find('input[aria-label="搜索配置项"]').exists()).toBe(false)
      await toggle.trigger('click')
      expect(toggle.attributes('aria-expanded')).toBe('true')
      const expandedIcon = toggle.find('[data-icon="up"]').exists()
      const input = wrapper.get('input[aria-label="搜索配置项"]')
      await input.trigger('compositionstart')
      await input.setValue('配')
      await input.trigger('keydown', { key: 'Enter', keyCode: 13, isComposing: true })
      await vi.advanceTimersByTimeAsync(300)
      expect(api.searchConfigFiles).not.toHaveBeenCalled()
      await input.trigger('compositionend')
      await input.setValue(' FeatureFlag ')
      await vi.advanceTimersByTimeAsync(350)
      expect(api.searchConfigFiles).not.toHaveBeenCalled()
      await input.trigger('keydown', { key: 'Enter', keyCode: 13 })
      await vi.advanceTimersByTimeAsync(0)
      expect(api.searchConfigFiles).toHaveBeenCalledTimes(1)
      expect(api.searchConfigFiles).toHaveBeenCalledWith(expect.objectContaining({
        content_keyword: 'FeatureFlag', keyword: 'test', status: 'drifted', page: 1,
      }))
      expect(wrapper.get('.ant-table-tbody').text()).toContain('test-2.yaml')
      expect(wrapper.get('.ant-table-tbody').text()).not.toContain('test-1.yaml')

      wrapper.findComponent({ name: 'ATable' }).vm.$emit('change', { current: 2, pageSize: 20 }, {}, {})
      expect(api.searchConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ content_keyword: 'FeatureFlag', page: 2 }))
      const cached = sessionStorage.getItem('opspilot:app-config-list:7')!
      expect(cached).not.toContain('FeatureFlag')
      expect(JSON.parse(cached).page).not.toBe(2)

      await input.setValue('新草稿')
      await toggle.trigger('click')
      expect(toggle.attributes('aria-expanded')).toBe('false')
      expect(wrapper.find('input[aria-label="搜索配置项"]').exists()).toBe(false)
      expect(wrapper.get('.ant-table-tbody').text()).toContain('test-2.yaml')
      expect(api.listConfigFiles).toHaveBeenCalledTimes(1)
      expect(api.searchConfigFiles).toHaveBeenCalledTimes(2)

      await toggle.trigger('click')
      const reopened = wrapper.get('input[aria-label="搜索配置项"]')
      expect(reopened.element).toHaveProperty('value', '新草稿')
      expect(collapsedIcon).toBe(true)
      expect(expandedIcon).toBe(true)
      await reopened.setValue(' ')
      expect(api.listConfigFiles).toHaveBeenCalledTimes(1)
      await reopened.trigger('keydown', { key: 'Enter', keyCode: 13 })
      expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'test', status: 'drifted', page: 1 }))
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('高级搜索点击清空立即恢复普通列表，忽略迟到的正文搜索结果', async () => {
    let finish!: (value: { items: ReturnType<typeof file>[]; total: number }) => void
    api.searchConfigFiles.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mount(ApplicationConfigList, {
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    await wrapper.get('button[aria-controls="config-advanced-search"]').trigger('click')
    const input = wrapper.get('input[aria-label="搜索配置项"]')
    await input.setValue('旧条件')
    await input.trigger('keydown', { key: 'Enter', keyCode: 13 })
    expect(api.searchConfigFiles).toHaveBeenCalledTimes(1)

    await wrapper.get('#config-advanced-search .ant-input-clear-icon').trigger('click')
    await flushPromises()
    expect(input.element).toHaveProperty('value', '')
    expect(api.listConfigFiles).toHaveBeenCalledTimes(2)
    finish({ items: [file(3)], total: 1 })
    await flushPromises()
    expect(wrapper.get('.ant-table-tbody').text()).toContain('test-1.yaml')
    expect(wrapper.get('.ant-table-tbody').text()).not.toContain('test-3.yaml')
    wrapper.unmount()
  })

  it('高级搜索失败时清空结果，回车可重试同一关键词', async () => {
    api.searchConfigFiles.mockRejectedValueOnce(new Error('搜索失败'))
    const wrapper = mount(ApplicationConfigList, {
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    await wrapper.get('button[aria-controls="config-advanced-search"]').trigger('click')
    const input = wrapper.get('input[aria-label="搜索配置项"]')
    await input.setValue('FeatureFlag')
    await input.trigger('keydown', { key: 'Enter', keyCode: 13 })
    await flushPromises()
    expect(wrapper.get('.ant-table-tbody').text()).not.toContain('test-1.yaml')
    await input.trigger('keydown', { key: 'Enter', keyCode: 13 })
    await flushPromises()
    expect(api.searchConfigFiles).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.ant-table-tbody').text()).toContain('test-2.yaml')
    wrapper.unmount()
  })

  it('配置文件名进入编辑地址且列表不显示查看操作', async () => {
    const wrapper = mount(ApplicationConfigList, { attachTo: document.body,
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    expect(wrapper.find('.ant-table-tbody').text()).not.toContain('查看')
    await wrapper.find('.file-name').trigger('click')
    expect(routerActions.push).toHaveBeenCalledWith('/application-configs/1/edit')
    wrapper.unmount()
  })

  it('只有读取权限时文件名仍可进入编辑地址且不显示空操作列', async () => {
    permissionState.configWrite = false
    const wrapper = mount(ApplicationConfigList, { attachTo: document.body,
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    expect(wrapper.find('.ant-table-thead').text()).not.toContain('操作')
    await wrapper.find('.file-name').trigger('click')
    expect(routerActions.push).toHaveBeenCalledWith('/application-configs/1/edit')
    wrapper.unmount()
  })

  it('同一用户返回列表时恢复已应用搜索、筛选、排序和页码', async () => {
    const options = { global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } } }
    const first = mount(ApplicationConfigList, options)
    await flushPromises()
    await first.find('.config-search input').setValue('acceptance')
    first.findComponent({ name: 'AInput' }).vm.$emit('pressEnter')
    const selects = first.findAllComponents({ name: 'ASelect' }).filter(select => select.classes().includes('config-filter'))
    selects[0]!.vm.$emit('update:value', 2)
    selects[0]!.vm.$emit('change', 2)
    selects[1]!.vm.$emit('update:value', 'drifted')
    selects[1]!.vm.$emit('change', 'drifted')
    first.findComponent({ name: 'ATable' }).vm.$emit('change', { current: 1, pageSize: 50 }, {},
      { field: 'last_synced_at', order: 'ascend' })
    first.findComponent({ name: 'ATable' }).vm.$emit('change', { current: 3, pageSize: 50 }, {},
      { field: 'last_synced_at', order: 'ascend' })
    await flushPromises()
    first.unmount()
    api.listConfigFiles.mockClear()
    const restored = mount(ApplicationConfigList, options)
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenCalledWith(expect.objectContaining({
      keyword: 'acceptance', platform_instance_id: 2, status: 'drifted',
      sort_by: 'last_synced_at', sort_order: 'asc', page: 3, page_size: 50,
    }))
    expect(restored.findComponent({ name: 'ATable' }).props('columns')
      .find((column: { key: string }) => column.key === 'synced').sortOrder).toBe('ascend')
    expect(restored.find('.config-search input').element).toHaveProperty('value', 'acceptance')
    restored.unmount()
  })

  it('未按回车的搜索输入不随筛选或返回被提交', async () => {
    const options = { global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } } }
    const first = mount(ApplicationConfigList, options)
    await flushPromises()
    await first.find('.config-search input').setValue('pending')
    const status = first.findAllComponents({ name: 'ASelect' }).find(select => select.classes().includes('config-filter') && select.props('placeholder') === '状态')!
    status.vm.$emit('update:value', 'drifted')
    status.vm.$emit('change', 'drifted')
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: undefined, status: 'drifted' }))
    first.unmount()
    api.listConfigFiles.mockClear()
    const restored = mount(ApplicationConfigList, options)
    await flushPromises()
    expect(restored.find('.config-search input').element).toHaveProperty('value', '')
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: undefined, status: 'drifted' }))
    restored.unmount()
  })

  it('关联深链接优先于缓存筛选，坏缓存和其他用户缓存不影响列表', async () => {
    sessionStorage.setItem('opspilot:app-config-list:7', JSON.stringify({
      page: 5, page_size: 50, keyword: 'old', platform_instance_id: 1, status: 'archived',
    }))
    detailRoute.query = { file_id: '2', related: 'app' }
    const options = { global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } } }
    const linked = mount(ApplicationConfigList, options)
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({
      file_id: 2, keyword: 'test-2.yaml', platform_instance_id: undefined, status: undefined, page: 1,
    }))
    linked.unmount()
    detailRoute.query = {}
    api.userId = 8
    api.listConfigFiles.mockClear()
    const otherUser = mount(ApplicationConfigList, options)
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({
      keyword: undefined, platform_instance_id: undefined, status: undefined, page: 1,
    }))
    otherUser.unmount()
    sessionStorage.setItem('opspilot:app-config-list:8', '{bad json')
    const malformed = mount(ApplicationConfigList, options)
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, page_size: 20 }))
    malformed.unmount()
  })

  it('关联深链接读取失败时清除缓存的旧文件精确筛选', async () => {
    sessionStorage.setItem('opspilot:app-config-list:7', JSON.stringify({
      page: 3, keyword: 'test-1.yaml', file_id: 1, file_name: 'test-1.yaml',
    }))
    detailRoute.query = { file_id: '999', related: 'app' }
    api.getConfigFile.mockRejectedValueOnce(new Error('not found'))
    const wrapper = mount(ApplicationConfigList, {
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({
      file_id: undefined, keyword: undefined, page: 1,
    }))
    expect(routerActions.replace).toHaveBeenCalledWith({ path: '/application-configs' })
    wrapper.unmount()
  })

  it('关联深链接读取失败时保留未提交的搜索输入', async () => {
    detailRoute.query = { file_id: '999', related: 'app' }
    let rejectFile!: (reason: Error) => void
    api.getConfigFile.mockImplementationOnce(() => new Promise((_, reject) => { rejectFile = reject }))
    const wrapper = mount(ApplicationConfigList, {
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await wrapper.find('.config-search input').setValue('pending')
    rejectFile(new Error('not found'))
    await flushPromises()
    expect(wrapper.find('.config-search input').element).toHaveProperty('value', 'pending')
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({
      file_id: undefined, keyword: undefined,
    }))
    wrapper.unmount()
  })

  it('关联文件读取期间用户输入但未提交搜索词时保留草稿', async () => {
    detailRoute.query = { file_id: '2', related: 'app' }
    let resolveFile!: (value: ReturnType<typeof file>) => void
    api.getConfigFile.mockImplementation(() => new Promise((resolve) => { resolveFile = resolve }))
    const wrapper = mount(ApplicationConfigList, { attachTo: document.body,
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await wrapper.find('.config-search input').setValue('custom')
    resolveFile(file(2))
    await flushPromises()
    expect(wrapper.find('.config-search input').element).toHaveProperty('value', 'custom')
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: undefined, file_id: undefined }))
    wrapper.unmount()
  })

  it('较早的配置列表响应不能覆盖新搜索结果', async () => {
    const pending: Array<(value: { items: ReturnType<typeof file>[]; total: number }) => void> = []
    api.listConfigFiles.mockImplementation(() => new Promise((resolve) => { pending.push(resolve) }))
    const wrapper = mount(ApplicationConfigList, { attachTo: document.body,
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    await wrapper.find('.config-search input').setValue('new')
    wrapper.findComponent({ name: 'AInput' }).vm.$emit('pressEnter')
    await flushPromises()
    expect(pending).toHaveLength(2)
    pending[1]!({ items: [file(2)], total: 1 })
    await flushPromises()
    pending[0]!({ items: [file(1)], total: 1 })
    await flushPromises()
    expect(wrapper.find('.ant-table-tbody').text()).toContain('test-2.yaml')
    expect(wrapper.find('.ant-table-tbody').text()).not.toContain('test-1.yaml')
    wrapper.unmount()
  })

  it('关联配置文件在列表仅显示目标，改搜索词后解除精确筛选', async () => {
    detailRoute.query = { file_id: '2', related: 'app' }
    api.listConfigFiles.mockImplementation(async (params: { file_id?: number }) =>
      params.file_id === 2 ? { items: [file(2)], total: 1 } : { items: [file(1), file(2)], total: 2 })
    const wrapper = mount(ApplicationConfigList, { attachTo: document.body,
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    expect(wrapper.find('.config-search input').element).toHaveProperty('value', 'test-2.yaml')
    expect(wrapper.find('.ant-table-tbody').text()).toContain('test-2.yaml')
    expect(wrapper.find('.ant-table-tbody').text()).not.toContain('test-1.yaml')
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ file_id: 2, keyword: 'test-2.yaml' }))

    await wrapper.find('.config-search input').setValue('test')
    await flushPromises()
    expect(wrapper.find('.ant-table-tbody').text()).toContain('test-1.yaml')
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({ file_id: undefined, keyword: 'test' }))
    wrapper.unmount()
  })

  it('同步时间排序与筛选组合传给后端，改变条件回到第一页', async () => {
    const wrapper = mount(ApplicationConfigList, { attachTo: document.body,
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    const sortHeader = wrapper.findAll('.ant-table-thead th').find((header) => header.text().includes('最近同步'))!
    expect(sortHeader.find('.ant-table-column-sorters').exists()).toBe(true)
    await sortHeader.find('.ant-table-column-sorters').trigger('click')
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({
      sort_by: 'last_synced_at', sort_order: 'asc', page: 1,
    }))
    const selects = wrapper.findAllComponents({ name: 'ASelect' }).filter((select) => select.classes().includes('config-filter'))
    expect(selects).toHaveLength(2)
    const table = wrapper.findComponent({ name: 'ATable' })
    table.vm.$emit('change', { current: 3, pageSize: 20 }, {}, { field: 'last_synced_at', order: 'ascend' })
    await flushPromises()
    selects[0]!.vm.$emit('update:value', 2)
    selects[0]!.vm.$emit('change', 2)
    await flushPromises()
    selects[1]!.vm.$emit('update:value', 'drifted')
    selects[1]!.vm.$emit('change', 'drifted')
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({
      platform_instance_id: 2, status: 'drifted', sort_order: 'asc', page: 1,
    }))
    selects[0]!.vm.$emit('update:value', undefined)
    selects[0]!.vm.$emit('change', undefined)
    await flushPromises()
    expect(api.listConfigFiles).toHaveBeenLastCalledWith(expect.objectContaining({
      platform_instance_id: undefined, status: 'drifted',
    }))
    wrapper.unmount()
  })

  it('请求阶段及排队阶段分别保持各行加载，互不取消', async () => {
    const pending: Record<number, (value: unknown) => void> = {}
    const polls: Record<number, (value: unknown) => void> = {}
    api.syncConfigFile.mockImplementation((id: number) => new Promise((resolve) => { pending[id] = resolve }))
    api.getConfigTask.mockImplementation((id: number) => new Promise((resolve) => { polls[id] = resolve }))
    const wrapper = mount(ApplicationConfigList, { attachTo: document.body,
      global: { stubs: { NewConfigDrawer: true, PlatformInstanceDrawer: true, DriftCompareDrawer: true } },
    })
    await flushPromises()
    const syncButtons = () => [...document.querySelectorAll<HTMLButtonElement>('.ant-table-tbody button')]
      .filter((button) => button.textContent?.includes('同步'))
    expect(syncButtons()).toHaveLength(2)
    syncButtons()[0]!.click()
    syncButtons()[1]!.click()
    await flushPromises()
    expect(syncButtons().map((button) => button.classList.contains('ant-btn-loading'))).toEqual([true, true])
    pending[1]!(task(11, 1, 'queued'))
    await flushPromises()
    expect(syncButtons().map((button) => button.classList.contains('ant-btn-loading'))).toEqual([true, true])
    pending[2]!(task(12, 2, 'queued'))
    await flushPromises()
    polls[11]!(task(11, 1, 'success'))
    await flushPromises()
    expect(syncButtons().map((button) => button.classList.contains('ant-btn-loading'))).toEqual([false, true])
    wrapper.unmount()
  })
})

describe('配置编辑器', () => {
  it.each([
    ['yaml', true], ['yaml', false], ['json', true], ['json', false],
    ['consul_kv', true], ['consul_kv', false], ['text', true], ['text', false],
  ] as const)('%s 只读状态 %s 时 Ctrl+F 在顶部打开 CodeMirror 原生查找框', async (format, readonly) => {
    const wrapper = mount(ConfigContentEditor, { props: { format, modelValue: 'key: first\nkey: second', readonly }, attachTo: document.body })
    const view = EditorView.findFromDOM(wrapper.find('.cm-editor').element as HTMLElement)!
    const content = wrapper.find('.cm-content')
    expect(content.attributes('contenteditable')).toBe('true')
    expect(view.state.readOnly).toBe(readonly)
    view.focus()
    content.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }))
    await flushPromises()
    expect(wrapper.find('.cm-panels-top .cm-search').exists()).toBe(true)
    expect(wrapper.find('.cm-panels-bottom .cm-search').exists()).toBe(false)
    expect(wrapper.find('.config-editor-search').exists()).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it.each([
    ['yaml', true], ['yaml', false], ['text', true], ['text', false],
  ] as const)('%s 只读状态 %s 可从底边中部拖动整体高度', async (format, readonly) => {
    const wrapper = mount(ConfigContentEditor, { props: { format, modelValue: 'key: value', readonly } })
    const handle = wrapper.find('.config-editor-resize-handle')
    expect(handle.exists()).toBe(true)
    expect(wrapper.find('.config-editor-frame').attributes('style')).toContain('height: 520px')
    await handle.trigger('pointerdown', { button: 0, clientY: 400 })
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 520 }))
    await flushPromises()
    expect(wrapper.find('.config-editor-frame').attributes('style')).toContain('height: 640px')
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 0 }))
    await flushPromises()
    expect(wrapper.find('.config-editor-frame').attributes('style')).toContain('height: 180px')
    window.dispatchEvent(new MouseEvent('pointerup'))
    expect(wrapper.findComponent(CodeEditor).props('height')).toBe('100%')
    wrapper.unmount()
  })

  it.each([
    ['yaml', 'app:\n  name: test'],
    ['json', '{\n  "name": "test"\n}'],
    ['consul_kv', '{\n  "key": "value"\n}'],
  ] as const)('%s 的缩进行显示引导线', async (format, modelValue) => {
    const structured = mount(ConfigContentEditor, { props: { format, modelValue, readonly: true } })
    await flushPromises()
    expect(structured.find('.cm-indent-guides').exists()).toBe(true)
    structured.unmount()
  })

  it('TEXT 编辑使用 CodeMirror 并保留完整替换提示', () => {
    const plain = mount(ConfigContentEditor, { props: { format: 'text', modelValue: '', masked: true, canReadSecret: false } })
    expect(plain.find('textarea').exists()).toBe(false)
    expect(plain.find('.cm-editor').exists()).toBe(true)
    expect(plain.find('.config-editor-alert').exists()).toBe(true)
    expect(plain.find('.cm-placeholder').text()).toBe('输入完整替换内容')
    const view = EditorView.findFromDOM(plain.find('.cm-editor').element as HTMLElement)!
    view.dispatch({ changes: { from: 0, insert: '完整替换内容' } })
    expect(plain.emitted('update:modelValue')?.[0]).toEqual(['完整替换内容'])
    plain.unmount()
  })
})

describe('新建配置默认格式与应用搜索', () => {
  it.each([
    ['nacos', 'YAML'], ['apollo', 'YAML'], ['consul', 'Consul KV'],
  ])('%s 手工与发现模式采用正确默认格式', async (provider, expected) => {
    api.listPlatformInstances.mockResolvedValue({ items: [{ id: 1, name: '平台', provider, enabled: true }] })
    const wrapper = mount(NewConfigDrawer, { props: { open: false, importTask: null }, attachTo: document.body })
    await wrapper.setProps({ open: true })
    await flushPromises()
    const vm = wrapper.vm as unknown as { instanceId: number; mode: string; selected: unknown[] }
    vm.instanceId = 1
    await flushPromises()
    const formatField = () => [...document.querySelectorAll<HTMLElement>('.ant-form-item')]
      .find((item) => item.querySelector('label')?.textContent === '格式')!
    expect(formatField().querySelector('.ant-select-selection-item')?.textContent).toBe(expected)
    vm.mode = 'discover'
    await flushPromises()
    vm.selected = [{ display_name: 'common.yaml', locator: { data_id: 'common.yaml' }, revision: null }]
    await flushPromises()
    expect(formatField().querySelector('.ant-select-selection-item')?.textContent).toBe(expected)
    wrapper.unmount()
  })

  it.each(['manual', 'discover'])('%s 模式按名称搜索并选中第 101 个应用', async (mode) => {
    api.listCmdbApplications.mockResolvedValue({ items: Array.from({ length: 105 }, (_, index) => ({
      id: index + 1, name: `service-${String(index).padStart(3, '0')}`,
    })) })
    const wrapper = mount(NewConfigDrawer, { props: { open: false, importTask: null }, attachTo: document.body })
    await wrapper.setProps({ open: true })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      instanceId: number; mode: string; selected: unknown[];
      manual: { application_ids: number[] }; discovered: { application_ids: number[] }[];
    }
    vm.instanceId = 1
    vm.mode = mode
    await flushPromises()
    if (mode === 'discover') vm.selected = [
      { display_name: 'common.yaml', locator: { data_id: 'common.yaml' }, revision: null },
    ]
    await flushPromises()
    const field = [...document.querySelectorAll<HTMLElement>('.ant-form-item')]
      .find((item) => item.querySelector('label')?.textContent === '关联 CMDB 应用')!
    const search = field.querySelector<HTMLInputElement>('input')!
    search.focus()
    search.closest('.ant-select-selector')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    search.value = 'service-100'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    const option = [...document.querySelectorAll<HTMLElement>('.ant-select-item-option')]
      .find((item) => item.textContent === 'service-100')
    expect(option).toBeDefined()
    option!.click()
    await flushPromises()
    expect(mode === 'manual' ? vm.manual.application_ids : vm.discovered[0]!.application_ids).toEqual([101])
    wrapper.unmount()
  })
})

it('发现结果可按可见定位列筛选', async () => {
  const wrapper = mount(ConfigDiscoverPanel, { props: { platformInstanceId: 1, provider: 'apollo' } })
  await wrapper.find('input[placeholder="输入发现范围"]').setValue('test-app')
  await (wrapper.vm as unknown as { discover: () => Promise<void> }).discover()
  await flushPromises()
  const filter = wrapper.find('input[placeholder="筛选发现结果"]')
  await filter.setValue('ORDERS')
  await flushPromises()
  const rows = wrapper.findAll('.ant-table-tbody tr.ant-table-row')
  expect(rows).toHaveLength(1)
  expect(rows[0]!.text()).toContain('c.yaml')
  expect(rows[0]!.text()).not.toContain('a.yaml')
  wrapper.unmount()
})

describe('Nacos 手工新建', () => {
  async function openNacos() {
    const wrapper = mount(NewConfigDrawer, { props: { open: false, importTask: null }, attachTo: document.body })
    await wrapper.setProps({ open: true })
    await flushPromises()
    ;(wrapper.vm as unknown as { instanceId: number | null }).instanceId = 1
    await flushPromises()
    return wrapper
  }

  it('选择 Nacos 后提供 Namespace 与当前命名空间的 Group 候选', async () => {
    const wrapper = await openNacos()
    expect(api.listNacosNamespaces).toHaveBeenCalledWith(1)
    const namespace = document.querySelector<HTMLInputElement>('.locator-fields input')!
    namespace.focus()
    namespace.closest('.ant-select-selector')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect(document.body.textContent).toContain('stage (stage-id)')
    const stageOption = [...document.querySelectorAll<HTMLElement>('.ant-select-item-option')]
      .find((item) => item.textContent?.includes('stage (stage-id)'))!
    stageOption.click()
    await flushPromises()
    expect((wrapper.vm as unknown as { manual: { locator: Record<string, string> } }).manual.locator.namespace).toBe('stage-id')
    const group = document.querySelectorAll<HTMLInputElement>('.locator-fields input')[1]!
    group.focus()
    group.closest('.ant-select-selector')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect(api.discoverConfigResources).toHaveBeenCalledWith(1, { tenant: 'stage-id' })
    expect(document.body.textContent).toContain('PAYMENT')
    expect(document.body.textContent).toContain('ORDERS')
    wrapper.unmount()
  })

  it('允许手工输入新 Group，并将默认 public 的空 Namespace ID 提交', async () => {
    api.createConfigFile.mockResolvedValue({ id: 17 })
    const wrapper = await openNacos()
    const manual = (wrapper.vm as unknown as { manual: { name: string; approval_role_id: number; initial_content: string } }).manual
    manual.name = 'new.yaml'
    manual.approval_role_id = 3
    manual.initial_content = 'key=value'
    const fields = document.querySelectorAll<HTMLInputElement>('.locator-fields input')
    const namespace = fields[0]!
    namespace.focus()
    namespace.closest('.ant-select-selector')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    const publicOption = [...document.querySelectorAll<HTMLElement>('.ant-select-item-option')]
      .find((item) => item.textContent?.includes('public'))
    publicOption!.click()
    for (const [index, value] of ['NEW_GROUP', 'new.yaml'].entries()) {
      const field = fields[index + 1]!
      field.value = value
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await flushPromises()
    expect((wrapper.vm as unknown as { manual: { locator: Record<string, string> } }).manual.locator)
      .toEqual({ namespace: '', group: 'NEW_GROUP', data_id: 'new.yaml' })
    ;(document.querySelector('.ant-modal-footer .ant-btn-primary') as HTMLButtonElement).click()
    await flushPromises()
    expect(api.createConfigFile).toHaveBeenCalledWith(1, expect.objectContaining({
      locator: { namespace: '', group: 'NEW_GROUP', data_id: 'new.yaml' },
    }))
    wrapper.unmount()
  })

  it('远端候选读取失败时仍保留可输入的 Namespace 与 Group', async () => {
    api.listNacosNamespaces.mockRejectedValue(new Error('unreachable'))
    api.discoverConfigResources.mockRejectedValue(new Error('unreachable'))
    const wrapper = await openNacos()
    expect(document.body.textContent).toContain('可手工输入')
    const fields = document.querySelectorAll<HTMLInputElement>('.locator-fields input')
    expect(fields[0]!.disabled).toBe(false)
    fields[0]!.value = 'custom-tenant'
    fields[0]!.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    fields[1]!.focus()
    await flushPromises()
    expect(fields[1]!.disabled).toBe(false)
    expect(document.body.textContent).toContain('可手工输入')
    wrapper.unmount()
  })

  it('切换实例后忽略旧实例返回的命名空间', async () => {
    let resolveFirst!: (value: unknown) => void
    api.listNacosNamespaces.mockImplementation((id: number) => id === 1
      ? new Promise((resolve) => { resolveFirst = resolve })
      : Promise.resolve({ items: [{ id: 'new-id', name: 'new' }] }))
    const wrapper = await openNacos()
    ;(wrapper.vm as unknown as { instanceId: number | null }).instanceId = 2
    await flushPromises()
    resolveFirst({ items: [{ id: 'stale-id', name: 'stale' }] })
    await flushPromises()
    document.querySelector<HTMLInputElement>('.locator-fields input')!.focus()
    document.querySelector<HTMLInputElement>('.locator-fields input')!.closest('.ant-select-selector')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect(document.body.textContent).toContain('new (new-id)')
    expect(document.body.textContent).not.toContain('stale (stale-id)')
    wrapper.unmount()
  })

  it('Namespace 候选可按显示名称筛选', async () => {
    api.listNacosNamespaces.mockResolvedValue({ items: [
      { id: '', name: 'public' }, { id: 'a96', name: 'stage' },
    ] })
    const wrapper = await openNacos()
    const namespace = document.querySelector<HTMLInputElement>('.locator-fields input')!
    namespace.value = 'stage'
    namespace.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    const options = [...document.querySelectorAll<HTMLElement>('.ant-select-item-option')]
      .map((option) => option.textContent)
    expect(options).toContain('stage (a96)')
    expect(options).not.toContain('public (默认)')
    wrapper.unmount()
  })
})
