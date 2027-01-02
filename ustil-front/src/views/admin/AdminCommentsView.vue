<script setup lang="ts">
/* 评论管理：GET /admin/comments（含已软删除）；keyword 搜索；软删除移入回收站 */
import { onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { CommentItem, Page } from '@/api/types'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { useToastStore } from '@/stores/toast'
import { contentPathId } from '@/utils/content-path'
import { formatDateTime } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminMoreMenu, { type MoreAction } from '@/components/admin/AdminMoreMenu.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const keywordFilter = ref('')
const page = ref(1)
const pageSize = 20

const data = ref<Page<CommentItem> | null>(null)
const loading = ref(true)
const error = ref('')

const confirmDeleteId = ref<string | null>(null)
const deleting = ref(false)

const toast = useToastStore()
const summary = useAdminSummaryStore()

const columns: AdminColumn<CommentItem>[] = [
  { key: 'issueTitle', label: '讨论标题', primary: true, format: (i) => i.issueTitle },
  { key: 'status', label: '状态', format: (i) => (i.deletedAt ? '已删除' : '正常') },
  { key: 'authorName', label: '作者', format: (i) => i.authorName },
  { key: 'createdAt', label: '时间', format: (i) => formatDateTime(i.createdAt) },
  { key: 'content', label: '内容摘要', secondary: true, format: (i) => i.content },
]

const deleteAction: MoreAction[] = [{ key: 'delete', label: '移入回收站', danger: true }]

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.listComments({
      page: page.value,
      pageSize,
      keyword: keywordFilter.value.trim() || undefined,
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
  keywordFilter.value = ''
  search()
}

function changePage(next: number): void {
  page.value = next
  void load()
}

async function remove(item: CommentItem): Promise<void> {
  if (deleting.value) return
  deleting.value = true
  try {
    await adminApi.deleteComment(item.id)
    toast.show('已移入回收站')
    confirmDeleteId.value = null
    await load()
    void summary.refresh(true)
  } catch (err) {
    toast.show(describeError(err))
    confirmDeleteId.value = null
  } finally {
    deleting.value = false
  }
}

function onMore(item: CommentItem, key: string): void {
  if (key === 'delete') confirmDeleteId.value = item.id
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader title="评论管理" :count-label="data ? `共 ${data.total} 条` : ''" />

    <AdminFilterBar @submit="search">
      <input
        v-model="keywordFilter"
        type="search"
        placeholder="内容 / 作者 / 讨论标题"
        aria-label="关键词"
        :maxlength="KEYWORD_MAX"
      >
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
    <EmptyState v-else-if="!data || data.items.length === 0" title="没有匹配的评论" hint="换个筛选条件试试" />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(item) => item.id"
      :has-actions="true"
      detail-title="评论详情"
    >
      <template #cell-issueTitle="{ row }">
        <RouterLink class="issue-link" :to="{ name: 'issue-detail', params: { id: contentPathId({ id: row.issueId, slug: row.issueId }) } }">
          {{ row.issueTitle }}
        </RouterLink>
      </template>

      <template #cell-content="{ row }">
        <span class="content-cell" :title="row.content">{{ row.content }}</span>
      </template>

      <template #cell-status="{ row }">
        <span class="badge" :class="row.deletedAt ? 'badge-error' : 'badge-mineral'">
          {{ row.deletedAt ? '已删除' : '正常' }}
        </span>
      </template>

      <template #actions="{ row }">
        <template v-if="row.deletedAt">
          <span class="muted">已移入回收站</span>
        </template>
        <template v-else-if="confirmDeleteId === row.id">
          <button class="btn btn-sm btn-danger" type="button" :disabled="deleting" @click="remove(row)">
            {{ deleting ? '删除中…' : '确认删除' }}
          </button>
          <button class="btn btn-sm btn-ghost" type="button" :disabled="deleting" @click="confirmDeleteId = null">
            取消
          </button>
        </template>
        <AdminMoreMenu v-else :actions="deleteAction" @select="(key) => onMore(row, key)" />
      </template>

      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>
  </div>
</template>

<style scoped>
.issue-link {
  color: var(--ink);
  font-weight: var(--fw-medium);
}

.issue-link:hover {
  color: var(--clay);
}

.content-cell {
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}

.muted {
  color: var(--ink-faint);
  font-size: var(--fs-small);
}
</style>
