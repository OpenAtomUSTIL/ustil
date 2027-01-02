<script setup lang="ts">
/* 后台资料管理：已发布库 + 待审投稿队列 + 置顶管理 + 抽屉新建/编辑/上传附件 */
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { resourcesApi } from '@/api/request'
import type { Page, ResourceCategory, ResourceItem } from '@/api/types'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { useToastStore } from '@/stores/toast'
import { formatDateTime } from '@/utils/format'
import {
  RESOURCE_CATEGORIES,
  RESOURCE_CATEGORY_LABELS,
  RESOURCE_STATUS_LABELS,
  formatFileSize,
  resourceAttachmentDownloadUrl,
} from '@/utils/resources'
import AdminDrawer from '@/components/admin/AdminDrawer.vue'
import AdminMoreMenu, { type MoreAction } from '@/components/admin/AdminMoreMenu.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ResourceForm, { type ResourceFormPayload } from '@/components/ResourceForm.vue'

const toast = useToastStore()
const summary = useAdminSummaryStore()

const tab = ref<'all' | 'pending'>('all')
const data = ref<Page<ResourceItem> | null>(null)
const loading = ref(true)
const error = ref('')
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const categoryFilter = ref<ResourceCategory | ''>('')
const sortBy = ref<'latest' | 'oldest' | 'title'>('latest')
const pendingCount = ref(0)

const formOpen = ref(false)
const editing = ref<ResourceItem | null>(null)
const saving = ref(false)
const uploadProgress = ref<number | null>(null)
const formError = ref('')
const confirmDeleteId = ref<string | null>(null)
const deleting = ref(false)
const busyId = ref<string | null>(null)

const rejectTarget = ref<ResourceItem | null>(null)
const rejectNote = ref('')

const columns: AdminColumn<ResourceItem>[] = [
  { key: 'title', label: '标题', primary: true, format: (i) => (i.pinned ? `[置顶] ${i.title}` : i.title) },
  { key: 'category', label: '分类', format: (i) => RESOURCE_CATEGORY_LABELS[i.category] ?? i.category },
  { key: 'status', label: '状态', format: (i) => RESOURCE_STATUS_LABELS[i.status] ?? i.status },
  { key: 'creatorName', label: '贡献者', format: (i) => i.creatorName },
  {
    key: 'url',
    label: '载体',
    secondary: true,
    format: (i) => (i.attachment ? `附件：${i.attachment.originalName}` : (i.url ?? '—')),
  },
  { key: 'createdAt', label: '收录时间', secondary: true, format: (i) => formatDateTime(i.createdAt) },
]

const formInitial = computed(() =>
  editing.value
    ? {
        title: editing.value.title,
        description: editing.value.description ?? '',
        url: editing.value.url ?? '',
        category: editing.value.category,
        tags: editing.value.tags,
        pinned: editing.value.pinned,
        attachment: editing.value.attachment,
      }
    : undefined,
)

let loadVersion = 0

