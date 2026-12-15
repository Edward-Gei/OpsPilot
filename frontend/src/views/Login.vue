<script setup lang="ts">
// 登录页：四模式状态机（04-API设计 §2 登录三态）
//  password  账号密码（默认）
//  totp      已绑定 MFA，输入动态码（40103）
//  bind      required 策略未绑定，扫码绑定（40104）
//  changePwd 首次登录/重置后强制改密（40105）
// 另支持 OIDC 回调 ?ticket= 一次性换票（复用三态处理）
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import QRCode from 'qrcode'
import { GlobalOutlined, LeftOutlined } from '@ant-design/icons-vue'
import { ApiError } from '@/api/http'
import * as authApi from '@/api/auth'
import { useUserStore } from '@/stores/user'
import { invalidateRouteRecovery, isHandledRouteError } from '@/router/routeLoadRecovery'
import AuthLayout from '@/layouts/AuthLayout.vue'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

type Mode = 'password' | 'totp' | 'bind' | 'changePwd'
const mode = ref<Mode>('password')
const loading = ref(false)

const form = reactive({ username: '', password: '' })
const mfaForm = reactive({ code: '' })
const pwdForm = reactive({ oldPassword: '', newPassword: '', confirm: '' })

// 流程中间令牌（服务端签发，短时效）
let mfaToken = ''
let changeToken = ''

// MFA 绑定二维码
const qrDataUrl = ref('')
const totpSecret = ref('')

// SSO 选项（OIDC 未配置则隐藏按钮）
const oidcEnabled = ref(false)
const forgotPasswordEnabled = ref(false)

onMounted(async () => {
  // OIDC 回调携带一次性 ticket：立即换正式令牌（同样可能触发三态）
  const ticket = route.query.ticket as string | undefined
  if (ticket) {
    router.replace({ query: {} })
    await runFlow(() => authApi.ssoExchange(ticket))
  }
  try {
    const options = await authApi.fetchSsoOptions()
    oidcEnabled.value = options.oidc_enabled
    forgotPasswordEnabled.value = options.forgot_password_enabled
  } catch {
    /* 选项获取失败不影响密码登录 */
  }
})

/** 统一执行认证动作：成功进系统，三态错误切换对应模式 */
async function runFlow(action: () => Promise<authApi.TokenPair | null>) {
  invalidateRouteRecovery()
  loading.value = true
  try {
    const tokens = await action()
    if (tokens) await enterSystem(tokens)
  } catch (e) {
    if (isHandledRouteError(e)) {
      // 导航异常由全局路由处理器恢复或提示，避免同一失败重复弹窗。
      return
    } else if (e instanceof ApiError) {
      await onAuthChallenge(e)
    } else if (e instanceof Error) {
      // 非接口异常（二维码渲染等）也要可见，避免静默失败
      message.error(e.message || '操作失败，请重试')
    }
  } finally {
    loading.value = false
  }
}

/** 三态分支：40103 验证码 / 40104 绑定 / 40105 改密 */
async function onAuthChallenge(e: ApiError) {
  const data = (e.data ?? {}) as { mfa_token?: string; change_token?: string }
  if (e.code === 40103 && data.mfa_token) {
    mfaToken = data.mfa_token
    mfaForm.code = ''
    mode.value = 'totp'
  } else if (e.code === 40104 && data.mfa_token) {
    mfaToken = data.mfa_token
    mfaForm.code = ''
    mode.value = 'bind'
    await loadQrCode()
  } else if (e.code === 40105 && data.change_token) {
    changeToken = data.change_token
    // 40105 场景旧密码即刚输入的登录密码，预填减少重复输入
    pwdForm.oldPassword = form.password
    pwdForm.newPassword = ''
    pwdForm.confirm = ''
    mode.value = 'changePwd'
  }
}

/** 拉取 TOTP secret 并渲染二维码 */
async function loadQrCode() {
  const setup = await authApi.mfaSetup(mfaToken)
  totpSecret.value = setup.secret
  qrDataUrl.value = await QRCode.toDataURL(setup.otpauth_uri, { width: 180, margin: 1 })
}

/** 登录成功：保存令牌 -> 拉用户信息 -> 跳转 */
async function enterSystem(tokens: authApi.TokenPair) {
  userStore.applyTokens(tokens)
  await userStore.loadUserInfo()
  // 等待懒加载与守卫完成，导航取消或仍在登录页时不能提前提示成功。
  const failure = await router.replace((route.query.redirect as string) || '/')
  if (failure || router.currentRoute.value.name === 'login') throw new Error('进入系统失败，请重试')
  message.success('登录成功')
}

function onSubmitPassword() {
  if (!form.username || !form.password) {
    message.warning('请输入账号和密码')
    return
  }
  runFlow(() => authApi.login(form.username, form.password))
}

function onSubmitTotp() {
  if (mfaForm.code.length !== 6) {
    message.warning('请输入 6 位动态码')
    return
  }
  runFlow(() => authApi.mfaVerify(mfaToken, mfaForm.code))
}

function onSubmitBind() {
  if (mfaForm.code.length !== 6) {
    message.warning('请输入认证器生成的 6 位动态码')
    return
  }
  runFlow(() => authApi.mfaBind(mfaForm.code, mfaToken))
}

