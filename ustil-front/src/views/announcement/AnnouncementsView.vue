<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { announcementsApi } from '@/api/request'
import type { AnnouncementItem } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { timeAgo } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import BasePagination from '@/components/BasePagination.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import PageHeader from '@/components/layout/PageHeader.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const items = ref<AnnouncementItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const loading = ref(true)
const error = ref('')
const pinnedItems = ref<AnnouncementItem[]>([])

function queryPage(): number {
  const raw = Number(route.query.page ?? 1)
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1
}

function queryKeyword(): string {
  return typeof route.query.keyword === 'string' ? route.query.keyword : ''
}

function excerpt(content: string): string {
  const text = content.replace(/[#>*`_\-[\]()!]/g, ' ').replace(/\s+/g, ' ').trim()
  return text.length > 100 ? `${text.slice(0, 100)}…` : text
}

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await announcementsApi.list({
      page: queryPage(),
      pageSize,
      keyword: queryKeyword() || undefined,
    })
    if (version !== loadVersion) return
    items.value = result.items
    total.value = result.total
    page.value = result.page
    keyword.value = queryKeyword()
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

async function loadPinned(): Promise<void> {
  try {
    const result = await announcementsApi.list({ page: 1, pageSize: 20 })
    pinnedItems.value = result.items.filter((item) => item.pinned).slice(0, 5)
  } catch {
    pinnedItems.value = []
  }
}

function search(): void {
  void router.push({
    name: 'announcements',
    query: { keyword: keyword.value.trim() || undefined, page: 1 },
  })
}

function changePage(next: number): void {
  void router.push({
    name: 'announcements',
    query: { keyword: queryKeyword() || undefined, page: next },
  })
}

watch(() => route.fullPath, load)
onMounted(() => {
  void load()
  void loadPinned()
})
</script>

<template>
  <ContentLayout variant="list">
    <PageHeader title="公告栏" :count-label="`共 ${total} 条`" subtitle="社区官方通知、活动安排与重要变更公告。">
      <template #actions>
        <RouterLink v-if="auth.canAccessAdmin" class="btn btn-clay" :to="{ name: 'announcement-new' }">
          发布公告
        </RouterLink>
      </template>
    </PageHeader>

    <div class="unified-toolbar">
      <form class="search-box" role="search" @submit.prevent="search">
        <input v-model="keyword" type="search" :maxlength="KEYWORD_MAX" placeholder="搜索公告标题或内容…" aria-label="搜索公告">
        <button class="btn btn-secondary" type="submit">搜索</button>
      </form>
    </div>

    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>
    <EmptyState v-else-if="items.length === 0" title="没有找到公告" hint="换个关键词，或者稍后再来。">
      <button v-if="keyword" class="btn btn-secondary" type="button" @click="keyword = ''; search()">清除筛选</button>
    </EmptyState>
    <div v-else class="topic-list">
      <div v-for="item in items" :key="item.id" class="topic-card">
        <div class="tc-top">
          <span v-if="item.pinned" class="tag tag-cat" data-tone="clay">置顶</span>
          <span class="tag tag-cat" data-tone="sky">公告</span>
        </div>
        <h3>
          <RouterLink class="tc-title-link" :to="{ name: 'announcement-detail', params: { id: contentPathId(item) } }">
            {{ item.title }}
          </RouterLink>
        </h3>
        <p class="tc-excerpt">{{ excerpt(item.content) }}</p>
        <div class="tc-meta">
          <RouterLink class="who" :to="{ name: 'user-profile', params: { id: item.authorUsername } }">
            {{ item.authorName }}
          </RouterLink>
          <span class="num">{{ timeAgo(item.createdAt) }}</span>
        </div>
      </div>
    </div>

    <BasePagination
      v-if="!loading && !error && total > 0"
      :page="page"
      :page-size="pageSize"
      :total="total"
      @change="changePage"
    />

    <template #aside>
      <ContextRailCard title="置顶公告">
        <div v-if="pinnedItems.length === 0" class="rail-empty">当前没有置顶公告。</div>
        <ul v-else class="rail-mini-list">
          <li v-for="item in pinnedItems" :key="item.id">
            <RouterLink
              class="rail-mini-item"
              :to="{ name: 'announcement-detail', params: { id: contentPathId(item) } }"
            >
              <span class="rail-mini-badge">置顶</span>
              <span class="rail-mini-title">{{ item.title }}</span>
            </RouterLink>
          </li>
        </ul>
      </ContextRailCard>

      <ContextRailCard title="相关入口">
        <div class="rail-link-stack">
          <RouterLink class="rail-nav-item" :to="{ name: 'articles' }">社区文章 →</RouterLink>
          <RouterLink class="rail-nav-item" :to="{ name: 'issues' }">开放讨论 →</RouterLink>
          <RouterLink class="rail-nav-item" :to="{ name: 'resources' }">学习资料库 →</RouterLink>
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

.rail-empty {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.rail-mini-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.rail-mini-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  transition: background var(--t-fast) var(--ease);
}

.rail-mini-item:hover {
  background: var(--tint-clay-bg);
}

.rail-mini-badge {
  flex: none;
  font-size: 0.68rem;
  padding: 0.08rem 0.42rem;
  border-radius: var(--br-pill);
  background: var(--tint-clay-bg);
  color: var(--clay-dark);
  border: var(--bw-sm) solid var(--tint-clay-bd);
}

.rail-mini-title {
  font-size: var(--fs-meta);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rail-link-stack {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.rail-nav-item {
  padding: 0.45rem 0.6rem;
  border-radius: var(--br-8);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  background: var(--bg-sunken);
  transition: color var(--t-fast) var(--ease);
}

.rail-nav-item:hover {
  color: var(--clay-dark);
}
</style>
