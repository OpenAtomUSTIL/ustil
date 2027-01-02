<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { issuesApi, tagsApi } from '@/api/request'
import type { IssueListItem, IssueStatus, TagItem } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { KEYWORD_MAX } from '@/utils/limits'
import BasePagination from '@/components/BasePagination.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import IssueCard from '@/components/IssueCard.vue'
import LoadingState from '@/components/LoadingState.vue'
import PageHeader from '@/components/layout/PageHeader.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const items = ref<IssueListItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const status = ref<IssueStatus | ''>('')
const tag = ref('')
const loading = ref(true)
const error = ref('')

const statusCounts = ref<Record<IssueStatus | 'ALL', number | null>>({
  ALL: null,
  OPEN: null,
  ANSWERED: null,
  ON_HOLD: null,
})
const hotTags = ref<TagItem[]>([])

const STATUS_FILTERS: Array<{ value: IssueStatus | ''; label: string }> = [
  { value: '', label: '全部' },
  { value: 'OPEN', label: '未解决' },
  { value: 'ANSWERED', label: '已解答' },
  { value: 'ON_HOLD', label: '搁置' },
]

function queryPage(): number {
  const raw = Number(route.query.page ?? 1)
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1
}

function queryKeyword(): string {
  return typeof route.query.keyword === 'string' ? route.query.keyword : ''
}

function queryStatus(): IssueStatus | '' {
  const raw = route.query.status
  return raw === 'OPEN' || raw === 'ANSWERED' || raw === 'ON_HOLD' ? raw : ''
}

function queryTag(): string {
  return typeof route.query.tag === 'string' ? route.query.tag : ''
}

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await issuesApi.list({
      page: queryPage(),
      pageSize,
      keyword: queryKeyword() || undefined,
      status: queryStatus() || undefined,
      tag: queryTag() || undefined,
    })
    if (version !== loadVersion) return
    items.value = result.items
    total.value = result.total
    page.value = result.page
    keyword.value = queryKeyword()
    status.value = queryStatus()
    tag.value = queryTag()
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

async function loadRail(): Promise<void> {
  const [allRes, openRes, ansRes, holdRes, tagRes] = await Promise.allSettled([
    issuesApi.list({ page: 1, pageSize: 1 }),
    issuesApi.list({ page: 1, pageSize: 1, status: 'OPEN' }),
    issuesApi.list({ page: 1, pageSize: 1, status: 'ANSWERED' }),
    issuesApi.list({ page: 1, pageSize: 1, status: 'ON_HOLD' }),
    tagsApi.list(),
  ])
  statusCounts.value = {
    ALL: allRes.status === 'fulfilled' ? allRes.value.total : null,
    OPEN: openRes.status === 'fulfilled' ? openRes.value.total : null,
    ANSWERED: ansRes.status === 'fulfilled' ? ansRes.value.total : null,
    ON_HOLD: holdRes.status === 'fulfilled' ? holdRes.value.total : null,
  }
  if (tagRes.status === 'fulfilled') {
    hotTags.value = [...tagRes.value].sort((a, b) => b.count - a.count).slice(0, 12)
  }
}

function applyQuery(nextStatus: IssueStatus | '', nextPage = 1, nextTag = queryTag()): void {
  void router.push({
    name: 'issues',
    query: {
      keyword: keyword.value.trim() || undefined,
      status: nextStatus || undefined,
      tag: nextTag || undefined,
      page: nextPage,
    },
  })
}

function search(): void {
  applyQuery(status.value)
}

function selectTag(nextTag: string): void {
  applyQuery(status.value, 1, nextTag)
}

function clearTag(): void {
  applyQuery(status.value, 1, '')
}

function changePage(next: number): void {
  applyQuery(status.value, next)
}

watch(() => route.fullPath, load)
onMounted(() => {
  void load()
  void loadRail()
})
</script>

