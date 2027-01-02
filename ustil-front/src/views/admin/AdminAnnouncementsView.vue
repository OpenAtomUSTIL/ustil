<script setup lang="ts">
/* 公告管理：列表 + 右侧抽屉新建/编辑表单（AdminDrawer）+ 自适应表格 */
import { computed, onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { announcementsApi } from '@/api/request'
import type {
  AnnouncementCreateRequest,
  AnnouncementItem,
  AnnouncementUpdateRequest,
  Page,
} from '@/api/types'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { useToastStore } from '@/stores/toast'
import { contentPathId } from '@/utils/content-path'
import { formatDateTime } from '@/utils/format'
import AdminDrawer from '@/components/admin/AdminDrawer.vue'
import AdminMoreMenu, { type MoreAction } from '@/components/admin/AdminMoreMenu.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import AnnouncementForm from '@/components/AnnouncementForm.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const toast = useToastStore()
const summary = useAdminSummaryStore()

const data = ref<Page<AnnouncementItem> | null>(null)
const loading = ref(true)
const error = ref('')
const page = ref(1)
const pageSize = 20

const formOpen = ref(false)
const editing = ref<AnnouncementItem | null>(null)
const saving = ref(false)
const formError = ref('')
const confirmDeleteId = ref<string | null>(null)
const deleting = ref(false)

const columns: AdminColumn<AnnouncementItem>[] = [
  { key: 'title', label: '标题', primary: true, format: (i) => i.title },
  { key: 'pinned', label: '置顶', format: (i) => (i.pinned ? '置顶' : '普通') },
  { key: 'authorName', label: '作者', format: (i) => i.authorName },
  { key: 'createdAt', label: '创建时间', secondary: true, format: (i) => formatDateTime(i.createdAt) },
  { key: 'updatedAt', label: '更新时间', secondary: true, format: (i) => formatDateTime(i.updatedAt) },
]

const formInitial = computed(() =>
  editing.value
    ? { title: editing.value.title, content: editing.value.content, pinned: editing.value.pinned }
    : undefined,
)

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await announcementsApi.list({ page: page.value, pageSize })
    if (version !== loadVersion) return
    data.value = result
  } catch (err) {
    if (version !== loadVersion) return
    error.value = describeError(err)
  } finally {
    if (version === loadVersion) loading.value = false
  }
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

function openEdit(item: AnnouncementItem): void {
  editing.value = item
  formError.value = ''
  formOpen.value = true
}

function closeForm(): void {
  formOpen.value = false
  editing.value = null
  formError.value = ''
}

async function submitForm(
  payload: AnnouncementCreateRequest | AnnouncementUpdateRequest,
): Promise<void> {
  if (saving.value) return
  saving.value = true
  formError.value = ''
  try {
    if (editing.value) {
      await announcementsApi.update(editing.value.id, payload)
      toast.show('公告已更新')
    } else {
      await announcementsApi.create(payload as AnnouncementCreateRequest)
      toast.show('公告已发布')
    }
    closeForm()
    await load()
    void summary.refresh(true)
  } catch (err) {
    formError.value = describeError(err)
  } finally {
    saving.value = false
  }
}

async function remove(id: string): Promise<void> {
  if (deleting.value) return
  deleting.value = true
  try {
    await announcementsApi.remove(id)
    toast.show('已移入回收站')
    confirmDeleteId.value = null
    if (data.value && data.value.items.length === 1 && page.value > 1) page.value -= 1
    await load()
    void summary.refresh(true)
  } catch (err) {
    confirmDeleteId.value = null
    toast.show(describeError(err))
  } finally {
    deleting.value = false
  }
}

function onMore(item: AnnouncementItem, key: string): void {
  if (key === 'delete') confirmDeleteId.value = item.id
}

const rowMore: MoreAction[] = [{ key: 'delete', label: '移入回收站', danger: true }]

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader title="公告管理" :count-label="data ? `共 ${data.total} 条` : ''">
      <template #actions>
        <button class="btn btn-clay btn-sm" type="button" @click="openCreate">新建公告</button>
      </template>
    </AdminPageHeader>

    <div v-if="error" class="form-error">{{ error }}</div>
    <LoadingState v-else-if="loading" />
    <EmptyState v-else-if="!data || data.items.length === 0" title="还没有公告" hint="点击右上角「新建公告」发布第一条。" />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(i) => i.id"
      :has-actions="true"
      detail-title="公告详情"
    >
      <template #cell-title="{ row }">
        <RouterLink class="title-link" :to="{ name: 'announcement-detail', params: { id: contentPathId(row) } }">
          {{ row.title }}
        </RouterLink>
      </template>

      <template #cell-pinned="{ row }">
        <span class="badge" :class="row.pinned ? 'badge-state-open' : 'badge-closed'">
          {{ row.pinned ? '置顶' : '普通' }}
        </span>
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
          <button class="btn btn-sm btn-secondary" type="button" @click="openEdit(row)">编辑</button>
          <AdminMoreMenu :actions="rowMore" @select="(key) => onMore(row, key)" />
        </template>
      </template>

      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>

    <!-- 右侧抽屉：新建/编辑公告 -->
    <AdminDrawer
      v-if="formOpen"
      :title="editing ? '编辑公告' : '新建公告'"
      wide
      @close="closeForm"
    >
      <AnnouncementForm
        :mode="editing ? 'edit' : 'create'"
        :initial="formInitial"
        :busy="saving"
        :error="formError"
        @submit="submitForm"
        @cancel="closeForm"
      />
    </AdminDrawer>
  </div>
</template>

<style scoped>
.title-link {
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.title-link:hover {
  color: var(--clay-dark);
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
