import type { RouteRecordRaw } from 'vue-router'

/** 管理后台 · RAG 知识库管理（v13.0 阶段二，WHEEL / ADMIN） */
const route: RouteRecordRaw = {
  path: 'rag',
  name: 'admin-rag',
  component: () => import('@/views/admin/AdminRagView.vue'),
}

export default route