function onSubmitChangePwd() {
  if (!pwdForm.newPassword || pwdForm.newPassword !== pwdForm.confirm) {
    message.warning('两次输入的新密码不一致')
    return
  }
  runFlow(() => authApi.changePassword(pwdForm.oldPassword, pwdForm.newPassword, changeToken))
}

/** 返回账号密码模式（中间令牌作废，重新登录） */
function backToPassword() {
  mode.value = 'password'
  mfaToken = ''
  changeToken = ''
  qrDataUrl.value = ''
}

/** OIDC SSO：整页跳转 IdP 授权（非 XHR） */
function onOidcLogin() {
  window.location.href = '/api/v1/auth/sso/oidc/login'
}
</script>

<template>
  <AuthLayout v-slot="{ renderPasswordToggle }">
    <!-- 模式一：账号密码 -->
    <template v-if="mode === 'password'">
      <h2>欢迎回来</h2>
      <a-form :model="form" layout="vertical" @finish="onSubmitPassword">
        <a-form-item label="账号" name="username">
          <a-input
            v-model:value="form.username"
            placeholder="本地账号或 LDAP 域账号"
            size="large"
            autocomplete="username"
          />
        </a-form-item>
        <a-form-item label="密码" name="password">
          <a-input-password
            v-model:value="form.password"
            placeholder="请输入密码"
            size="large"
            autocomplete="current-password"
            :icon-render="renderPasswordToggle"
          />
        </a-form-item>
        <a-button
          type="primary"
          html-type="submit"
          size="large"
          block
          class="login-btn"
          :loading="loading"
        >
          登录
        </a-button>
        <div v-if="forgotPasswordEnabled" class="forgot-link">
          <router-link to="/forgot-password">忘记密码？</router-link>
        </div>
      </a-form>
      <template v-if="oidcEnabled">
        <div class="divider">其他登录方式</div>
        <div class="sso-row">
          <button type="button" class="sso" @click="onOidcLogin"><GlobalOutlined />OIDC 单点登录</button>
        </div>
      </template>
    </template>

    <!-- 模式二：MFA 动态码验证（40103） -->
    <template v-else-if="mode === 'totp'">
      <h2>安全验证</h2>
      <div class="sub">请输入认证器 App 中的 6 位动态码</div>
      <a-form layout="vertical" :model="mfaForm" @finish="onSubmitTotp">
        <a-form-item label="动态码">
          <a-input
            v-model:value="mfaForm.code"
            placeholder="6 位数字"
            size="large"
            :maxlength="6"
            autofocus
          />
        </a-form-item>
        <a-button
          type="primary"
          html-type="submit"
          size="large"
          block
          class="login-btn"
          :loading="loading"
        >
          验 证
        </a-button>
      </a-form>
      <button type="button" class="back-link" @click="backToPassword"><LeftOutlined /> 返回重新登录</button>
    </template>

    <!-- 模式三：MFA 首次绑定（40104） -->
    <template v-else-if="mode === 'bind'">
      <h2>绑定 MFA 认证器</h2>
      <div class="sub">平台要求启用双因素认证，请使用认证器 App 扫码绑定</div>
      <div class="qr-box">
        <img v-if="qrDataUrl" :src="qrDataUrl" alt="MFA 绑定二维码" />
        <a-spin v-else />
      </div>
      <div class="secret-hint">
        无法扫码？手动输入密钥：<code>{{ totpSecret }}</code>
      </div>
      <a-form layout="vertical" :model="mfaForm" @finish="onSubmitBind">
        <a-form-item label="动态码">
          <a-input
            v-model:value="mfaForm.code"
            placeholder="输入认证器生成的 6 位数字完成绑定"
            size="large"
            :maxlength="6"
          />
        </a-form-item>
        <a-button
          type="primary"
          html-type="submit"
          size="large"
          block
          class="login-btn"
          :loading="loading"
        >
          完成绑定
        </a-button>
      </a-form>
      <button type="button" class="back-link" @click="backToPassword"><LeftOutlined /> 返回重新登录</button>
    </template>

    <!-- 模式四：强制修改初始密码（40105） -->
    <template v-else>
      <h2>修改初始密码</h2>
      <div class="sub">首次登录（或密码被重置）须设置新密码后才能进入系统</div>
      <a-form layout="vertical" :model="pwdForm" @finish="onSubmitChangePwd">
        <a-form-item label="当前密码">
          <a-input-password v-model:value="pwdForm.oldPassword" size="large" :icon-render="renderPasswordToggle" />
        </a-form-item>
        <a-form-item label="新密码">
          <a-input-password
            v-model:value="pwdForm.newPassword"
            placeholder="至少 8 位，包含字母与数字"
            size="large"
            :icon-render="renderPasswordToggle"
          />
        </a-form-item>
        <a-form-item label="确认新密码">
          <a-input-password v-model:value="pwdForm.confirm" size="large" :icon-render="renderPasswordToggle" />
        </a-form-item>
        <a-button
          type="primary"
          html-type="submit"
          size="large"
          block
          class="login-btn"
          :loading="loading"
        >
          修改并登录
        </a-button>
      </a-form>
      <button type="button" class="back-link" @click="backToPassword"><LeftOutlined /> 返回重新登录</button>
    </template>
  </AuthLayout>
</template>