async function loadPendingBadge(): Promise<void> {
  try {
    const res = await resourcesApi.listPending({ page: 1, pageSize: 1 })
    pendingCount.value = res.total
  } catch {
    pendingCount.value = 0
  }
}

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result =
      tab.value === 'pending'
        ? await resourcesApi.listPending({ page: page.value, pageSize })
        : await resourcesApi.list({
            page: page.value,
            pageSize,
            keyword: keyword.value.trim() || undefined,
            category: categoryFilter.value || undefined,
            sort: sortBy.value,
          })
    if (version !== loadVersion) return
    data.value = result
  } catch (err) {
    if (version !== loadVersion) return
    error.value = describeError(err)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

function switchTab(next: 'all' | 'pending'): void {
  tab.value = next
  page.value = 1
  void load()
}

function applyFilters(): void {
  page.value = 1
  void load()
}

function changePage(next: number): void {
  page.value = next
  void load()
}

function openCreate(): void {
  editing.value = null
  formError.value = ''
  formOpen.value = true
}

function openEdit(item: ResourceItem): void {
  editing.value = item
  formError.value = ''
  formOpen.value = true
}

function closeForm(): void {
  formOpen.value = false
  editing.value = null
  formError.value = ''
  uploadProgress.value = null
}

async function submitForm(payload: ResourceFormPayload): Promise<void> {
  if (saving.value) return
  saving.value = true
  formError.value = ''
  uploadProgress.value = payload.file ? 0 : null
  try {
    const progressCb = (pct: number): void => {
      uploadProgress.value = pct
    }
    if (editing.value) {
      await resourcesApi.update(editing.value.id, payload, progressCb)
      toast.show('资源已更新')
    } else {
      await resourcesApi.create(payload, progressCb)
      toast.show('资源已创建')
    }
    closeForm()
    await Promise.all([load(), loadPendingBadge()])
  } catch (err) {
    formError.value = describeError(err)
  } finally {
    saving.value = false
    uploadProgress.value = null
  }
}

async function togglePin(item: ResourceItem): Promise<void> {
  if (busyId.value) return
  busyId.value = item.id
  try {
    const updated = await resourcesApi.setPinned(item.id, !item.pinned)
    toast.show(updated.pinned ? '已置顶' : '已取消置顶')
    await load()
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    busyId.value = null
  }
}

async function reviewAction(item: ResourceItem, action: 'approve' | 'reject' | 'unpublish', note?: string): Promise<void> {
  if (busyId.value) return
  busyId.value = item.id
  try {
    await resourcesApi.review(item.id, { action, note })
    toast.show(action === 'approve' ? '已通过并公开发布' : action === 'reject' ? '已驳回投稿' : '已下架转待审')
    await Promise.all([load(), loadPendingBadge()])
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    busyId.value = null
  }
}

async function confirmReject(): Promise<void> {
  if (!rejectTarget.value) return
  const note = rejectNote.value.trim()
  if (!note) {
    toast.show('请填写驳回原因')
    return
  }
  const target = rejectTarget.value
  rejectTarget.value = null
  rejectNote.value = ''
  await reviewAction(target, 'reject', note)
}

async function remove(id: string): Promise<void> {
  if (deleting.value) return
  deleting.value = true
  try {
    await resourcesApi.remove(id)
    toast.show('已移入回收站')
    confirmDeleteId.value = null
    if (data.value && data.value.items.length === 1 && page.value > 1) page.value -= 1
    await Promise.all([load(), loadPendingBadge(), summary.refresh(true)])
  } catch (err) {
    confirmDeleteId.value = null
    toast.show(describeError(err))
  } finally {
    deleting.value = false
  }
}

function moreActionsFor(item: ResourceItem): MoreAction[] {
  const list: MoreAction[] = []
  if (item.status === 'PUBLISHED') {
    list.push({ key: 'unpublish', label: '下架转待审' })
  }
  list.push({ key: 'delete', label: '移入回收站', danger: true })
  return list
}

function onMore(item: ResourceItem, key: string): void {
  if (key === 'delete') confirmDeleteId.value = item.id
  else if (key === 'unpublish') void reviewAction(item, 'unpublish')
}

onMounted(() => {
  void load()
  void loadPendingBadge()
})
</script>

<template>
  <div>
    <AdminPageHeader title="资料库管理" :count-label="data ? `共 ${data.total} 条` : ''">
      <template #actions>
        <button class="btn btn-clay btn-sm" type="button" @click="openCreate">新建资料</button>
      </template>
    </AdminPageHeader>

    <!-- 队列切换 -->
    <div class="admin-tabs">
      <button class="atab" :class="{ active: tab === 'all' }" type="button" @click="switchTab('all')">
        已发布资料
      </button>
      <button class="atab" :class="{ active: tab === 'pending' }" type="button" @click="switchTab('pending')">
        待审投稿
        <span v-if="pendingCount > 0" class="atab-count">{{ pendingCount }}</span>
      </button>
    </div>

    <!-- 搜索与筛选（全部资料） -->
    <form v-if="tab === 'all'" class="filter-row" @submit.prevent="applyFilters">
      <input v-model="keyword" type="search" placeholder="按标题、介绍或贡献者搜索…">
      <select v-model="categoryFilter" aria-label="按分类筛选" @change="applyFilters">
        <option value="">全部分类</option>
        <option v-for="cat in RESOURCE_CATEGORIES" :key="cat" :value="cat">
          {{ RESOURCE_CATEGORY_LABELS[cat] }}
        </option>
      </select>
      <select v-model="sortBy" aria-label="排序方式" @change="applyFilters">
        <option value="latest">最新收录</option>
        <option value="oldest">最早收录</option>
        <option value="title">按标题排序</option>
      </select>
      <button class="btn btn-secondary btn-sm" type="submit">筛选</button>
    </form>

    <div v-if="error" class="form-error">{{ error }}</div>
    <LoadingState v-else-if="loading" />
    <EmptyState
      v-else-if="!data || data.items.length === 0"
      :title="tab === 'pending' ? '暂无待审资料投稿' : '还没有匹配的资料'"
      :hint="tab === 'pending' ? '成员提交新资料后会在此等待审核。' : '点击右上角「新建资料」收录资源，或运行 pnpm seed:resources 预填精选内容。'"
    />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(i) => i.id"
      :has-actions="true"
      detail-title="资料详情"
    >
      <template #cell-title="{ row }">
        <div class="title-cell">
          <span v-if="row.pinned" class="badge badge-clay">置顶</span>
          <RouterLink :to="{ name: 'resource-detail', params: { id: contentPathId(row) } }">
            {{ row.title }}
          </RouterLink>
        </div>
      </template>

      <template #cell-category="{ row }">
        <span class="badge badge-plum">{{ RESOURCE_CATEGORY_LABELS[row.category] ?? row.category }}</span>
      </template>

      <template #cell-status="{ row }">
        <span
          class="badge"
          :class="row.status === 'PUBLISHED' ? 'badge-published' : row.status === 'REJECTED' ? 'badge-rejected' : 'badge-pending'"
        >
          {{ RESOURCE_STATUS_LABELS[row.status] }}
        </span>
      </template>

      <template #cell-url="{ row }">
        <a v-if="row.url" class="url-link" :href="row.url" target="_blank" rel="noopener noreferrer">
          {{ row.url }}
        </a>
        <a
          v-if="row.attachment"
          class="url-link"
          :href="resourceAttachmentDownloadUrl(row.attachment.id)"
          target="_blank"
          rel="noopener"
        >
          附件：{{ row.attachment.originalName }}（{{ formatFileSize(row.attachment.size) }}）
        </a>
      </template>

      <template #actions="{ row }">
        <template v-if="confirmDeleteId === row.id">
          <button class="btn btn-sm btn-danger" type="button" :disabled="deleting" @click="remove(row.id)">
            {{ deleting ? '删除中…' : '确认删除' }}
          </button>
          <button class="btn btn-sm btn-ghost" type="button" :disabled="deleting" @click="confirmDeleteId = null">
            取消
          </button>
        </template>
        <template v-else>
          <template v-if="row.status === 'PENDING'">
            <button
              class="btn btn-sm btn-clay"
              type="button"
              :disabled="busyId === row.id"
              @click="reviewAction(row, 'approve')"
            >
              通过
            </button>
            <button
              class="btn btn-sm btn-secondary"
              type="button"
              :disabled="busyId === row.id"
              @click="rejectTarget = row; rejectNote = ''"
            >
              驳回
            </button>
          </template>
          <button
            v-if="row.status === 'PUBLISHED'"
            class="btn btn-sm btn-ghost"
            type="button"
            :disabled="busyId === row.id"
            @click="togglePin(row)"
          >
            {{ row.pinned ? '取消置顶' : '置顶' }}
          </button>
          <button class="btn btn-sm btn-secondary" type="button" @click="openEdit(row)">编辑</button>
          <AdminMoreMenu :actions="moreActionsFor(row)" @select="(key) => onMore(row, key)" />
        </template>
      </template>

      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>

    <!-- 右侧抽屉：新建/编辑资源 -->
    <AdminDrawer
      v-if="formOpen"
      :title="editing ? '编辑资料' : '新建资料'"
      wide
      @close="closeForm"
    >
      <ResourceForm
        :initial="formInitial"
        :can-pin="true"
        :busy="saving"
        :upload-progress="uploadProgress"
        :error="formError"
        @submit="submitForm"
        @cancel="closeForm"
      />
    </AdminDrawer>

    <!-- 驳回投稿弹窗 -->
    <AdminDrawer
      v-if="rejectTarget"
      title="驳回资料投稿"
      @close="rejectTarget = null"
    >
      <form class="reject-form" @submit.prevent="confirmReject">
        <p class="sub">即将驳回「{{ rejectTarget.title }}」，请填写原因以通知投稿人：</p>
        <div class="field">
          <label for="admin-reject-note">驳回原因</label>
          <input
            id="admin-reject-note"
            v-model="rejectNote"
            type="text"
            maxlength="500"
            required
            placeholder="例如：外链失效 / 资料描述不够完整"
          >
        </div>
        <div class="form-actions">
          <button class="btn btn-danger" type="submit">确认驳回</button>
          <button class="btn btn-secondary" type="button" @click="rejectTarget = null">取消</button>
        </div>
      </form>
    </AdminDrawer>
  </div>
</template>

<style scoped>
.admin-tabs {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.atab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.9rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  color: var(--ink-muted);
  font-size: var(--fs-small);
}

.atab.active {
  border-color: var(--tint-clay-bd);
  background: var(--tint-clay-bg);
  color: var(--clay-dark);
  font-weight: var(--fw-semibold);
}

.atab-count {
  font-size: 0.72rem;
  padding: 0.05rem 0.42rem;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-variant-numeric: tabular-nums;
}

.filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-bottom: 1rem;
}

.filter-row input,
.filter-row select {
  min-height: 2.35rem;
  padding: 0.35rem 0.7rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  color: var(--ink);
  font-size: var(--fs-small);
}

.filter-row input {
  flex: 1;
  min-width: 14rem;
}

.title-cell {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.title-cell a:hover {
  color: var(--clay-dark);
}

.url-link {
  display: inline-block;
  color: var(--clay-dark);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  max-width: 16rem;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
}

.url-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.sub {
  color: var(--ink-faint);
  font-size: var(--fs-small);
}

.reject-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
</style>
