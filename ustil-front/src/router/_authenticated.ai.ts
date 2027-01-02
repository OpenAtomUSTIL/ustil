import type { RouteRecordRaw } from 'vue-router'

/** AI 助手独立全宽页（v13.0 阶段三已拍板：仅 MEMBER/ALUMNI/WHEEL/ADMIN 可访问，VISITOR 直访跳 403） */
const route: RouteRecordRaw = {
  path: '/ai',
  name: 'ai-assistant',
  component: () => import('@/views/ai/AiAssistantView.vue'),
  meta: {
    requiresAuth: true,
    requiresRole: ['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN'],
    layout: 'site',
  },
}

export default route
