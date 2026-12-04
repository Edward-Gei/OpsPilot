<script setup lang="ts">
// 登录、找回密码和重置密码共用外壳，认证操作由各页面负责。
import { h, onMounted, onUnmounted, ref } from 'vue'
import { EyeInvisibleOutlined, EyeOutlined, PauseOutlined, PlayCircleOutlined } from '@ant-design/icons-vue'
import lightningMotion from '@/assets/login-lightning-motion.webp'
import lightningPoster from '@/assets/login-lightning-poster.webp'

defineProps<{ announceChanges?: boolean }>()

// 默认先显示静帧，仅在桌面端允许动效时切换到动图。
const motionAvailable = ref(false)
const motionPaused = ref(false)
const pageVisible = ref(true)
let motionPreference: MediaQueryList | undefined

function syncMotionPreference() {
  motionAvailable.value = motionPreference?.matches ?? false
}

function syncPageVisibility() {
  pageVisible.value = !document.hidden
}

onMounted(() => {
  motionPreference = window.matchMedia?.('(width > 900px) and (prefers-reduced-motion: no-preference)')
  syncMotionPreference()
  syncPageVisibility()
  motionPreference?.addEventListener('change', syncMotionPreference)
  document.addEventListener('visibilitychange', syncPageVisibility)
})

onUnmounted(() => {
  motionPreference?.removeEventListener('change', syncMotionPreference)
  document.removeEventListener('visibilitychange', syncPageVisibility)
})

// 复用 Ant Design Vue 的密码显示逻辑，并提供可用键盘操作的按钮。
function renderPasswordToggle(visible: boolean) {
  return h('button', {
    type: 'button',
    'aria-label': visible ? '隐藏密码' : '显示密码',
  }, [h(visible ? EyeOutlined : EyeInvisibleOutlined, { 'aria-hidden': 'true' })])
}
</script>

<template>
  <div class="login-page">
    <main class="form-side">
      <div class="brand-logo">
        <img src="/logo.svg" alt="" width="42" height="42" />
        <b>OpsPilot</b>
      </div>
      <section class="form-card" :aria-live="announceChanges ? 'polite' : undefined">
        <slot :render-password-toggle="renderPasswordToggle" />
        <div class="foot">© 2026 OpsPilot <span>v1.2</span></div>
      </section>
    </main>

    <!-- 装饰区放在表单之后，使键盘用户先进入登录控件。 -->
    <div class="brand">
      <picture>
        <source v-if="motionAvailable && !motionPaused && pageVisible" type="image/webp" :srcset="lightningMotion" />
        <img :src="lightningPoster" alt="" width="932" height="800" />
      </picture>
      <button
        v-if="motionAvailable"
        type="button"
        class="motion-toggle"
        :aria-label="motionPaused ? '播放闪电动效' : '暂停闪电动效'"
        @click="motionPaused = !motionPaused"
      >
        <PlayCircleOutlined v-if="motionPaused" aria-hidden="true" />
        <PauseOutlined v-else aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style>
/* Hallmark · v2.0.0 · shape: app screen · genre: atmospheric · theme: brand · redesign: full · signature: approved split lightning and pearl glass */
/* critique: keep the brand image quiet and the login controls clear */
/* waive: 29 · the approved glass backdrop uses two soft reflections behind the form */
:root {
  --login-night: #090e24;
  --login-pearl: #f1f1ee;
  --login-pearl-mid: #e9edef;
  --login-pearl-edge: #cdd7e1;
  --login-ink: #112740;
  --login-muted: #3d5671;
  --login-primary: #2054cb;
  --login-primary-hover: #1946aa;
  --login-link: var(--login-primary-hover);
  --login-focus: var(--login-primary);
  --login-on-primary: #f5fbff;
  --login-glass-top: rgba(253, 254, 255, 0.61);
  --login-glass-bottom: rgba(234, 247, 253, 0.23);
  --login-rim: rgba(255, 255, 255, 0.78);
  --login-edge: rgba(197, 226, 244, 0.44);
  --login-sheen: rgba(255, 255, 255, 0.72);
  --login-refract: rgba(62, 113, 157, 0.16);
  --login-lens-line: rgba(255, 255, 255, 0.55);
  --login-field: rgba(246, 253, 255, 0.58);
  --login-field-edge: rgba(66, 106, 145, 0.28);
  --login-shadow: 0 12px 28px rgba(41, 84, 128, 0.15), 0 2px 10px rgba(41, 84, 128, 0.08);
  --login-qr-paper: #fcfdff;
  --login-motion-ink: #c7d7f1;
  --login-motion-bg: rgba(27, 46, 80, 0.65);
  --login-motion-hover: #223759;
  --login-motion-edge: rgba(199, 215, 241, 0.34);
}

