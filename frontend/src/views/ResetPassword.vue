<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { LeftOutlined, SafetyCertificateOutlined } from '@ant-design/icons-vue'
import * as authApi from '@/api/auth'
import AuthLayout from '@/layouts/AuthLayout.vue'

const route = useRoute()
const router = useRouter()
const token = String(route.query.token || '')
const status = ref<'loading' | 'valid' | 'expired' | 'used' | 'invalid'>('loading')
const loading = ref(false)
const policy = ref<{ min_length: number; require_complex: boolean } | null>(null)
const form = reactive({ newPassword: '', confirm: '' })

onMounted(async () => {
  if (!token) {
    status.value = 'invalid'
    return
  }
  try {
    const [validation, pwdPolicy] = await Promise.all([
      authApi.validateResetToken(token),
      authApi.fetchPasswordPolicy(),
    ])
    status.value = validation.status
    policy.value = pwdPolicy
  } catch {
    status.value = 'invalid'
  }
})

async function submit() {
  if (loading.value) return
  if (form.newPassword !== form.confirm) {
    message.warning('两次输入的新密码不一致')
    return
  }
  loading.value = true
  try {
    await authApi.resetPassword(token, form.newPassword)
    message.success('密码重置成功，请使用新密码登录。')
    await router.push('/login')
  } catch {
    // The shared response interceptor renders API and network errors.
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthLayout v-slot="{ renderPasswordToggle }" announce-changes>
    <div v-if="status === 'loading'" class="loading-state">
      <a-spin size="large" />
      <h2>正在验证链接</h2>
      <p>请稍候，系统正在确认重置链接的有效性。</p>
    </div>

    <template v-else-if="status === 'valid'">
      <h2>重置密码</h2>
      <p class="sub">请设置一个仅用于 OpsPilot 的新密码。</p>
      <div v-if="policy" class="policy">
        <SafetyCertificateOutlined aria-hidden="true" />
        <span>密码至少 {{ policy.min_length }} 位{{ policy.require_complex ? '，且包含字母和数字' : '' }}。</span>
      </div>
      <a-form :model="form" layout="vertical" @finish="submit">
        <a-form-item label="新密码" name="newPassword">
          <a-input-password
            v-model:value="form.newPassword"
            size="large"
            autocomplete="new-password"
            :icon-render="renderPasswordToggle"
          />
        </a-form-item>
        <a-form-item label="确认新密码" name="confirm">
          <a-input-password
            v-model:value="form.confirm"
            size="large"
            autocomplete="new-password"
            :icon-render="renderPasswordToggle"
          />
        </a-form-item>
        <a-button
          type="primary"
          html-type="submit"
          block
          size="large"
          class="login-btn"
          :loading="loading"
          :disabled="loading"
        >
          确认重置密码
        </a-button>
      </a-form>
    </template>

    <template v-else-if="status === 'expired'">
      <h2>链接已过期</h2>
      <p class="sub">该重置链接已过期，请重新申请。</p>
      <a-button type="primary" block size="large" class="login-btn" @click="router.push('/forgot-password')">重新申请</a-button>
    </template>

    <template v-else-if="status === 'used'">
      <h2>链接已使用</h2>
      <p class="sub">该重置链接已使用，请使用新密码登录。</p>
      <a-button type="primary" block size="large" class="login-btn" @click="router.push('/login')">返回登录</a-button>
    </template>

    <template v-else>
      <h2>链接无效</h2>
      <p class="sub">该重置链接无效，请重新申请。</p>
      <a-button type="primary" block size="large" class="login-btn" @click="router.push('/forgot-password')">重新申请</a-button>
    </template>

    <router-link v-if="status !== 'used'" to="/login" class="back-link">
      <LeftOutlined aria-hidden="true" /> 返回登录
    </router-link>
  </AuthLayout>
</template>

<style scoped>
.loading-state {
  display: grid;
  justify-items: center;
  gap: 16px;
  text-align: center;
}

.loading-state h2,
.loading-state p {
  margin: 0;
}

.loading-state p {
  color: var(--login-muted);
}

.policy {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 20px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--login-field);
  color: var(--login-link);
  font-size: 13px;
}
</style>
