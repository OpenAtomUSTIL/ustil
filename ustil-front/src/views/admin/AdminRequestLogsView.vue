<script setup lang="ts">
/* 接口日志：GET /admin/request-logs，createdAt desc；method 下拉 + 用户 ID 过滤，详情复用 AdminDrawer */
import { onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { Page, RequestLogItem } from '@/api/types'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import LogDetailModal from '@/components/LogDetailModal.vue'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import { formatDateTime } from '@/utils/format'

const METHOD_OPTIONS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] as const

const methodFilter = ref('')
const userIdFilter = ref('')
const page = ref(1)
const pageSize = 20

const data = ref<Page<RequestLogItem> | null>(null)
const loading = ref(true)
const error = ref('')
const detailLog = ref<RequestLogItem | null>(null)

const columns: AdminColumn<RequestLogItem>[] = [
  { key: 'path', label: '路径', primary: true, format: (l) => l.path },
  { key: 'method', label: '方法', format: (l) => l.method },
  { key: 'statusCode', label: '状态码', format: (l) => String(l.statusCode) },
  { key: 'durationMs', label: '耗时', format: (l) => `${l.durationMs} ms` },
  { key: 'createdAt', label: '时间', format: (l) => formatDateTime(l.createdAt) },
  { key: 'userEmail', label: '用户', secondary: true, format: (l) => l.userEmail ?? '—' },
  { key: 'ip', label: 'IP', secondary: true, format: (l) => l.ip },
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

function statusClass(code: number): string {
  if (code >= 500) return 'badge-error'
  if (code >= 400) return 'badge-clay'
  if (code >= 300) return 'badge-sky'
  if (code >= 200) return 'badge-mineral'
  return 'badge-gray'
}

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.listRequestLogs({
      page: page.value,
      pageSize,
      method: methodFilter.value || undefined,
      userId: userIdFilter.value.trim() || undefined,
    })
    if (version !== loadVersion) return
    data.value = result
    const lastPage = Math.max(1, Math.ceil(data.value.total / pageSize))
    if (page.value > lastPage) {
      page.value = lastPage
      await load()
      return
    }
  } catch (err) {
    if (version !== loadVersion) return
    error.value = describeError(err)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

function search(): void {
  page.value = 1
  void load()
}

function reset(): void {
  methodFilter.value = ''
  userIdFilter.value = ''
  search()
}

function changePage(next: number): void {
  page.value = next
  void load()
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader title="接口日志" :count-label="data ? `共 ${data.total} 条` : ''" />

    <AdminFilterBar @submit="search">
      <select v-model="methodFilter" aria-label="请求方法">
        <option value="">全部方法</option>
        <option v-for="m in METHOD_OPTIONS" :key="m" :value="m">{{ m }}</option>
      </select>
      <input v-model="userIdFilter" type="search" placeholder="UUID / 邮箱 / 用户名 / 手机号" aria-label="UUID / 邮箱 / 用户名 / 手机号">
      <template #actions>
        <button class="btn btn-secondary btn-sm" type="submit">搜索</button>
        <button class="btn btn-ghost btn-sm" type="button" @click="reset">重置</button>
      </template>
    </AdminFilterBar>

    <div v-if="error" class="form-error">{{ error }}</div>
    <LoadingState v-else-if="loading" />
    <EmptyState v-else-if="!data || data.items.length === 0" title="没有匹配的日志" hint="换个筛选条件试试" />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(log) => log.id"
      :has-actions="true"
      detail-title="请求日志详情"
    >
      <template #cell-method="{ row }">
        <span class="badge" :class="methodBadge(row.method)">{{ row.method }}</span>
      </template>
      <template #cell-path="{ row }"><span class="path" :title="row.path">{{ row.path }}</span></template>
      <template #cell-statusCode="{ row }">
        <span class="badge status-code" :class="statusClass(row.statusCode)">{{ row.statusCode }}</span>
      </template>
      <template #cell-userEmail="{ row }"><span class="mono">{{ row.userEmail ?? '—' }}</span></template>
      <template #cell-ip="{ row }"><span class="mono">{{ row.ip }}</span></template>
      <template #cell-durationMs="{ row }"><span class="mono">{{ row.durationMs }} ms</span></template>
      <template #actions="{ row }">
        <button class="btn btn-sm btn-ghost" type="button" @click="detailLog = row">详情</button>
      </template>
      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>

    <LogDetailModal
      v-if="detailLog"
      title="请求日志详情"
      :fields="[
        { label: '时间', value: formatDateTime(detailLog.createdAt) },
        { label: '方法', value: detailLog.method },
        { label: '路径', value: detailLog.path, mono: true },
        { label: '状态码', value: String(detailLog.statusCode) },
        { label: '耗时', value: `${detailLog.durationMs} ms` },
        { label: '用户', value: detailLog.userEmail ?? '' },
        { label: '用户 ID', value: detailLog.userId ?? '', mono: true },
        { label: 'IP', value: detailLog.ip, mono: true },
      ]"
      @close="detailLog = null"
    />
  </div>
</template>

<style scoped>
.path {
  font-family: var(--font-mono);
  font-size: 0.82em;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}

.status-code {
  justify-content: center;
  min-width: 2.6rem;
}
</style>
