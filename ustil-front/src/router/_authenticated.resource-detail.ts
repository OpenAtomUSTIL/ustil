import type { RouteRecordRaw } from 'vue-router'

const route: RouteRecordRaw = {
  path: '/resources/:id',
  name: 'resource-detail',
  component: () => import('@/views/resource/ResourceDetailView.vue'),
  meta: { requiresAuth: true },
}

export default route
