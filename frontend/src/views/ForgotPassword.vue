<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { LeftOutlined } from '@ant-design/icons-vue'
import * as authApi from '@/api/auth'
import AuthLayout from '@/layouts/AuthLayout.vue'

const form = reactive({ email: '' })
const loading = ref(false)
const checking = ref(true)
const enabled = ref(false)
const submitted = ref(false)
const universalMessage = '如果该邮箱已绑定本地账号，系统将发送密码重置邮件，请查收邮箱。'

onMounted(async () => {
  try {
    enabled.value = (await authApi.fetchSsoOptions()).forgot_password_enabled
  } catch {
    enabled.value = false
  } finally {
    checking.value = false
  }
})

async function submit() {
  if (loading.value) return
  if (!form.email.trim() || !form.email.includes('@')) {
    message.warning('请输入有效邮箱')
    return
  }
  loading.value = true
  try {
    await authApi.forgotPassword(form.email.trim())
    submitted.value = true
  } catch {
    message.error('提交失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <h2>找回密码</h2>
    <div v-if="checking" class="capability-loading" role="status">
      <a-spin size="small" />
      <span>正在检查邮件服务…</span>
    </div>
    <p v-else-if="!enabled" class="system-hint" role="status">
      当前系统未配置密码重置邮件服务，请联系管理员重置密码。
    </p>
    <p v-else-if="submitted" class="result" role="status">{{ universalMessage }}</p>
    <template v-else>
      <p class="sub">通过已绑定邮箱申请密码重置</p>
      <a-form :model="form" layout="vertical" @finish="submit">
        <a-form-item label="邮箱" name="email">
          <a-input v-model:value="form.email" size="large" autocomplete="email" placeholder="请输入已绑定的邮箱" />
        </a-form-item>
        <a-button type="primary" html-type="submit" block size="large" class="login-btn" :loading="loading">
          发送重置邮件
        </a-button>
      </a-form>
    </template>
    <router-link to="/login" class="back-link"><LeftOutlined aria-hidden="true" /> 返回登录</router-link>
  </AuthLayout>
</template>

<style scoped>
.capability-loading {
  display: flex;
  min-height: 72px;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--login-muted);
  font-size: 14px;
}

.system-hint,
.result {
  margin: 0 0 8px;
  color: var(--login-muted);
  line-height: 1.7;
}
</style>
