<script setup lang="ts">
/* 登录日志：GET /admin/login-logs；邮箱输入 + 结果下拉过滤，详情复用 AdminDrawer */
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { LoginLogItem, Page } from '@/api/types'
import { KEYWORD_MAX } from '@/utils/limits'
import { formatDateTime } from '@/utils/format'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import LogDetailModal from '@/components/LogDetailModal.vue'

const route = useRoute()
const initialSuccess = route.query.success === 'true' || route.query.success === 'false' ? route.query.success : ''
const emailFilter = ref('')
const successFilter = ref<'' | 'true' | 'false'>(initialSuccess)
const page = ref(1)
const pageSize = 20

const data = ref<Page<LoginLogItem> | null>(null)
const loading = ref(true)
const error = ref('')
const detailLog = ref<LoginLogItem | null>(null)

const columns: AdminColumn<LoginLogItem>[] = [
  { key: 'email', label: '邮箱', primary: true, format: (l) => l.email ?? '—' },
  { key: 'success', label: '结果', format: (l) => (l.success ? '成功' : '失败') },
  { key: 'ip', label: 'IP', format: (l) => l.ip },
  { key: 'createdAt', label: '时间', format: (l) => formatDateTime(l.createdAt) },
  { key: 'userId', label: '用户 ID', secondary: true, format: (l) => l.userId ?? '—' },
  { key: 'userAgent', label: 'UA', secondary: true, format: (l) => l.userAgent || '—' },
  { key: 'failReason', label: '失败原因', secondary: true, format: (l) => l.failReason ?? '—' },
]

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.listLoginLogs({
      page: page.value,
      pageSize,
      email: emailFilter.value.trim() || undefined,
      success: successFilter.value === '' ? undefined : successFilter.value === 'true',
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
  emailFilter.value = ''
  successFilter.value = ''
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
    <AdminPageHeader title="登录日志" :count-label="data ? `共 ${data.total} 条` : ''" />

    <AdminFilterBar @submit="search">
      <input v-model="emailFilter" type="search" placeholder="邮箱" aria-label="邮箱" :maxlength="KEYWORD_MAX">
      <select v-model="successFilter" aria-label="登录结果">
        <option value="">全部结果</option>
        <option value="true">成功</option>
        <option value="false">失败</option>
      </select>
      <template #actions>
        <button class="btn btn-secondary btn-sm" type="submit">搜索</button>
        <button class="btn btn-ghost btn-sm" type="button" @click="reset">重置</button>
      </template>
    </AdminFilterBar>

    <div v-if="error" class="state-box">
      <p class="form-error">{{ error }}</p>
      <button class="btn btn-secondary" type="button" @click="load">重试</button>
    </div>
    <LoadingState v-else-if="loading" />
    <EmptyState v-else-if="!data || data.items.length === 0" title="没有匹配的日志" hint="换个筛选条件试试" />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(log) => log.id"
      :has-actions="true"
      detail-title="登录日志详情"
    >
      <template #cell-email="{ row }"><span class="mono">{{ row.email ?? '—' }}</span></template>
      <template #cell-userId="{ row }"><span class="mono">{{ row.userId ?? '—' }}</span></template>
      <template #cell-ip="{ row }"><span class="mono">{{ row.ip }}</span></template>
      <template #cell-userAgent="{ row }"><span class="ua" :title="row.userAgent || undefined">{{ row.userAgent || '—' }}</span></template>
      <template #cell-success="{ row }">
        <span class="badge" :class="row.success ? 'badge-mineral' : 'badge-error'">
          {{ row.success ? '成功' : '失败' }}
        </span>
      </template>
      <template #cell-failReason="{ row }"><span class="fail-reason">{{ row.failReason ?? '—' }}</span></template>
      <template #actions="{ row }">
        <button class="btn btn-sm btn-ghost" type="button" @click="detailLog = row">详情</button>
      </template>
      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>

    <LogDetailModal
      v-if="detailLog"
      title="登录日志详情"
      :fields="[
        { label: '时间', value: formatDateTime(detailLog.createdAt) },
        { label: '登录标识', value: detailLog.email ?? '' },
        { label: '用户 ID', value: detailLog.userId ?? '', mono: true },
        { label: 'IP', value: detailLog.ip, mono: true },
        { label: 'User-Agent', value: detailLog.userAgent ?? '' },
        { label: '结果', value: detailLog.success ? '成功' : '失败' },
        { label: '失败原因', value: detailLog.failReason ?? '' },
      ]"
      @close="detailLog = null"
    />
  </div>
</template>

<style scoped>
.ua,
.fail-reason {
  max-width: 18rem;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink-muted);
}
</style>
