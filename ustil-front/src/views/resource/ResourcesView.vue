<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { resourcesApi } from '@/api/request'
import type { Page, ResourceCategory, ResourceItem, ResourceSort } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { timeAgo } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import {
  RESOURCE_CATEGORIES,
  RESOURCE_CATEGORY_LABELS,
  RESOURCE_CATEGORY_TONES,
  RESOURCE_SORT_OPTIONS,
  isResourceCategory,
  isResourceSort,
  resourceAttachmentDownloadUrl,
  resourceExcerpt,
} from '@/utils/resources'
import AiQuickCard from '@/components/AiQuickCard.vue'
import BasePagination from '@/components/BasePagination.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TagsChips from '@/components/TagsChips.vue'

type ResourceViewMode = 'all' | 'mine' | 'pending'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const items = ref<ResourceItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const category = ref<ResourceCategory | ''>('')
const tag = ref('')
const sort = ref<ResourceSort>('latest')
const viewMode = ref<ResourceViewMode>('all')
const loading = ref(true)
const error = ref('')
const confirmDeleteId = ref<string | null>(null)
const deleting = ref(false)
const busyId = ref<string | null>(null)
const rejectTarget = ref<ResourceItem | null>(null)
const rejectNote = ref('')
const pendingTotal = ref(0)
const categoryCounts = ref<Record<string, number | null>>({})

const CATEGORY_TABS: Array<{ value: ResourceCategory | ''; label: string }> = [
  { value: '', label: '全部' },
  ...RESOURCE_CATEGORIES.map((value) => ({ value, label: RESOURCE_CATEGORY_LABELS[value] })),
]

const viewModes = computed<Array<{ value: ResourceViewMode; label: string; count?: number }>>(() => {
  const list: Array<{ value: ResourceViewMode; label: string; count?: number }> = [
    { value: 'all', label: '全部资料' },
  ]
  if (auth.canSubmitResource) {
    list.push({ value: 'mine', label: '我的投稿' })
  }
  if (auth.canManageResources) {
    list.push({ value: 'pending', label: '待审投稿', count: pendingTotal.value })
  }
  return list
})

const pageTitle = computed(() => {
  if (viewMode.value === 'mine') return '我的资料投稿'
  if (viewMode.value === 'pending') return '待审资料投稿'
  return '资料库'
})

const pageSubtitle = computed(() => {
  if (viewMode.value === 'mine') return '查看你提交资料的审核状态，未通过或待审条目可随时修改。'
  if (viewMode.value === 'pending') return '审核社区成员提交的新资料，通过后立即在资料库公开。'
  return '精选学习路线、教程课程、开源仓库、竞赛 CTF、技术文档、电子书、题库与开发工具。'
})

function queryPage(): number {
  const raw = Number(route.query.page ?? 1)
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1
}

function queryKeyword(): string {
  return typeof route.query.keyword === 'string' ? route.query.keyword : ''
}

function queryCategory(): ResourceCategory | '' {
  return isResourceCategory(route.query.category) ? route.query.category : ''
}

function queryTag(): string {
  return typeof route.query.tag === 'string' ? route.query.tag : ''
}

function querySort(): ResourceSort {
  return isResourceSort(route.query.sort) ? route.query.sort : 'latest'
}

function queryView(): ResourceViewMode {
  const raw = route.query.view
  if (raw === 'mine' && auth.canSubmitResource) return 'mine'
  if (raw === 'pending' && auth.canManageResources) return 'pending'
  return 'all'
}

/** 入口显隐仅为体验优化，权限以后端为准 */
function canEdit(item: ResourceItem): boolean {
  if (auth.canManageResources) return true
  if (!auth.user || auth.user.id !== item.creatorId) return false
  if (auth.role === 'MEMBER') return item.status !== 'PUBLISHED'
  return auth.role === 'ALUMNI'
}

function canDelete(item: ResourceItem): boolean {
  if (auth.canManageResources) return true
  if (!auth.user || auth.user.id !== item.creatorId) return false
  if (auth.role === 'MEMBER') return item.status !== 'PUBLISHED'
  return auth.role === 'ALUMNI'
}

let loadVersion = 0

