import type { RouteRecordRaw } from 'vue-router'

const route: RouteRecordRaw = {
  path: '/resources/:id/edit',
  name: 'resource-edit',
  component: () => import('@/views/resource/ResourceEditorView.vue'),
  meta: { requiresAuth: true, requiresRole: ['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN'] },
}

export default route
