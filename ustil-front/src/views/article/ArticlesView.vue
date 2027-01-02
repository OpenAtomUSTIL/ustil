<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { announcementsApi, articlesApi, tagsApi } from '@/api/request'
import type { AnnouncementItem, ArticleListItem, TagItem } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { contentPathId } from '@/utils/content-path'
import { timeAgo } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import ArticleCard from '@/components/ArticleCard.vue'
import BasePagination from '@/components/BasePagination.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import PageHeader from '@/components/layout/PageHeader.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const items = ref<ArticleListItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const tag = ref('')
const loading = ref(true)
const error = ref('')

const hotTags = ref<TagItem[]>([])
const recentAnnouncements = ref<AnnouncementItem[]>([])

function queryPage(): number {
  const raw = Number(route.query.page ?? 1)
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1
}

function queryKeyword(): string {
  return typeof route.query.keyword === 'string' ? route.query.keyword : ''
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
    const result = await articlesApi.list({
      page: queryPage(),
      pageSize,
      keyword: queryKeyword() || undefined,
      tag: queryTag() || undefined,
    })
    if (version !== loadVersion) return
    items.value = result.items
    total.value = result.total
    page.value = result.page
    keyword.value = queryKeyword()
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
  const [tagRes, annRes] = await Promise.allSettled([
    tagsApi.list(),
    announcementsApi.list({ page: 1, pageSize: 3 }),
  ])
  if (tagRes.status === 'fulfilled') {
    hotTags.value = [...tagRes.value].sort((a, b) => b.count - a.count).slice(0, 12)
  }
  if (annRes.status === 'fulfilled') {
    recentAnnouncements.value = annRes.value.items
  }
}

function search(): void {
  void router.push({
    name: 'articles',
    query: { keyword: keyword.value.trim() || undefined, tag: queryTag() || undefined, page: 1 },
  })
}

function selectTag(nextTag: string): void {
  void router.push({
    name: 'articles',
    query: { keyword: queryKeyword() || undefined, tag: nextTag || undefined, page: 1 },
  })
}

function clearTag(): void {
  selectTag('')
}

function clearAll(): void {
  keyword.value = ''
  void router.push({ name: 'articles', query: { page: 1 } })
}

function changePage(next: number): void {
  void router.push({
    name: 'articles',
    query: { keyword: queryKeyword() || undefined, tag: queryTag() || undefined, page: next },
  })
}

watch(() => route.fullPath, load)
onMounted(() => {
  void load()
  void loadRail()
})
</script>

<template>
  <ContentLayout variant="list">
    <PageHeader title="文章" :count-label="`共 ${total} 篇`" subtitle="社区的技术长文、周报与工程复盘。">
      <template #actions>
        <RouterLink v-if="auth.canPublishArticle" class="btn btn-clay" :to="{ name: 'article-new' }">
          写文章
        </RouterLink>
      </template>
    </PageHeader>

    <!-- 统一响应式列表工具条：搜索框 + 已选标签合并单行 -->
    <div class="unified-toolbar">
      <form class="search-box" role="search" @submit.prevent="search">
        <input v-model="keyword" type="search" :maxlength="KEYWORD_MAX" placeholder="搜索文章标题或内容…" aria-label="搜索文章">
        <button class="btn btn-secondary" type="submit">搜索</button>
      </form>

      <div v-if="tag" class="toolbar-filters">
        <span class="tag-filter">
          标签：# {{ tag }}
          <button type="button" class="tag-clear" aria-label="清除标签筛选" @click="clearTag">×</button>
        </span>
      </div>
    </div>

    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <p>
        <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
      </p>
    </EmptyState>
    <EmptyState v-else-if="items.length === 0" title="没有找到匹配的文章" hint="换个关键词，或者稍后再来。">
      <p v-if="keyword || tag">
        <button class="btn btn-secondary" type="button" @click="clearAll">清除筛选</button>
      </p>
    </EmptyState>
    <div v-else class="topic-list">
      <ArticleCard v-for="article in items" :key="article.id" :article="article" />
    </div>

    <BasePagination
      v-if="!loading && !error && total > 0"
      :page="page"
      :page-size="pageSize"
      :total="total"
      @change="changePage"
    />

    <template #aside>
      <ContextRailCard title="快捷入口">
        <div class="rail-btn-stack">
          <RouterLink v-if="auth.canPublishArticle" class="btn btn-clay btn-sm" :to="{ name: 'article-new' }">
            发布新文章
          </RouterLink>
          <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'my-articles' }">
            我的文章
          </RouterLink>
          <RouterLink
            v-if="auth.user?.username"
            class="btn btn-ghost btn-sm"
            :to="{ name: 'user-profile', params: { id: auth.user.username } }"
          >
            我的个人主页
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

      <ContextRailCard title="最新公告" action-label="全部 →" :action-to="{ name: 'announcements' }">
        <div v-if="recentAnnouncements.length === 0" class="rail-empty">暂无公告</div>
        <ul v-else class="rail-mini-list">
          <li v-for="ann in recentAnnouncements" :key="ann.id">
            <RouterLink
              class="rail-mini-item"
              :to="{ name: 'announcement-detail', params: { id: contentPathId(ann) } }"
            >
              <span class="rail-mini-title">{{ ann.title }}</span>
              <span class="rail-mini-meta">{{ timeAgo(ann.createdAt) }}</span>
            </RouterLink>
          </li>
        </ul>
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

.toolbar-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.rail-btn-stack {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.rail-btn-stack .btn {
  justify-content: flex-start;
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
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.4rem 0.5rem;
  border-radius: var(--br-8);
  transition: background var(--t-fast) var(--ease);
}

.rail-mini-item:hover {
  background: var(--bg-sunken);
}

.rail-mini-title {
  font-size: var(--fs-meta);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rail-mini-meta {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}
</style>
