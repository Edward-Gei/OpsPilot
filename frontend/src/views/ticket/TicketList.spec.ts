// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import Antd from 'ant-design-vue'
import TicketList from './TicketList.vue'

const state = vi.hoisted(() => ({
  userId: 7,
  routeQuery: {} as Record<string, string>,
  replace: vi.fn(),
  listTickets: vi.fn(),
}))

vi.mock('@/api/ticket', () => ({ listTickets: state.listTickets }))
vi.mock('@/stores/user', () => ({ useUserStore: () => ({
  userInfo: { id: state.userId }, hasPerm: () => true,
}) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/ticket/list', query: state.routeQuery }),
  useRouter: () => ({ replace: state.replace, push: vi.fn() }),
}))

let wrapper: ReturnType<typeof shallowMount> | undefined
const cacheKey = (userId = 7) => `opspilot:ticket-list:${userId}`
const latestListQuery = () => {
  const calls = state.listTickets.mock.calls.filter(([params]) => params.page_size !== 1)
  return calls[calls.length - 1]?.[0]
}

beforeEach(() => {
  sessionStorage.clear()
  vi.clearAllMocks()
  state.userId = 7
  state.routeQuery = {}
  state.listTickets.mockResolvedValue({ items: [], total: 120 })
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined })

async function openList() {
  wrapper = shallowMount(TicketList, { global: { plugins: [Antd], stubs: {
    AInput: { name: 'AInput', props: ['value'], inheritAttrs: false, template: '<div><slot /></div>' },
    ASelect: { name: 'ASelect', props: ['value'], inheritAttrs: false, template: '<div><slot /></div>' },
  } } })
  await flushPromises()
  return wrapper
}

it('按用户恢复已提交搜索、筛选、时间范围和页码', async () => {
  sessionStorage.setItem(cacheKey(), JSON.stringify({
    page: 3, page_size: 50, keyword: '部署单', combined_status: 'execution:failed',
    has_execution: true, execution_active: false,
    range: ['2026-11-01 00:00:00', '2026-11-20 23:59:59'], using_default_range: false,
  }))
  const list = await openList()
  expect(state.listTickets).toHaveBeenCalledWith(expect.objectContaining({
    page: 3, page_size: 50, keyword: '部署单', execution_status: 'failed',
    has_execution: true, start: '2026-11-01 00:00:00', end: '2026-11-20 23:59:59',
  }))
  expect(list.getComponent({ name: 'AInput' }).props('value')).toBe('部署单')
  expect(list.getComponent({ name: 'ATable' }).props('pagination')).toEqual(expect.objectContaining({ current: 3, pageSize: 50 }))
  list.unmount()
  wrapper = undefined
  state.userId = 8
  const other = await openList()
  expect(latestListQuery()).toEqual(expect.objectContaining({ page: 1, page_size: 20, keyword: undefined }))
  expect(other.getComponent({ name: 'AInput' }).props('value')).toBe('')
})

it('搜索、状态、时间和分页操作写入窗口缓存，未提交的搜索草稿不变成已应用条件', async () => {
  const list = await openList()
  const input = list.getComponent({ name: 'AInput' })
  input.vm.$emit('update:value', '已提交')
  input.vm.$emit('pressEnter')
  await flushPromises()
  input.vm.$emit('update:value', '未提交草稿')
  const status = list.getComponent({ name: 'ASelect' })
  status.vm.$emit('update:value', 'ticket:approving')
  status.vm.$emit('change')
  await flushPromises()
  expect(latestListQuery()).toEqual(expect.objectContaining({ keyword: '已提交', status: 'approving', page: 1 }))
  const range = list.getComponent({ name: 'ARangePicker' })
  range.vm.$emit('update:value', ['2026-11-01 00:00:00', '2026-11-10 23:59:59'])
  range.vm.$emit('change')
  await flushPromises()
  const pageChange = list.getComponent({ name: 'ATable' }).props('pagination').onChange as (page: number, size: number) => void
  pageChange(4, 50)
  await flushPromises()
  expect(latestListQuery()).toEqual(expect.objectContaining({
    page: 4, page_size: 50, keyword: '已提交', status: 'approving',
    start: '2026-11-01 00:00:00', end: '2026-11-10 23:59:59',
  }))
  expect(JSON.parse(sessionStorage.getItem(cacheKey())!)).toEqual(expect.objectContaining({
    page: 4, page_size: 50, keyword: '已提交', combined_status: 'ticket:approving', using_default_range: false,
  }))
  list.unmount()
  wrapper = undefined
  await openList()
  expect(latestListQuery()).toEqual(expect.objectContaining({ page: 4, keyword: '已提交' }))
})

it('新筛选深链接覆盖旧缓存并回第一页，只有 id 的通知保留列表缓存', async () => {
  sessionStorage.setItem(cacheKey(), JSON.stringify({
    page: 5, page_size: 50, keyword: '旧词', combined_status: 'ticket:approving',
    has_execution: false, execution_active: false,
    range: ['2026-01-01 00:00:00', '2026-01-10 00:00:00'], using_default_range: false,
  }))
  state.routeQuery = { keyword: '新词', execution_status: 'running', has_execution: 'true', execution_active: 'true', id: '42' }
  const list = await openList()
  expect(state.listTickets).toHaveBeenCalledWith(expect.objectContaining({
    page: 1, page_size: 20, keyword: '新词', execution_status: 'running',
    has_execution: true, execution_active: true,
  }))
  expect(latestListQuery().start).not.toBe('2026-01-01 00:00:00')
  expect(list.getComponent({ name: 'TicketDetailDrawer' }).props()).toEqual(expect.objectContaining({ open: true, ticketId: 42 }))
  expect(state.replace).toHaveBeenCalledWith({ path: '/ticket/list' })
  list.unmount()
  wrapper = undefined
  state.routeQuery = { id: '44' }
  state.replace.mockClear()
  await openList()
  expect(latestListQuery()).toEqual(expect.objectContaining({ page: 1, keyword: '新词', execution_status: 'running' }))
  expect(JSON.parse(sessionStorage.getItem(cacheKey())!).keyword).toBe('新词')
})

it('损坏的缓存回退默认条件，原用户缓存不影响新账号', async () => {
  sessionStorage.setItem(cacheKey(), '{broken')
  await openList()
  expect(state.listTickets).toHaveBeenCalledWith(expect.objectContaining({ page: 1, page_size: 20, keyword: undefined }))
})

it('恢复的自定义时间范围在新工单提交后保持不变', async () => {
  const range = ['2026-11-01 00:00:00', '2026-11-10 23:59:59']
  sessionStorage.setItem(cacheKey(), JSON.stringify({
    page: 3, page_size: 20, keyword: '', combined_status: undefined,
    has_execution: false, execution_active: false, range, using_default_range: false,
  }))
  const list = await openList()
  list.getComponent({ name: 'TicketWizard' }).vm.$emit('saved')
  await flushPromises()
  expect(latestListQuery()).toEqual(expect.objectContaining({ page: 1, start: range[0], end: range[1] }))
  expect(JSON.parse(sessionStorage.getItem(cacheKey())!).range).toEqual(range)
})