:root[data-theme='dark'] {
  --login-pearl: #0b1120;
  --login-pearl-mid: #111a2e;
  --login-pearl-edge: #17254a;
  --login-ink: #f8fafc;
  --login-muted: #a7b5c9;
  --login-link: #93c5fd;
  --login-focus: var(--login-link);
  --login-lens-line: rgba(147, 197, 253, 0.14);
}
</style>

<style scoped>
:global(html:has(.login-page)),
:global(body:has(.login-page)) {
  overflow-x: clip;
}

.login-page {
  display: grid;
  grid-template-columns: minmax(0, 45fr) minmax(0, 55fr);
  min-height: 100vh;
  min-height: 100dvh;
}

.brand {
  grid-column: 1;
  grid-row: 1;
  position: relative;
  overflow: clip;
  background: var(--login-night);
}

.brand picture,
.brand img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.brand img {
  object-fit: cover;
}

.motion-toggle {
  position: absolute;
  right: 24px;
  bottom: 24px;
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border: 1px solid var(--login-motion-edge);
  border-radius: 50%;
  background: var(--login-motion-bg);
  color: var(--login-motion-ink);
  font-size: 16px;
  cursor: pointer;
}

.motion-toggle:hover {
  background: var(--login-motion-hover);
}

.motion-toggle:focus-visible {
  outline: 2px solid var(--login-motion-ink);
  outline-offset: 3px;
}

.form-side {
  grid-column: 2;
  grid-row: 1;
  position: relative;
  isolation: isolate;
  overflow: clip;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24px;
  padding: 40px;
  color: var(--login-ink);
  background: radial-gradient(ellipse at 22% 10%, var(--login-pearl) 3%, transparent 63%),
    linear-gradient(141deg, var(--login-pearl), var(--login-pearl-mid) 71%, var(--login-pearl-edge));
}

.form-side::before,
.form-side::after {
  content: '';
  position: absolute;
  z-index: -1;
  pointer-events: none;
  border-radius: 50%;
  border-top: 1px solid var(--login-lens-line);
  transform: rotate(-32deg);
}

.form-side::before {
  width: 152%;
  height: 72%;
  bottom: -28%;
  left: -54%;
  background: linear-gradient(161deg, var(--login-pearl) 1%, var(--login-pearl-mid) 50%, var(--login-pearl-edge));
  filter: blur(3px);
}

.form-side::after {
  width: 128%;
  height: 53%;
  bottom: -34%;
  right: -42%;
  background: linear-gradient(162deg, var(--login-pearl) 3%, var(--login-pearl-mid) 57%, var(--login-pearl-edge));
  filter: blur(5px);
}

.brand-logo {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 26px;
  line-height: 1;
}

.form-card {
  width: min(392px, 100%);
  min-width: 0;
  padding: 32px 32px 28px;
  border: 1px solid var(--login-rim);
  border-bottom-color: var(--login-edge);
  border-radius: 26px;
  background: linear-gradient(147deg, var(--login-glass-top) 8%, var(--login-glass-bottom) 88%);
  box-shadow: inset 0 1px 1px var(--login-sheen), inset 0 -2px 5px var(--login-refract),
    inset 1px 0 5px var(--login-edge), var(--login-shadow);
  backdrop-filter: blur(18px) saturate(128%);
}

.form-card :deep(h2) {
  min-width: 0;
  margin: 0 0 24px;
  overflow-wrap: break-word;
  text-wrap: balance;
  font-size: 27px;
  font-weight: 700;
  line-height: 1.24;
}

