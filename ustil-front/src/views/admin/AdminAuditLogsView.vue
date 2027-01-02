<script setup lang="ts">
/* 操作日志：GET /admin/audit-logs，createdAt desc；action / targetType / actorId 过滤，详情复用 AdminDrawer */
import { onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { AuditLogItem, Page } from '@/api/types'
import { formatDateTime } from '@/utils/format'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import LogDetailModal from '@/components/LogDetailModal.vue'

const TARGET_TYPES = ['USER', 'INVITE_CODE', 'ARTICLE', 'ASSIGNMENT', 'ANNOUNCEMENT', 'RESOURCE', 'ISSUE'] as const

const actionFilter = ref('')
const targetTypeFilter = ref('')
const actorIdFilter = ref('')
const page = ref(1)
const pageSize = 20

const data = ref<Page<AuditLogItem> | null>(null)
const loading = ref(true)
const error = ref('')
const detailLog = ref<AuditLogItem | null>(null)

const columns: AdminColumn<AuditLogItem>[] = [
  { key: 'action', label: '动作', primary: true, format: (l) => l.action },
  { key: 'actorEmail', label: '操作人', format: (l) => l.actorEmail ?? l.actorId },
  { key: 'targetType', label: '目标类型', format: (l) => l.targetType },
  { key: 'createdAt', label: '时间', format: (l) => formatDateTime(l.createdAt) },
  { key: 'actorId', label: '操作人 ID', secondary: true, format: (l) => l.actorId },
  { key: 'targetId', label: '目标 ID', secondary: true, format: (l) => l.targetId ?? '—' },
]

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.listAuditLogs({
      page: page.value,
      pageSize,
      action: actionFilter.value.trim() || undefined,
      targetType: targetTypeFilter.value || undefined,
      actorId: actorIdFilter.value.trim() || undefined,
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
  actionFilter.value = ''
  targetTypeFilter.value = ''
  actorIdFilter.value = ''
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
    <AdminPageHeader title="操作日志" :count-label="data ? `共 ${data.total} 条` : ''" />

    <AdminFilterBar @submit="search">
      <input v-model="actionFilter" type="search" placeholder="动作，如 user.role.change" aria-label="动作">
      <select v-model="targetTypeFilter" aria-label="目标类型">
        <option value="">全部目标类型</option>
        <option v-for="t in TARGET_TYPES" :key="t" :value="t">{{ t }}</option>
      </select>
      <input v-model="actorIdFilter" type="search" placeholder="UUID / 邮箱 / 用户名 / 手机号" aria-label="UUID / 邮箱 / 用户名 / 手机号">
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
      detail-title="操作日志详情"
    >
      <template #cell-actorEmail="{ row }">
        <div class="actor">
          <span>{{ row.actorEmail ?? '—' }}</span>
          <span class="mono sub">{{ row.actorId }}</span>
        </div>
      </template>
      <template #cell-action="{ row }"><code class="action">{{ row.action }}</code></template>
      <template #cell-targetType="{ row }"><span class="badge badge-plum">{{ row.targetType }}</span></template>
      <template #cell-actorId="{ row }"><span class="mono">{{ row.actorId }}</span></template>
      <template #cell-targetId="{ row }"><span class="mono">{{ row.targetId ?? '—' }}</span></template>
      <template #actions="{ row }">
        <button class="btn btn-sm btn-ghost" type="button" @click="detailLog = row">详情</button>
      </template>
      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>

    <LogDetailModal
      v-if="detailLog"
      title="操作日志详情"
      :fields="[
        { label: '时间', value: formatDateTime(detailLog.createdAt) },
        { label: '操作人', value: detailLog.actorEmail ?? '' },
        { label: '操作人 ID', value: detailLog.actorId, mono: true },
        { label: '动作', value: detailLog.action, mono: true },
        { label: '目标类型', value: detailLog.targetType },
        { label: '目标 ID', value: detailLog.targetId ?? '', mono: true },
      ]"
      :json="detailLog.detail"
      json-label="变更明细"
      @close="detailLog = null"
    />
  </div>
</template>

<style scoped>
.actor {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.actor .sub {
  font-size: 0.72rem;
}

.action {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  background: var(--gray-150);
  padding: 0.12rem 0.45rem;
  border-radius: var(--br-4);
  color: var(--gray-700);
}

.sub {
  color: var(--ink-faint);
}
</style>
