<script setup lang="ts">
/* 接口权限总览：GET /admin/api-registry（全量数组，keyword 前端过滤路径） */
import { computed, onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { ApiRegistryItem } from '@/api/types'
import { roleLabel } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const all = ref<ApiRegistryItem[] | null>(null)
const loading = ref(true)
const error = ref('')
const keyword = ref('')

const columns: AdminColumn<ApiRegistryItem>[] = [
  { key: 'path', label: '路径', primary: true, format: (i) => i.path },
  { key: 'method', label: '方法', format: (i) => i.method },
  { key: 'permission', label: '权限', format: (i) => (i.isPublic ? 'PUB 公开' : i.roles.length > 0 ? i.roles.map(roleLabel).join(' / ') : '登录即可') },
  { key: 'controller', label: '控制器', secondary: true, format: (i) => `${i.controller}.${i.handler}` },
]

function methodBadge(method: string): string {
  switch (method) {
    case 'GET': return 'badge-sky'
    case 'POST': return 'badge-mineral'
    case 'PATCH':
    case 'PUT': return 'badge-clay'
    case 'DELETE': return 'badge-error'
    default: return 'badge-gray'
  }
}

const filtered = computed<ApiRegistryItem[]>(() => {
  const list = all.value ?? []
  const q = keyword.value.trim().toLowerCase()
  if (!q) return list
  return list.filter((item) => item.path.toLowerCase().includes(q))
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    all.value = await adminApi.apiRegistry()
  } catch (err) {
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader title="接口权限总览" :count-label="all ? `共 ${all.length} 个接口` : ''" />

    <AdminFilterBar @submit="() => {}">
      <input v-model="keyword" type="search" placeholder="搜索路径" aria-label="搜索路径" :maxlength="KEYWORD_MAX">
    </AdminFilterBar>

    <div v-if="error" class="state-box">
      <p class="form-error">{{ error }}</p>
      <button class="btn btn-secondary" type="button" @click="load">重试</button>
    </div>
    <LoadingState v-else-if="loading" />
    <EmptyState v-else-if="filtered.length === 0" title="没有匹配的接口" hint="换个关键词试试" />

    <AdminResponsiveTable
      v-else
      :rows="filtered"
      :columns="columns"
      :row-key="(item) => `${item.method}-${item.path}`"
      :has-actions="false"
      detail-title="接口详情"
    >
      <template #cell-method="{ row }">
        <span class="badge" :class="methodBadge(row.method)">{{ row.method }}</span>
      </template>
      <template #cell-path="{ row }"><span class="path">{{ row.path }}</span></template>
      <template #cell-permission="{ row }">
        <span v-if="row.isPublic" class="badge badge-sky" title="公开接口">PUB 公开</span>
        <template v-else-if="row.roles.length > 0">
          <span v-for="role in row.roles" :key="role" class="badge badge-plum">{{ roleLabel(role) }}</span>
        </template>
        <span v-else class="perm-login">登录即可</span>
      </template>
      <template #cell-controller="{ row }">
        <span class="controller">{{ row.controller }} <span class="handler">{{ row.handler }}</span></span>
      </template>
    </AdminResponsiveTable>
  </div>
</template>

<style scoped>
.path {
  font-family: var(--font-mono);
  font-size: 0.82em;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.perm-login {
  color: var(--ink-faint);
}

.controller {
  color: var(--ink-muted);
}

.handler {
  margin-left: 0.35rem;
  font-family: var(--font-mono);
  font-size: 0.78em;
  color: var(--ink-faint);
}
</style>