<template>
  <ContentLayout variant="list">
    <PageHeader title="讨论" :count-label="`共 ${total} 条`" subtitle="提问、答疑与开放技术讨论。">
      <template #actions>
        <RouterLink v-if="auth.canCreateIssue" class="btn btn-clay" :to="{ name: 'issue-new' }">
          发起讨论
        </RouterLink>
      </template>
    </PageHeader>

    <!-- 统一响应式列表工具条：搜索框 + 状态 chips + 已选标签合并单行 -->
    <div class="unified-toolbar">
      <form class="search-box" role="search" @submit.prevent="search">
        <input v-model="keyword" type="search" :maxlength="KEYWORD_MAX" placeholder="搜索讨论标题…" aria-label="搜索讨论">
        <button class="btn btn-secondary" type="submit">搜索</button>
      </form>

      <div class="filter-bar" role="tablist" aria-label="状态筛选">
        <button
          v-for="filter in STATUS_FILTERS"
          :key="filter.value"
          class="chip"
          :class="{ active: status === filter.value }"
          type="button"
          role="tab"
          :aria-selected="status === filter.value"
          @click="applyQuery(filter.value)"
        >
          {{ filter.label }}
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
    <EmptyState v-else-if="items.length === 0" title="没有找到匹配的讨论" hint="换个关键词或筛选条件。">
      <RouterLink v-if="auth.canCreateIssue" class="btn btn-secondary" :to="{ name: 'issue-new' }">发起一个新讨论</RouterLink>
    </EmptyState>
    <div v-else class="topic-list">
      <IssueCard v-for="issue in items" :key="issue.id" :issue="issue" />
    </div>

    <BasePagination
      v-if="!loading && !error && total > 0"
      :page="page"
      :page-size="pageSize"
      :total="total"
      @change="changePage"
    />

    <template #aside>
      <ContextRailCard title="讨论状态概览">
        <div class="status-overview">
          <button
            v-for="item in [
              { value: '' as IssueStatus | '', label: '全部讨论', count: statusCounts.ALL },
              { value: 'OPEN' as IssueStatus | '', label: '未解决', count: statusCounts.OPEN },
              { value: 'ANSWERED' as IssueStatus | '', label: '已解答', count: statusCounts.ANSWERED },
              { value: 'ON_HOLD' as IssueStatus | '', label: '搁置', count: statusCounts.ON_HOLD },
            ]"
            :key="item.label"
            class="status-row"
            :class="{ active: status === item.value }"
            type="button"
            @click="applyQuery(item.value)"
          >
            <span>{{ item.label }}</span>
            <strong>{{ item.count ?? '—' }}</strong>
          </button>
        </div>
        <div v-if="auth.canCreateIssue" class="rail-cta">
          <RouterLink class="btn btn-clay btn-sm rail-full-btn" :to="{ name: 'issue-new' }">
            发起新讨论
          </RouterLink>
        </div>
      </ContextRailCard>

      <ContextRailCard title="热门标签">
        <div v-if="hotTags.length === 0" class="rail-empty">暂无标签</div>
        <div v-else class="rail-tags">
          <button
            v-for="t in hotTags"
            :key="t.id"
            class="chip rail-tag-chip"
            :class="{ active: tag === t.name }"
            type="button"
            @click="selectTag(tag === t.name ? '' : t.name)"
          >
            #{{ t.name }}<span class="n">{{ t.count }}</span>
          </button>
        </div>
      </ContextRailCard>
    </template>
  </ContentLayout>
</template>

<style scoped>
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

.toolbar-filters {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.status-overview {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.7rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  transition: border-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.status-row:hover,
.status-row.active {
  border-color: var(--tint-clay-bd);
  background: var(--tint-clay-bg);
  color: var(--clay-dark);
}

.status-row strong {
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}

.rail-cta {
  margin-top: 0.85rem;
}

.rail-full-btn {
  width: 100%;
}

.rail-empty {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.rail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.rail-tag-chip {
  font-size: var(--fs-small);
  padding: 0.28rem 0.7rem;
}
</style>
