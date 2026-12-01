// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import ExecutionDetail from './ExecutionDetail.vue'

const state = vi.hoisted(() => ({
  push: vi.fn(),
  getExecution: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '42' } }),
  useRouter: () => ({ push: state.push }),
}))
vi.mock('@/stores/user', () => ({ useUserStore: () => ({
  userInfo: { id: 7, roles: [] }, hasPerm: () => false,
}) }))
vi.mock('@/api/execution', () => ({ getExecution: state.getExecution }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => callback(0))
  state.getExecution.mockResolvedValue({
    id: 42, status: 'success', ticket_status: 'success', steps: [],
    ticket_no: 'T-42', title: '测试工单', job_host_name: '测试主机',
  })
})
afterEach(() => vi.unstubAllGlobals())

it('执行详情返回工单列表时不追加筛选条件，以便恢复原列表缓存', async () => {
  const wrapper = shallowMount(ExecutionDetail, { global: { stubs: {
    'a-spin': true, 'a-tag': true, 'a-button': true, 'a-popconfirm': true, 'a-tooltip': true,
  } } })
  await flushPromises()

  await wrapper.get('.back-btn').trigger('click')
  expect(state.push).toHaveBeenCalledWith({ name: 'ticket-list' })

  wrapper.unmount()
})
