// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import ForgotPassword from './ForgotPassword.vue'
import ResetPassword from './ResetPassword.vue'

const api = vi.hoisted(() => ({
  fetchSsoOptions: vi.fn(),
  forgotPassword: vi.fn(),
  validateResetToken: vi.fn(),
  fetchPasswordPolicy: vi.fn(),
  resetPassword: vi.fn(),
}))
vi.mock('@/api/auth', () => api)
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

const empty = { template: '<div />' }
const input = {
  props: ['value', 'size'],
  emits: ['update:value'],
  template: '<input :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
}
let wrapper: VueWrapper | undefined

async function openView(view: typeof ForgotPassword | typeof ResetPassword, path: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/login', component: empty },
    { path: '/forgot-password', component: empty },
    { path: '/reset-password', component: empty },
  ] })
  await router.push(path)
  const mounted = mount(view, { global: {
    plugins: [router],
    stubs: {
      AForm: { template: '<form @submit.prevent="$emit(\'finish\')"><slot /></form>' },
      AFormItem: { template: '<label><slot /></label>' },
      AInput: input,
      AInputPassword: input,
      AButton: { props: ['htmlType'], template: '<button :type="htmlType || \'button\'"><slot /></button>' },
      ASpin: true,
    },
  } })
  wrapper = mounted
  return { mounted, router }
}

beforeEach(() => {
  vi.resetAllMocks()
  api.fetchSsoOptions.mockResolvedValue({ forgot_password_enabled: true })
  api.forgotPassword.mockResolvedValue({ message: '欢迎重置' })
  api.validateResetToken.mockResolvedValue({ status: 'valid' })
  api.fetchPasswordPolicy.mockResolvedValue({ min_length: 8, require_complex: true })
  api.resetPassword.mockResolvedValue(null)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

it('找回密码沿用闪电布局，服务检查期间不展示表单，提交后展示统一提示', async () => {
  let resolveOptions!: (value: { forgot_password_enabled: boolean }) => void
  api.fetchSsoOptions.mockReturnValueOnce(new Promise(resolve => { resolveOptions = resolve }))
  const { mounted } = await openView(ForgotPassword, '/forgot-password')
  expect(mounted.get('.brand img').attributes('src')).toContain('login-lightning-poster')
  expect(mounted.get('[role="status"]').text()).toContain('正在检查邮件服务')
  expect(mounted.find('form').exists()).toBe(false)

  resolveOptions({ forgot_password_enabled: true })
  await flushPromises()
  await mounted.get('input').setValue('alice@example.test')
  await mounted.get('form').trigger('submit')
  await flushPromises()
  expect(api.forgotPassword).toHaveBeenCalledOnce()
  expect(api.forgotPassword).toHaveBeenCalledWith('alice@example.test')
  expect(mounted.get('[role="status"]').text()).toContain('如果该邮箱已绑定本地账号')
  expect(mounted.get('a[href="/login"]').text()).toContain('返回登录')
})

it.each([
  ['expired', '链接已过期', '重新申请', '/forgot-password'],
  ['used', '链接已使用', '返回登录', '/login'],
  ['invalid', '链接无效', '重新申请', '/forgot-password'],
] as const)('重置链接状态 %s 保留对应的恢复入口', async (status, title, action, destination) => {
  api.validateResetToken.mockResolvedValueOnce({ status })
  const { mounted, router } = await openView(ResetPassword, '/reset-password?token=sample')
  await flushPromises()
  expect(mounted.get('.brand img').attributes('src')).toContain('login-lightning-poster')
  expect(mounted.get('.brand img').attributes('src')).toContain('login-lightning-poster')
  expect(mounted.get('.form-card h2').text()).toBe(title)
  expect(mounted.find('form').exists()).toBe(false)
  const recovery = mounted.get('.form-card button')
  expect(recovery.text()).toBe(action)
  await recovery.trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.path).toBe(destination)
})

it('有效重置链接保留密码策略和原令牌提交，并返回登录', async () => {
  const { mounted, router } = await openView(ResetPassword, '/reset-password?token=sample')
  await flushPromises()
  expect(mounted.get('.policy').text()).toContain('至少 8 位，且包含字母和数字')
  const fields = mounted.findAll('input')
  await fields[0]!.setValue('test-password-456')
  await fields[1]!.setValue('test-password-456')
  await mounted.get('form').trigger('submit')
  await flushPromises()
  expect(api.resetPassword).toHaveBeenCalledOnce()
  expect(api.resetPassword).toHaveBeenCalledWith('sample', 'test-password-456')
  expect(message.success).toHaveBeenCalled()
  expect(router.currentRoute.value.path).toBe('/login')
})
