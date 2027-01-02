<script setup lang="ts">
/* 文件管理：GET /admin/files；kind + keyword 过滤，孤立文件（referenced=false）可删，图片预览复用 AdminDrawer */
import { onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi, fileContentUrl } from '@/api/request'
import type { FileItem, FileKind, Page } from '@/api/types'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { useToastStore } from '@/stores/toast'
import { formatDateTime, formatSize } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import AdminDrawer from '@/components/admin/AdminDrawer.vue'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminMoreMenu, { type MoreAction } from '@/components/admin/AdminMoreMenu.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const kindFilter = ref<'' | FileKind>('')
const keywordFilter = ref('')
const page = ref(1)
const pageSize = 20

const data = ref<Page<FileItem> | null>(null)
const loading = ref(true)
const error = ref('')

const confirmDeleteId = ref<string | null>(null)
const deleting = ref(false)

const previewFile = ref<FileItem | null>(null)
const previewFailed = ref(false)

const toast = useToastStore()
const summary = useAdminSummaryStore()

const columns: AdminColumn<FileItem>[] = [
  { key: 'fileName', label: '文件名', primary: true, format: (f) => f.fileName },
  { key: 'kind', label: '类型', format: (f) => (f.isImage ? '图片' : '附件') },
  { key: 'sizeBytes', label: '大小', format: (f) => formatSize(f.sizeBytes) },
  { key: 'referenced', label: '引用状态', format: (f) => (f.referenced ? '使用中' : '孤立') },
  { key: 'uploaderEmail', label: '上传人', secondary: true, format: (f) => f.uploaderEmail ?? f.uploaderId },
  { key: 'createdAt', label: '时间', secondary: true, format: (f) => formatDateTime(f.createdAt) },
]

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.listFiles({
      page: page.value,
      pageSize,
      kind: kindFilter.value || undefined,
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
  kindFilter.value = ''
  keywordFilter.value = ''
  search()
}

function changePage(next: number): void {
  page.value = next
  void load()
}

async function remove(file: FileItem): Promise<void> {
  if (deleting.value) return
  deleting.value = true
  try {
    await adminApi.deleteFile(file.id)
    toast.show('文件已删除')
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

function openPreview(file: FileItem): void {
  previewFile.value = file
  previewFailed.value = false
}

function moreActionsFor(file: FileItem): MoreAction[] {
  return [
    {
      key: 'delete',
      label: '删除孤立文件',
      danger: true,
      disabled: file.referenced,
      title: file.referenced ? '文件使用中，不可删除' : '仅可删除未被引用的孤立文件',
    },
  ]
}

function onMore(file: FileItem, key: string): void {
  if (key === 'delete' && !file.referenced) confirmDeleteId.value = file.id
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader title="文件管理" :count-label="data ? `共 ${data.total} 个` : ''" />

    <AdminFilterBar @submit="search">
      <select v-model="kindFilter" aria-label="文件类型">
        <option value="">全部类型</option>
        <option value="ATTACHMENT">附件</option>
        <option value="AVATAR">头像</option>
      </select>
      <input v-model="keywordFilter" type="search" placeholder="文件名 / 上传人" aria-label="关键词" :maxlength="KEYWORD_MAX">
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
    <EmptyState v-else-if="!data || data.items.length === 0" title="没有匹配的文件" hint="换个筛选条件试试" />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(file) => file.id"
      :has-actions="true"
      detail-title="文件详情"
    >
      <template #cell-fileName="{ row }">
        <div class="name-with-thumb">
          <button
            v-if="row.isImage"
            class="thumb-btn"
            type="button"
            :title="`查看大图：${row.fileName}`"
            @click="openPreview(row)"
          >
            <img class="thumb" :src="fileContentUrl(row.id)" :alt="row.fileName" loading="lazy">
          </button>
          <span class="file-name" :title="row.fileName">{{ row.fileName }}</span>
        </div>
      </template>

      <template #cell-kind="{ row }">
        <span class="badge" :class="row.isImage ? 'badge-plum' : 'badge-gray'">
          {{ row.isImage ? '图片' : '附件' }}
        </span>
      </template>

      <template #cell-sizeBytes="{ row }"><span class="mono">{{ formatSize(row.sizeBytes) }}</span></template>
      <template #cell-uploaderEmail="{ row }"><span class="mono">{{ row.uploaderEmail ?? row.uploaderId }}</span></template>
      <template #cell-referenced="{ row }">
        <span class="badge" :class="row.referenced ? 'badge-plum' : 'badge-gray'">
          {{ row.referenced ? '使用中' : '孤立' }}
        </span>
      </template>

      <template #actions="{ row }">
        <template v-if="confirmDeleteId === row.id">
          <button class="btn btn-sm btn-danger" type="button" :disabled="deleting" @click="remove(row)">
            {{ deleting ? '删除中…' : '确认删除' }}
          </button>
          <button class="btn btn-sm btn-ghost" type="button" :disabled="deleting" @click="confirmDeleteId = null">
            取消
          </button>
        </template>
        <template v-else>
          <button v-if="row.isImage" class="btn btn-sm btn-secondary" type="button" @click="openPreview(row)">
            预览
          </button>
          <AdminMoreMenu :actions="moreActionsFor(row)" @select="(key) => onMore(row, key)" />
        </template>
      </template>

      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>

    <AdminDrawer v-if="previewFile" :title="previewFile.fileName" wide @close="previewFile = null">
      <p v-if="previewFailed" class="preview-fail">预览加载失败</p>
      <img
        v-else
        class="preview-img"
        :src="fileContentUrl(previewFile.id)"
        :alt="previewFile.fileName"
        @error="previewFailed = true"
      >
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="previewFile = null">关闭</button>
      </template>
    </AdminDrawer>
  </div>
</template>

<style scoped>
.name-with-thumb {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.file-name {
  font-weight: var(--fw-medium);
  color: var(--ink);
  overflow-wrap: anywhere;
}

.thumb-btn {
  display: inline-flex;
  padding: 0;
  border: none;
  background: none;
  cursor: zoom-in;
  border-radius: var(--br-6);
  flex: none;
}

.thumb {
  width: 2.5rem;
  height: 2.5rem;
  object-fit: cover;
  border-radius: var(--br-6);
  border: var(--bw-sm) solid var(--border);
  background: var(--gray-150);
}

.preview-img {
  max-width: 100%;
  max-height: 72vh;
  object-fit: contain;
  border-radius: var(--br-8);
  margin-inline: auto;
}

.preview-fail {
  margin: 2rem 0;
  text-align: center;
  color: var(--ink-faint);
}
</style>
