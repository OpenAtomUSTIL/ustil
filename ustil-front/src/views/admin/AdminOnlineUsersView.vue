<script setup lang="ts">
/* 在线用户：GET /admin/online-users?minutes=15，minutes 1-1440 可调 + 刷新 */
import { onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { OnlineUserItem, OnlineUsersResult } from '@/api/types'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { formatDateTime, roleLabel, timeAgo } from '@/utils/format'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const MIN_MINUTES = 1
const MAX_MINUTES = 1440

const minutesInput = ref(15)
const data = ref<OnlineUsersResult | null>(null)
const loading = ref(true)
const error = ref('')
const summary = useAdminSummaryStore()

const columns: AdminColumn<OnlineUserItem>[] = [
  { key: 'nickname', label: '昵称', primary: true, format: (u) => u.nickname },
  { key: 'role', label: '角色', format: (u) => roleLabel(u.role) },
  { key: 'lastSeenAt', label: '最后活跃', format: (u) => `${timeAgo(u.lastSeenAt)} (${formatDateTime(u.lastSeenAt)})` },
  { key: 'email', label: '邮箱', secondary: true, format: (u) => u.email ?? '—' },
]

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  const minutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(minutesInput.value) || MIN_MINUTES))
  minutesInput.value = minutes
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.getOnlineUsers(minutes)
    if (version !== loadVersion) return
    data.value = result
    if (minutes === 15) summary.setOnlineTotal(result.total)
  } catch (err) {
    if (version !== loadVersion) return
    error.value = describeError(err)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader
      title="在线用户"
      :count-label="data ? `最近 ${data.minutes} 分钟活跃 ${data.total} 人` : ''"
    />

    <AdminFilterBar @submit="load">
      <label class="minutes-field" for="online-minutes">
        <span>活跃窗口（分钟）</span>
        <input
          id="online-minutes"
          v-model.number="minutesInput"
          type="number"
          :min="MIN_MINUTES"
          :max="MAX_MINUTES"
          step="1"
        >
      </label>
      <template #actions>
        <button class="btn btn-secondary btn-sm" type="submit">刷新</button>
      </template>
    </AdminFilterBar>

    <div v-if="error" class="state-box">
      <p class="form-error">{{ error }}</p>
      <button class="btn btn-secondary" type="button" @click="load">重试</button>
    </div>
    <LoadingState v-else-if="loading" />
    <EmptyState
      v-else-if="!data || data.items.length === 0"
      title="当前没有在线用户"
      :hint="`最近 ${data?.minutes ?? minutesInput} 分钟内没有活跃记录`"
    />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(item) => item.userId"
      :has-actions="false"
      detail-title="在线用户详情"
    >
      <template #cell-email="{ row }">
        <span class="mono">{{ row.email ?? '—' }}</span>
      </template>
      <template #cell-role="{ row }">
        <span class="role-badge" :data-role="row.role">{{ roleLabel(row.role) }}</span>
      </template>
      <template #cell-lastSeenAt="{ row }">
        <span :title="formatDateTime(row.lastSeenAt)">{{ timeAgo(row.lastSeenAt) }}</span>
      </template>
    </AdminResponsiveTable>
  </div>
</template>

<style scoped>
.minutes-field {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.minutes-field input {
  width: 6.5rem;
  min-width: 0;
}
</style>
