import type { RouteRecordRaw } from 'vue-router'

/** 管理后台 · AI 配额与用量治理（v13.0 阶段三，WHEEL / ADMIN） */
const route: RouteRecordRaw = {
  path: 'ai',
  name: 'admin-ai',
  component: () => import('@/views/admin/AdminAiManageView.vue'),
}

export default route
