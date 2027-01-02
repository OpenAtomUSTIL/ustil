<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { describeError } from '@/api/error'
import { authApi } from '@/api/request'

const route = useRoute()

/** 退订令牌来自邮件链接 /unsubscribe?token=xxx */
const token = typeof route.query.token === 'string' ? route.query.token : ''

const state = ref<'loading' | 'done' | 'failed'>(token ? 'loading' : 'failed')
/** 失效态默认文案；接口失败时展示后端文案（契约失败即「链接无效或已过期」） */
const failedMessage = ref('链接无效或已过期')

onMounted(async () => {
  if (!token) return
  try {
    await authApi.unsubscribe({ token })
    state.value = 'done'
  } catch (err) {
    failedMessage.value = describeError(err)
    state.value = 'failed'
  }
})
</script>

<template>
  <div class="auth-page">
    <div class="auth-wrap">
      <RouterLink class="brand auth-brand" :to="{ name: 'home' }" aria-label="USTIL 开放论坛 首页">
        <svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="3.1" fill="currentColor" />
          <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(28 16 16)" />
          <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(-28 16 16)" />
          <circle cx="27.2" cy="10.2" r="2.1" fill="currentColor" />
        </svg>
        <span>USTIL 开放论坛<small>OpenAtom Campus Chapter</small></span>
      </RouterLink>
      <div class="auth-card">
        <template v-if="state === 'loading'">
          <h1>退订</h1>
          <p class="lead">处理中…</p>
        </template>
        <template v-else-if="state === 'done'">
          <h1>已关闭邮件提醒</h1>
          <p class="lead">你已成功退订邮件提醒，之后不会再收到通知邮件。</p>
          <p class="auth-switch">
            <RouterLink :to="{ name: 'home' }">返回论坛</RouterLink>
          </p>
        </template>
        <template v-else>
          <h1>退订失败</h1>
          <p class="lead">{{ failedMessage }}</p>
          <p class="auth-switch">
            <RouterLink :to="{ name: 'home' }">返回论坛</RouterLink>
          </p>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.auth-wrap { width: 100%; max-width: 25.5rem; }
.auth-brand { margin-bottom: 1.1rem; }
/* 窄屏卡片内边距收窄，把宽度留给表单 */
@media (max-width: 480px) {
  .auth-card {
    padding: 1.45rem 1.35rem 1.35rem;
  }
}
</style>