async function loadCounts(): Promise<void> {
  try {
    const counts = await resourcesApi.getCategoryCounts()
    const sum = RESOURCE_CATEGORIES.reduce((acc, cat) => acc + (counts[cat] ?? 0), 0)
    categoryCounts.value = { ALL: sum, ...counts }
  } catch {
    categoryCounts.value = {}
  }
  if (auth.canManageResources) {
    try {
      const pending = await resourcesApi.listPending({ page: 1, pageSize: 1 })
      pendingTotal.value = pending.total
    } catch {
      pendingTotal.value = 0
    }
  }
}

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  confirmDeleteId.value = null
  try {
    const currentView = queryView()
    viewMode.value = currentView
    let result: Page<ResourceItem>
    if (currentView === 'mine') {
      result = await resourcesApi.listMine({ page: queryPage(), pageSize })
    } else if (currentView === 'pending') {
      result = await resourcesApi.listPending({ page: queryPage(), pageSize })
    } else {
      result = await resourcesApi.list({
        page: queryPage(),
        pageSize,
        keyword: queryKeyword() || undefined,
        category: queryCategory() || undefined,
        tag: queryTag() || undefined,
        sort: querySort(),
      })
    }
    if (version !== loadVersion) return
    items.value = result.items
    total.value = result.total
    page.value = result.page
    keyword.value = queryKeyword()
    category.value = queryCategory()
    tag.value = queryTag()
    sort.value = querySort()
  } catch (err) {
    if (version !== loadVersion) return
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    error.value = describeError(err)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

function pushQuery(next: {
  view?: ResourceViewMode
  category?: ResourceCategory | ''
  keyword?: string
  tag?: string
  sort?: ResourceSort
  page?: number
}): void {
  const nextView = next.view ?? viewMode.value
  void router.push({
    name: 'resources',
    query: {
      view: nextView !== 'all' ? nextView : undefined,
      category: nextView === 'all' ? ((next.category ?? category.value) || undefined) : undefined,
      keyword: nextView === 'all' ? ((next.keyword ?? queryKeyword()) || undefined) : undefined,
      tag: nextView === 'all' ? ((next.tag ?? queryTag()) || undefined) : undefined,
      sort: nextView === 'all' && (next.sort ?? sort.value) !== 'latest' ? (next.sort ?? sort.value) : undefined,
      page: next.page ?? 1,
    },
  })
}

function selectView(nextView: ResourceViewMode): void {
  rejectTarget.value = null
  pushQuery({ view: nextView, page: 1 })
}

function search(): void {
  pushQuery({ keyword: keyword.value.trim(), page: 1 })
}

function selectCategory(value: ResourceCategory | ''): void {
  pushQuery({ category: value, page: 1 })
}

function selectSort(event: Event): void {
  const val = (event.target as HTMLSelectElement).value
  if (isResourceSort(val)) pushQuery({ sort: val, page: 1 })
}

function clearTag(): void {
  pushQuery({ tag: '', page: 1 })
}

function changePage(next: number): void {
  pushQuery({ page: next })
}

async function togglePin(item: ResourceItem): Promise<void> {
  if (busyId.value || !auth.canManageResources) return
  busyId.value = item.id
  try {
    const updated = await resourcesApi.setPinned(item.id, !item.pinned)
    toast.show(updated.pinned ? '已置顶推荐' : '已取消置顶')
    await load()
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    busyId.value = null
  }
}

async function approveSubmission(item: ResourceItem): Promise<void> {
  if (busyId.value || !auth.canManageResources) return
  busyId.value = item.id
  try {
    await resourcesApi.review(item.id, { action: 'approve' })
    toast.show(`已通过「${item.title}」并公开发布`)
    await Promise.all([load(), loadCounts()])
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    busyId.value = null
  }
}

async function confirmReject(): Promise<void> {
  if (!rejectTarget.value || busyId.value) return
  const note = rejectNote.value.trim()
  if (!note) {
    toast.show('请填写驳回原因')
    return
  }
  busyId.value = rejectTarget.value.id
  try {
    await resourcesApi.review(rejectTarget.value.id, { action: 'reject', note })
    toast.show('已驳回该资料投稿并通知作者')
    rejectTarget.value = null
    rejectNote.value = ''
    await Promise.all([load(), loadCounts()])
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    busyId.value = null
  }
}

async function remove(id: string): Promise<void> {
  if (deleting.value) return
  deleting.value = true
  try {
    await resourcesApi.remove(id)
    toast.show('已移入回收站')
    confirmDeleteId.value = null
    if (items.value.length === 1 && page.value > 1) page.value -= 1
    await Promise.all([load(), loadCounts()])
  } catch (err) {
    confirmDeleteId.value = null
    toast.show(describeError(err))
  } finally {
    deleting.value = false
  }
}

watch(() => route.fullPath, load)
onMounted(() => {
  void load()
  void loadCounts()
})
</script>

<template>
  <ContentLayout variant="list">
    <PageHeader :title="pageTitle" :count-label="`共 ${total} 条`" :subtitle="pageSubtitle">
      <template #actions>
        <RouterLink v-if="auth.canSubmitResource" class="btn btn-clay" :to="{ name: 'resource-new' }">
          {{ auth.role === 'MEMBER' ? '投稿资料' : '收录新资料' }}
        </RouterLink>
      </template>
    </PageHeader>

    <!-- 视图切换（全部 / 我的投稿 / 待审投稿） -->
    <div v-if="viewModes.length > 1" class="view-tabs" role="tablist" aria-label="资料视图">
      <button
        v-for="tab in viewModes"
        :key="tab.value"
        class="view-tab"
        :class="{ active: viewMode === tab.value }"
        type="button"
        role="tab"
        :aria-selected="viewMode === tab.value"
        @click="selectView(tab.value)"
      >
        <span>{{ tab.label }}</span>
        <span v-if="tab.count && tab.count > 0" class="tab-pill">{{ tab.count }}</span>
      </button>
    </div>

    <!-- 搜索 + 排序 + 9 分类筛选条（仅在「全部资料」显示） -->
    <div v-if="viewMode === 'all'" class="unified-toolbar">
      <form class="search-box" role="search" @submit.prevent="search">
        <input
          v-model="keyword"
          type="search"
          :maxlength="KEYWORD_MAX"
          placeholder="搜索资料标题、介绍或贡献者…"
          aria-label="搜索资料"
        >
        <button class="btn btn-secondary" type="submit">搜索</button>
      </form>

      <label class="sort-select">
        <span class="sr-only">排序方式</span>
        <select :value="sort" aria-label="排序方式" @change="selectSort">
          <option v-for="opt in RESOURCE_SORT_OPTIONS" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
      </label>

      <div class="filter-bar" role="tablist" aria-label="分类筛选">
        <button
          v-for="tab in CATEGORY_TABS"
          :key="tab.value"
          class="chip"
          :class="{ active: category === tab.value }"
          type="button"
          role="tab"
          :aria-selected="category === tab.value"
          @click="selectCategory(tab.value)"
        >
          {{ tab.label }}
          <span v-if="categoryCounts[tab.value || 'ALL'] !== undefined && categoryCounts[tab.value || 'ALL'] !== null" class="chip-count">
            {{ categoryCounts[tab.value || 'ALL'] }}
          </span>
        </button>
      </div>

      <div v-if="tag" class="toolbar-filters">
        <span class="tag-filter">
          标签：# {{ tag }}
          <button type="button" class="tag-clear" aria-label="清除标签筛选" @click="clearTag">×</button>
        </span>
      </div>
    </div>

    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>
    <EmptyState
      v-else-if="items.length === 0"
      :title="viewMode === 'pending' ? '暂无待审核的资料投稿' : viewMode === 'mine' ? '你还没有提交过资料' : '没有找到匹配的资料'"
      :hint="viewMode === 'pending' ? '成员提交新资料后会在此展示。' : viewMode === 'mine' ? '欢迎把优质学习路线、开源仓库或电子书分享给社区。' : '换个关键词、分类或标签试试。'"
    >
      <RouterLink v-if="viewMode === 'mine' && auth.canSubmitResource" class="btn btn-clay" :to="{ name: 'resource-new' }">
        去投稿第一条资料
      </RouterLink>
      <button
        v-else-if="viewMode === 'all'"
        class="btn btn-secondary"
        type="button"
        @click="keyword = ''; pushQuery({ keyword: '', category: '', tag: '', sort: 'latest' })"
      >
        清除筛选
      </button>
    </EmptyState>

    <div v-else class="topic-list">
      <article
        v-for="item in items"
        :key="item.id"
        class="topic-card"
        :class="{ 'is-pinned': item.pinned }"
      >
        <div class="tc-top">
          <span v-if="item.pinned" class="badge badge-clay">置顶</span>
          <span class="tag tag-cat" :data-tone="RESOURCE_CATEGORY_TONES[item.category] ?? 'peach'">
            {{ RESOURCE_CATEGORY_LABELS[item.category] ?? item.category }}
          </span>
          <span v-if="item.attachment" class="badge badge-plum">含附件</span>
          <StatusBadge v-if="item.status !== 'PUBLISHED' || viewMode !== 'all'" kind="resource" :value="item.status" />
          <TagsChips v-if="item.tags.length > 0" :tags="item.tags" target="resources" />
        </div>

        <h3 class="card-title">
          <RouterLink :to="{ name: 'resource-detail', params: { id: contentPathId(item) } }">
            {{ item.title }}
          </RouterLink>
        </h3>

        <p v-if="resourceExcerpt(item.description)" class="tc-excerpt">
          {{ resourceExcerpt(item.description) }}
        </p>

        <div v-if="item.status === 'REJECTED' && item.reviewNote" class="reject-reason">
          驳回原因：{{ item.reviewNote }}
        </div>

        <div class="tc-meta">
          <RouterLink class="who" :to="{ name: 'user-profile', params: { id: item.creatorUsername } }">
            {{ item.creatorName }}
          </RouterLink>
          <span class="num">{{ timeAgo(item.createdAt) }}</span>

          <RouterLink class="go-link" :to="{ name: 'resource-detail', params: { id: contentPathId(item) } }">
            详情 →
          </RouterLink>
          <a
            v-if="item.url"
            class="go-link"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            打开链接 ↗
          </a>
          <a
            v-if="item.attachment"
            class="go-link"
            :href="resourceAttachmentDownloadUrl(item.attachment.id)"
            target="_blank"
            rel="noopener"
          >
            下载附件（{{ item.attachment.originalName }}）
          </a>

          <!-- 审核队列快捷操作 -->
          <template v-if="viewMode === 'pending' && auth.canManageResources">
            <button
              class="btn btn-clay btn-sm"
              type="button"
              :disabled="busyId === item.id"
              @click="approveSubmission(item)"
            >
              通过
            </button>
            <button
              class="btn btn-secondary btn-sm"
              type="button"
              :disabled="busyId === item.id"
              @click="rejectTarget = item; rejectNote = ''"
            >
              驳回
            </button>
          </template>

          <!-- 常规管理操作 -->
          <template v-if="viewMode !== 'pending'">
            <button
              v-if="auth.canManageResources && item.status === 'PUBLISHED'"
              class="btn btn-ghost btn-sm"
              type="button"
              :disabled="busyId === item.id"
              @click="togglePin(item)"
            >
              {{ item.pinned ? '取消置顶' : '置顶' }}
            </button>
            <RouterLink
              v-if="canEdit(item)"
              class="btn btn-ghost btn-sm"
              :to="{ name: 'resource-edit', params: { id: contentPathId(item) } }"
            >
              {{ item.status === 'REJECTED' ? '修改重提' : '编辑' }}
            </RouterLink>
            <button v-if="canDelete(item)" class="btn btn-ghost btn-sm" type="button" @click="confirmDeleteId = item.id">
              删除
            </button>
          </template>
        </div>
      </article>
    </div>

    <BasePagination
      v-if="!loading && !error && total > pageSize"
      :page="page"
      :page-size="pageSize"
      :total="total"
      @change="changePage"
    />

    <!-- 驳回弹窗 -->
    <ConfirmModal
      v-if="rejectTarget"
      title="驳回资料投稿"
      :message="`请填写驳回「${rejectTarget.title}」的原因，作者将收到站内通知并可修改重提。`"
      confirm-text="确认驳回"
      :busy="busyId === rejectTarget.id"
      @confirm="confirmReject"
      @cancel="rejectTarget = null"
    >
      <div class="reject-modal-field">
        <input
          v-model="rejectNote"
          type="text"
          maxlength="500"
          placeholder="例如：链接无法访问 / 请补充更清晰的资料说明"
          @keyup.enter="confirmReject"
        >
      </div>
    </ConfirmModal>

    <ConfirmModal
      v-if="confirmDeleteId !== null"
      title="确认删除？"
      message="删除后可在后台回收站恢复"
      confirm-text="删除"
      :busy="deleting"
      @confirm="confirmDeleteId !== null && remove(confirmDeleteId)"
      @cancel="confirmDeleteId = null"
    />

    <template #aside>
      <ContextRailCard v-if="auth.canSubmitResource" title="资料共建">
        <p class="rail-desc">
          {{ auth.role === 'MEMBER'
            ? '欢迎投稿优质学习路线、开源仓库、竞赛靶场或离线电子书。成员投稿经负责人审核后公开。'
            : '你发布的资料将直接进入社区资料库与 AI 知识库，帮助同学更快找到好资源。' }}
        </p>
        <div class="rail-btns">
          <RouterLink class="btn btn-clay btn-sm rail-full-btn" :to="{ name: 'resource-new' }">
            {{ auth.role === 'MEMBER' ? '投稿新资料' : '收录新资料' }}
          </RouterLink>
          <button
            class="btn btn-secondary btn-sm rail-full-btn"
            type="button"
            @click="selectView(viewMode === 'mine' ? 'all' : 'mine')"
          >
            {{ viewMode === 'mine' ? '返回全部资料' : '查看我的投稿' }}
          </button>
          <button
            v-if="auth.canManageResources && pendingTotal > 0"
            class="btn btn-outline btn-sm rail-full-btn"
            type="button"
            @click="selectView(viewMode === 'pending' ? 'all' : 'pending')"
          >
            {{ viewMode === 'pending' ? '返回全部资料' : `待审核投稿（${pendingTotal}）` }}
          </button>
        </div>
      </ContextRailCard>

      <ContextRailCard title="分类导航与统计">
        <div class="cat-overview">
          <button
            v-for="tab in CATEGORY_TABS"
            :key="tab.value || 'ALL'"
            class="cat-row"
            :class="{ active: viewMode === 'all' && category === tab.value }"
            type="button"
            @click="selectView('all'); selectCategory(tab.value)"
          >
            <span>{{ tab.label }}</span>
            <strong>{{ categoryCounts[tab.value || 'ALL'] ?? '—' }}</strong>
          </button>
        </div>
      </ContextRailCard>

      <AiQuickCard
        v-if="auth.canUseAi"
        title="AI 资料推荐"
        description="不清楚该从哪里开始学？让 AI 基于站内资料库为你推荐学习路线与必读文档。"
        :suggestions="[
          '社区资料库里有哪些适合入门计算机基础的学习路线？',
          '有哪些值得推荐的 CTF 和开源实战资源？',
        ]"
      />
    </template>
  </ContentLayout>