.form-card :deep(.sub) {
  margin: -12px 0 24px;
  color: var(--login-muted);
  font-size: 14px;
}

.form-card :deep(.ant-form-item) {
  margin-bottom: 16px;
}

.form-card :deep(.ant-form-item-label > label) {
  color: var(--login-ink);
  font-size: 14px;
  font-weight: 700;
}

.form-card :deep(.ant-input),
.form-card :deep(.ant-input-affix-wrapper) {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--login-field-edge);
  border-radius: 12px;
  background: var(--login-field);
  color: var(--login-ink);
  font-size: 14px;
}

.form-card :deep(.ant-input-affix-wrapper > .ant-input) {
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.form-card :deep(.ant-input::placeholder) {
  color: var(--login-muted);
}

.form-card :deep(.ant-input:hover),
.form-card :deep(.ant-input-affix-wrapper:hover) {
  border-color: var(--login-muted);
}

.form-card :deep(button.ant-input-password-icon) {
  display: grid;
  width: 44px;
  height: 42px;
  margin: 0 -12px 0 0;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--login-muted);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.form-card :deep(button.ant-input-password-icon:hover) {
  color: var(--login-ink);
}

.form-card :deep(button.ant-input-password-icon:focus-visible),
.form-card :deep(.ant-input:focus-visible),
.form-card :deep(.ant-input-affix-wrapper:has(.ant-input:focus-visible)),
.form-card :deep(:is(a, button):focus-visible) {
  outline: 2px solid var(--login-focus);
  outline-offset: 3px;
}

.form-card :deep(.ant-input-affix-wrapper > .ant-input:focus-visible) {
  outline: none;
}

.form-card :deep(.login-btn) {
  height: 44px;
  margin-top: 8px;
  border: 1px solid var(--login-primary);
  border-radius: 12px;
  background: var(--login-primary);
  color: var(--login-on-primary);
  font-size: 15px;
  font-weight: 700;
  box-shadow: none;
}

.form-card :deep(.login-btn.ant-btn-primary:not(:disabled):is(:hover, :active)) {
  border-color: var(--login-primary-hover);
  background: var(--login-primary-hover);
  color: var(--login-on-primary);
}

.form-card :deep(.login-btn:disabled) {
  cursor: not-allowed;
  opacity: 0.6;
}

.form-card :deep(.forgot-link) {
  margin-top: 12px;
  text-align: right;
  font-size: 14px;
}

.form-card :deep(.forgot-link a),
.form-card :deep(.back-link) {
  color: var(--login-link);
}

.form-card :deep(.forgot-link a:hover),
.form-card :deep(.back-link:hover) {
  text-decoration: underline;
}

.form-card :deep(.divider) {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 24px 0 16px;
  color: var(--login-muted);
  font-size: 12px;
}

.form-card :deep(.divider::before),
.form-card :deep(.divider::after) {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--login-field-edge);
}

.form-card :deep(.sso) {
  display: flex;
  width: 100%;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid var(--login-field-edge);
  border-radius: 12px;
  background: var(--login-field);
  color: var(--login-ink);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.form-card :deep(.sso:hover) {
  border-color: var(--login-link);
  color: var(--login-link);
}

.form-card :deep(.qr-box) {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 192px;
  margin-bottom: 12px;
  border-radius: 12px;
  background: var(--login-qr-paper);
}

.form-card :deep(.secret-hint) {
  margin-bottom: 16px;
  color: var(--login-muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.form-card :deep(.back-link) {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 16px;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.foot {
  margin-top: 24px;
  color: var(--login-muted);
  text-align: center;
  font-size: 12px;
}

.foot span {
  margin-left: 8px;
}

@media (max-width: 900px) {
  .login-page {
    grid-template-columns: minmax(0, 1fr);
  }

  .brand {
    display: none;
  }

  .form-side {
    grid-column: 1;
    gap: 20px;
    padding: 32px 16px;
  }

  .form-card {
    padding: 28px 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .motion-toggle {
    display: none;
  }

  .form-card :deep(.login-btn),
  .form-card :deep(.ant-input),
  .form-card :deep(.ant-input-affix-wrapper) {
    transition: none;
  }
}
</style>
