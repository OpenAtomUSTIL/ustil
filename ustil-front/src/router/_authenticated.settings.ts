import type { RouteRecordRaw } from 'vue-router'

/** 独立账号与个人设置中心（登录可访问，四 Tab：个人资料 / 账号与安全 / 通知偏好 / AI 助手） */
const route: RouteRecordRaw = {
  path: '/settings',
  name: 'settings',
  component: () => import('@/views/settings/SettingsView.vue'),
  meta: { requiresAuth: true, layout: 'site' },
}

export default route