</template>

<style scoped>
.view-tabs {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
  border-bottom: var(--bw-sm) solid var(--border);
  padding-bottom: 0.55rem;
}

.view-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.85rem;
  border-radius: var(--br-8);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--ink-muted);
  transition: background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.view-tab:hover {
  background: var(--bg-sunken);
  color: var(--ink);
}

.view-tab.active {
  background: var(--tint-clay-bg);
  color: var(--clay-dark);
  font-weight: var(--fw-semibold);
}

.tab-pill {
  font-size: 0.72rem;
  padding: 0.05rem 0.42rem;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-variant-numeric: tabular-nums;
}

.unified-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
  margin-bottom: 1.35rem;
}

.unified-toolbar .filter-bar {
  margin-bottom: 0;
}

.sort-select select {
  min-height: 2.35rem;
  padding: 0.35rem 0.7rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  color: var(--ink);
  font-size: var(--fs-small);
}

.chip-count {
  font-size: 0.74rem;
  opacity: 0.75;
  margin-left: 0.2rem;
  font-variant-numeric: tabular-nums;
}

.toolbar-filters {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.topic-card.is-pinned {
  border-color: var(--tint-clay-bd);
}

.card-title a {
  color: inherit;
}

.card-title a:hover {
  color: var(--clay-dark);
}

.tc-excerpt {
  color: var(--ink-muted);
  font-size: var(--fs-small);
  line-height: 1.6;
  margin-top: 0.35rem;
}

.reject-reason {
  margin-top: 0.55rem;
  padding: 0.5rem 0.75rem;
  border-radius: var(--br-8);
  background: var(--error-bg);
  border: var(--bw-sm) solid var(--error-bd);
  font-size: var(--fs-small);
  color: var(--error);
}

.go-link {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  color: var(--clay-dark);
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
}

.go-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.rail-desc {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  line-height: 1.6;
  margin-bottom: 0.75rem;
}

.rail-btns {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.rail-full-btn {
  width: 100%;
}

.cat-overview {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.cat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.48rem 0.7rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  transition: border-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.cat-row:hover,
.cat-row.active {
  border-color: var(--tint-clay-bd);
  background: var(--tint-clay-bg);
  color: var(--clay-dark);
}

.cat-row strong {
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}

.reject-modal-field {
  margin-top: 0.75rem;
}

.reject-modal-field input {
  width: 100%;
}

@media (max-width: 820px) {
  .chip,
  .btn-sm {
    min-height: 2.5rem;
  }

  .tag-clear {
    width: 2.5rem;
    height: 2.5rem;
  }
}
</style>
