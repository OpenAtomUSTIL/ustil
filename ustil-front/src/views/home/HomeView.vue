<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import {
  announcementsApi,
  articlesApi,
  assignmentsApi,
  issuesApi,
  resourcesApi,
  tagsApi,
} from '@/api/request'
import type {
  AnnouncementItem,
  ArticleListItem,
  AssignmentItem,
  IssueListItem,
  ResourceItem,
  TagItem,
} from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useNotificationsStore } from '@/stores/notifications'
import { formatCountdown, roleLabel, timeAgo } from '@/utils/format'
import { RESOURCE_CATEGORY_LABELS } from '@/utils/resources'
import AiQuickCard from '@/components/AiQuickCard.vue'
import ArticleCard from '@/components/ArticleCard.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import IssueCard from '@/components/IssueCard.vue'
import LoadingState from '@/components/LoadingState.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const router = useRouter()
const auth = useAuthStore()
const notifications = useNotificationsStore()

const articles = ref<ArticleListItem[]>([])
const issues = ref<IssueListItem[]>([])
const announcements = ref<AnnouncementItem[]>([])
const assignments = ref<AssignmentItem[]>([])
const resources = ref<ResourceItem[]>([])
const tags = ref<TagItem[]>([])

const articleTotal = ref(0)
const issueTotal = ref(0)
const assignmentTotal = ref(0)

const feedTab = ref<'all' | 'articles' | 'issues'>('all')
const loading = ref(true)
const error = ref('')
const announcementLoading = ref(true)
const now = ref(Date.now())

let timer: number | undefined

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
})

const pinnedAnnouncements = computed(() => announcements.value.filter((a) => a.pinned))
const regularAnnouncements = computed(() => announcements.value.filter((a) => !a.pinned).slice(0, 3))

/** 进行中且尚未提交的作业（严格按后端返回 state / mySubmission 判定，倒计时仅展示） */
const upcomingAssignments = computed(() =>
  assignments.value
    .filter((a) => a.state === 'OPEN' && a.mySubmission === null)
    .sort((a, b) => new Date(a.deadlineAt).getTime() - new Date(b.deadlineAt).getTime())
    .slice(0, 3),
)

const featuredUpcoming = computed(() => upcomingAssignments.value[0] ?? null)

const topTags = computed(() => [...tags.value].sort((a, b) => b.count - a.count).slice(0, 12))

const unreadText = computed(() =>
  notifications.unreadCount > 99 ? '99+' : String(notifications.unreadCount),
)

async function loadAuthenticated(): Promise<void> {
  loading.value = true
  error.value = ''
  announcementLoading.value = true

  const [annRes, artRes, issRes, asgRes, resRes, tagRes] = await Promise.allSettled([
    announcementsApi.list({ page: 1, pageSize: 6 }),
    articlesApi.list({ page: 1, pageSize: 6 }),
    issuesApi.list({ page: 1, pageSize: 6 }),
    auth.canViewAssignments
      ? assignmentsApi.list({ page: 1, pageSize: 10 })
      : Promise.resolve(null),
    resourcesApi.list({ page: 1, pageSize: 4 }),
    tagsApi.list(),
  ])

  if (annRes.status === 'fulfilled') {
    announcements.value = annRes.value.items
  }
  announcementLoading.value = false

  if (artRes.status === 'fulfilled') {
    articles.value = artRes.value.items
    articleTotal.value = artRes.value.total
  } else if (isForbidden(artRes.reason)) {
    void router.push({ name: 'forbidden' })
    return
  } else {
    error.value = describeError(artRes.reason)
  }

  if (issRes.status === 'fulfilled') {
    issues.value = issRes.value.items
    issueTotal.value = issRes.value.total
  } else if (!error.value && issRes.status === 'rejected') {
    error.value = describeError(issRes.reason)
  }

  if (asgRes.status === 'fulfilled' && asgRes.value) {
    assignments.value = asgRes.value.items
    assignmentTotal.value = asgRes.value.total
  }

  if (resRes.status === 'fulfilled') {
    resources.value = resRes.value.items
  }

  if (tagRes.status === 'fulfilled') {
    tags.value = tagRes.value
  }

  loading.value = false
}

onMounted(async () => {
  await auth.ensureReady()
  if (!auth.isLoggedIn) {
    loading.value = false
    announcementLoading.value = false
    return
  }
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 60_000)
  await loadAuthenticated()
})

onBeforeUnmount(() => {
  if (timer !== undefined) window.clearInterval(timer)
})
</script>

<template>
  <!-- 未登录态：精简社区介绍 hero（零顶栏起点 + 清晰品牌锚点 + 登录/注册 CTA） -->
  <div v-if="!auth.isLoggedIn" class="guest-home">
    <section class="hero guest-hero">
      <div class="container">
        <div class="guest-hero-inner">
          <RouterLink class="brand guest-brand" :to="{ name: 'home' }" aria-label="USTIL 开放论坛 首页">
            <svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="3.1" fill="currentColor" />
              <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(28 16 16)" />
              <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(-28 16 16)" />
              <circle cx="27.2" cy="10.2" r="2.1" fill="currentColor" />
            </svg>
            <span>USTIL 开放论坛<small>OpenAtom Campus Chapter</small></span>
          </RouterLink>

          <p class="hero-kicker">开放原子 · USTIL 学生开源社区</p>
          <h1>把好奇心，<br>变成<em>能被用到</em>的东西</h1>
          <p class="hero-sub">
            USTIL 开放论坛是校园开源社区的公共讨论区：提问、协作、复盘、招新 —— 用开放的方式，把想法推进到有人在用。
          </p>

          <div class="hero-cta">
            <RouterLink class="btn btn-primary btn-lg" :to="{ name: 'login' }">登录社区</RouterLink>
            <RouterLink class="btn btn-outline btn-lg" :to="{ name: 'register' }">创建账号</RouterLink>
          </div>
        </div>
      </div>
    </section>

    <div class="container guest-features">
      <div class="entry-grid">
        <div class="entry-card">
          <h3>文章沉淀</h3>
          <p>社区的技术长文、周报与项目复盘，持续沉淀可复用的工程经验。</p>
        </div>
        <div class="entry-card">
          <h3>开放讨论</h3>
          <p>提问、答疑与协作交流，把每个问题讨论到底。</p>
        </div>
        <div class="entry-card">
          <h3>作业与资料库</h3>
          <p>实践练习任务与精选开源学习资源，循序渐进共同成长。</p>
        </div>
      </div>
    </div>
  </div>

  <!-- 已登录态：紧凑社区工作台首屏（零顶栏起点 + 双栏主信息流与上下文侧栏） -->
  <ContentLayout v-else variant="home">
    <!-- 顶部品牌锚点 + 欢迎与快捷操作条 -->
    <header class="wb-topbar">
      <div class="wb-brand-greet">
        <RouterLink class="brand wb-brand" :to="{ name: 'home' }" aria-label="USTIL 开放论坛 首页">
          <svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="3.1" fill="currentColor" />
            <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(28 16 16)" />
            <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(-28 16 16)" />
            <circle cx="27.2" cy="10.2" r="2.1" fill="currentColor" />
          </svg>
          <span>USTIL 开放论坛<small>OpenAtom Campus Chapter</small></span>
        </RouterLink>
        <div class="wb-greet-row">
          <h1 class="wb-greet">{{ greeting }}，{{ auth.user?.nickname }}</h1>
          <span v-if="auth.role" class="badge badge-role" :data-role="auth.role">
            {{ roleLabel(auth.role) }}
          </span>
        </div>
      </div>

      <div class="wb-actions">
        <RouterLink v-if="auth.canCreateIssue" class="btn btn-clay btn-sm" :to="{ name: 'issue-new' }">
          发起讨论
        </RouterLink>
        <RouterLink v-if="auth.canPublishArticle" class="btn btn-secondary btn-sm" :to="{ name: 'article-new' }">
          写文章
        </RouterLink>
        <RouterLink class="btn btn-ghost btn-sm" :to="{ name: 'resources' }">
          查资料
        </RouterLink>
      </div>
    </header>

    <!-- 轻量状态摘要条：社区计数 + 未读通知 + 进行中作业提醒 -->
    <section class="wb-pulse" aria-label="社区状态与提醒">
      <div class="pulse-stats">
        <RouterLink class="pulse-stat" :to="{ name: 'articles' }">
          <strong>{{ articleTotal }}</strong><span>文章</span>
        </RouterLink>
        <RouterLink class="pulse-stat" :to="{ name: 'issues' }">
          <strong>{{ issueTotal }}</strong><span>讨论</span>
        </RouterLink>
        <RouterLink v-if="auth.canViewAssignments" class="pulse-stat" :to="{ name: 'assignments' }">
          <strong>{{ assignmentTotal }}</strong><span>作业</span>
        </RouterLink>
        <RouterLink class="pulse-stat" :to="{ name: 'announcements' }">
          <strong>{{ announcements.length }}</strong><span>公告</span>
        </RouterLink>
      </div>

      <div class="pulse-banners">
        <RouterLink
          v-if="notifications.unreadCount > 0"
          class="pulse-pill pulse-pill--clay"
          :to="{ name: 'notifications' }"
        >
          <span class="pulse-dot" aria-hidden="true" />
          有 {{ unreadText }} 条未读通知 →
        </RouterLink>

        <RouterLink
          v-if="featuredUpcoming"
          class="pulse-pill pulse-pill--sky"
          :to="{ name: 'assignment-detail', params: { id: contentPathId(featuredUpcoming) } }"
        >
          待交作业：{{ featuredUpcoming.title }}
          <span class="pulse-muted">（剩 {{ formatCountdown(featuredUpcoming.deadlineAt, now) }}）</span>
        </RouterLink>
      </div>
    </section>

    <!-- 醒目而克制的置顶公告条 -->
    <section v-if="pinnedAnnouncements.length > 0" class="pinned-banner" aria-label="置顶公告">
      <RouterLink
        v-for="item in pinnedAnnouncements.slice(0, 3)"
        :key="item.id"
        class="pinned-item"
        :to="{ name: 'announcement-detail', params: { id: contentPathId(item) } }"
      >
        <span class="tag tag-cat" data-tone="clay">置顶公告</span>
        <span class="pinned-title">{{ item.title }}</span>
        <span class="pinned-meta">{{ timeAgo(item.createdAt) }} →</span>
      </RouterLink>
    </section>

    <!-- 左侧主信息流（二合一 Tab：消除「最新讨论」重复出现） -->
    <section class="wb-feed">
      <div class="feed-bar">
        <div class="feed-tabs" role="tablist" aria-label="最新动态筛选">
          <button
            class="chip"
            :class="{ active: feedTab === 'all' }"
            type="button"
            role="tab"
            :aria-selected="feedTab === 'all'"
            @click="feedTab = 'all'"
          >
            全部动态
          </button>
          <button
            class="chip"
            :class="{ active: feedTab === 'articles' }"
            type="button"
            role="tab"
            :aria-selected="feedTab === 'articles'"
            @click="feedTab = 'articles'"
          >
            最新文章<span class="n">{{ articleTotal }}</span>
          </button>
          <button
            class="chip"
            :class="{ active: feedTab === 'issues' }"
            type="button"
            role="tab"
            :aria-selected="feedTab === 'issues'"
            @click="feedTab = 'issues'"
          >
            最新讨论<span class="n">{{ issueTotal }}</span>
          </button>
        </div>
      </div>

      <LoadingState v-if="loading" />
      <EmptyState v-else-if="error" title="加载失败" :hint="error">
        <button class="btn btn-sm btn-secondary" type="button" @click="loadAuthenticated">重试</button>
      </EmptyState>

      <template v-else>
        <!-- 全部动态：有序排列最新文章与最新讨论，各出现一次 -->
        <template v-if="feedTab === 'all'">
          <div class="feed-section">
            <div class="feed-head">
              <h2>最新文章</h2>
              <RouterLink :to="{ name: 'articles' }">查看全部 →</RouterLink>
            </div>
            <EmptyState v-if="articles.length === 0" title="还没有文章" hint="等待社区的第一篇长文。" />
            <div v-else class="topic-list">
              <ArticleCard v-for="article in articles.slice(0, 4)" :key="article.id" :article="article" />
            </div>
          </div>

          <div class="feed-section">
            <div class="feed-head">
              <h2>最新讨论</h2>
              <RouterLink :to="{ name: 'issues' }">查看全部 →</RouterLink>
            </div>
            <EmptyState v-if="issues.length === 0" title="还没有讨论" hint="发起第一个问题吧。" />
            <div v-else class="topic-list">
              <IssueCard v-for="issue in issues.slice(0, 4)" :key="issue.id" :issue="issue" />
            </div>
          </div>
        </template>

        <!-- 仅最新文章 -->
        <div v-else-if="feedTab === 'articles'" class="feed-section">
          <div class="feed-head">
            <h2>最新文章</h2>
            <RouterLink :to="{ name: 'articles' }">浏览全部文章 →</RouterLink>
          </div>
          <EmptyState v-if="articles.length === 0" title="还没有文章" hint="等待社区的第一篇长文。" />
          <div v-else class="topic-list">
            <ArticleCard v-for="article in articles" :key="article.id" :article="article" />
          </div>
        </div>

        <!-- 仅最新讨论 -->
        <div v-else class="feed-section">
          <div class="feed-head">
            <h2>最新讨论</h2>
            <RouterLink :to="{ name: 'issues' }">浏览全部讨论 →</RouterLink>
          </div>
          <EmptyState v-if="issues.length === 0" title="还没有讨论" hint="发起第一个问题吧。" />
          <div v-else class="topic-list">
            <IssueCard v-for="issue in issues" :key="issue.id" :issue="issue" />
          </div>
        </div>
      </template>
    </section>

    <!-- 右侧 19rem 上下文栏 -->
    <template #aside>
      <!-- 1. AI 站内问答快捷框（仅 MEMBER+ 显示，VISITOR 隐藏） -->
      <AiQuickCard />

      <!-- 2. 即将截止作业 / 我的待办（仅 MEMBER+ 显示，VISITOR 隐藏） -->
      <ContextRailCard
        v-if="auth.canViewAssignments"
        title="待交作业"
        action-label="全部 →"
        :action-to="{ name: 'assignments' }"
      >
        <div v-if="upcomingAssignments.length === 0" class="rail-empty">
          当前没有待提交的进行中作业。
        </div>
        <ul v-else class="rail-list">
          <li v-for="item in upcomingAssignments" :key="item.id">
            <RouterLink
              class="rail-link-item"
              :to="{ name: 'assignment-detail', params: { id: contentPathId(item) } }"
            >
              <span class="rail-item-top">
                <StatusBadge kind="assignment" :value="item.state" />
                <span v-if="item.canSubmit" class="rail-ok-tag">可提交</span>
              </span>
              <strong class="rail-item-title">{{ item.title }}</strong>
              <span class="rail-item-meta">截止倒计时：{{ formatCountdown(item.deadlineAt, now) }}</span>
            </RouterLink>
          </li>
        </ul>
        <div class="rail-foot-links">
          <RouterLink :to="{ name: 'my-submissions' }">我的作业提交 →</RouterLink>
        </div>
      </ContextRailCard>

      <!-- 3. 公告摘要（非置顶或最新公告） -->
      <ContextRailCard
        title="社区公告"
        action-label="更多 →"
        :action-to="{ name: 'announcements' }"
      >
        <LoadingState v-if="announcementLoading" />
        <div v-else-if="announcements.length === 0" class="rail-empty">暂无公告</div>
        <ul v-else class="rail-list">
          <li v-for="item in (regularAnnouncements.length > 0 ? regularAnnouncements : announcements.slice(0, 3))" :key="item.id">
            <RouterLink
              class="rail-simple-row"
              :to="{ name: 'announcement-detail', params: { id: contentPathId(item) } }"
            >
              <span class="rail-row-title">{{ item.title }}</span>
              <span class="rail-row-meta">{{ timeAgo(item.createdAt) }}</span>
            </RouterLink>
          </li>
        </ul>
      </ContextRailCard>

      <!-- 4. 热门标签云 -->
      <ContextRailCard title="热门标签" action-label="浏览文章 →" :action-to="{ name: 'articles' }">
        <div v-if="topTags.length === 0" class="rail-empty">暂无标签</div>
        <div v-else class="tag-cloud">
          <RouterLink
            v-for="t in topTags"
            :key="t.id"
            class="cloud-chip"
            :to="{ name: 'articles', query: { tag: t.name, page: 1 } }"
          >
            #{{ t.name }}<span class="cloud-n">{{ t.count }}</span>
          </RouterLink>
        </div>
      </ContextRailCard>

      <!-- 5. 最新资料与快捷入口 -->
      <ContextRailCard title="最新资料" action-label="资料库 →" :action-to="{ name: 'resources' }">
        <div v-if="resources.length === 0" class="rail-empty">暂无收录资料</div>
        <ul v-else class="rail-list">
          <li v-for="res in resources" :key="res.id">
            <RouterLink
              class="rail-simple-row"
              :to="{ name: 'resource-detail', params: { id: contentPathId(res) } }"
            >
              <span class="rail-row-title">{{ res.pinned ? '[置顶] ' : '' }}{{ res.title }}</span>
              <span class="rail-row-meta">{{ RESOURCE_CATEGORY_LABELS[res.category] ?? res.category }} · {{ res.creatorName }}</span>
            </RouterLink>
          </li>
        </ul>
      </ContextRailCard>
    </template>
  </ContentLayout>
</template>

<style scoped>
/* ============ 未登录态 ============ */
.guest-hero {
  padding-top: clamp(2.25rem, 5vw, 3.75rem);
}

.guest-hero-inner {
  max-width: 44rem;
}

.guest-brand {
  color: var(--ink-band);
  margin-bottom: 2rem;
}

.guest-brand .logo-mark {
  color: var(--clay);
}

.guest-brand small {
  color: var(--ink-band-muted);
}

.guest-features {
  padding-block: 2.5rem 4.5rem;
}

/* ============ 已登录工作台首屏 ============ */
.wb-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem 1.5rem;
  padding-bottom: 1.25rem;
  border-bottom: var(--bw-sm) solid var(--border);
  margin-bottom: 1.25rem;
}

.wb-brand-greet {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  min-width: 0;
}

.wb-brand {
  color: var(--ink);
}

.wb-greet-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.wb-greet {
  font-size: var(--fs-h2);
  letter-spacing: -0.015em;
}

.wb-actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}

/* 轻量状态摘要条（统计块：浅色靠边框+轻阴影，深色靠亮度差+细边框） */
.wb-pulse {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin-bottom: 1.35rem;
}

.pulse-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
}

.pulse-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 0.5rem;
  padding: 0.62rem 1.1rem;
  background: var(--surface);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  box-shadow: var(--shadow-sm);
  transition:
    background-color var(--t-theme) var(--ease),
    border-color var(--t-theme) var(--ease),
    box-shadow var(--t-theme) var(--ease),
    transform var(--t-fast) var(--ease);
}

.pulse-stat:hover {
  background: var(--surface-hover);
  border-color: var(--accent);
  box-shadow: var(--shadow);
  transform: translateY(-1px);
}

.pulse-stat strong {
  font-family: var(--font-serif);
  font-size: 1.35rem;
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.pulse-stat span {
  font-size: var(--fs-small);
  color: var(--text-muted);
}

.pulse-banners {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.pulse-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.9rem;
  border-radius: var(--br-pill);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  border: var(--bw-sm) solid transparent;
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease);
}

.pulse-pill--clay {
  background: var(--accent-soft);
  border-color: var(--accent-soft-border);
  color: var(--accent-strong);
}

.pulse-pill--sky {
  background: var(--info-bg);
  border-color: var(--info-bd);
  color: var(--info);
}

.pulse-pill:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.pulse-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--accent);
}

.pulse-muted {
  opacity: 0.9;
}

/* 置顶公告条 */
.pinned-banner {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-bottom: 1.5rem;
}

.pinned-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.78rem 1.1rem;
  background: var(--surface);
  border: var(--bw-sm) solid var(--accent-soft-border);
  border-left: 3px solid var(--accent);
  border-radius: var(--br-12);
  box-shadow: var(--shadow-sm);
  transition: border-color var(--t-theme) var(--ease), background-color var(--t-theme) var(--ease), transform var(--t-fast) var(--ease);
}

.pinned-item:hover {
  background: var(--surface-hover);
  border-color: var(--accent);
  transform: translateX(2px);
}

.pinned-title {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pinned-meta {
  margin-left: auto;
  flex: none;
  font-size: var(--fs-small);
  color: var(--accent-strong);
  font-weight: var(--fw-medium);
}

/* 主信息流 Tab 与分区 */
.wb-feed {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.feed-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.feed-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.feed-section {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.feed-section + .feed-section {
  margin-top: 0.5rem;
}

.feed-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
}

.feed-head h2 {
  font-size: var(--fs-h3);
}

.feed-head a {
  font-size: var(--fs-small);
  color: var(--accent-strong);
  font-weight: var(--fw-semibold);
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  transition: color var(--t-fast) var(--ease);
}

.feed-head a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* 右侧上下文栏通用内容（待交作业 / 社区公告 / 热门标签 / 最新资料） */
.rail-empty {
  font-size: var(--fs-small);
  color: var(--text-muted);
  padding: 0.5rem 0;
}

.rail-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.rail-link-item {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.68rem 0.8rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease);
}

.rail-link-item:hover {
  background: var(--surface-hover);
  border-color: var(--accent);
}

.rail-item-top {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.rail-ok-tag {
  font-size: 0.72rem;
  color: var(--success);
  font-weight: var(--fw-semibold);
}

.rail-item-title {
  font-size: var(--fs-meta);
  color: var(--text-primary);
  line-height: 1.45;
}

.rail-item-meta {
  font-size: var(--fs-small);
  color: var(--accent-strong);
  font-weight: var(--fw-medium);
  font-variant-numeric: tabular-nums;
}

.rail-foot-links {
  margin-top: 0.75rem;
  padding-top: 0.65rem;
  border-top: var(--bw-sm) solid var(--border);
  font-size: var(--fs-small);
}

.rail-foot-links a {
  color: var(--accent-strong);
  font-weight: var(--fw-semibold);
}

.rail-foot-links a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.rail-simple-row {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
  padding: 0.5rem 0.6rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid transparent;
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease);
}

.rail-simple-row:hover {
  background: var(--surface-hover);
  border-color: var(--border);
}

.rail-row-title {
  font-size: var(--fs-meta);
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rail-row-meta {
  font-size: var(--fs-small);
  color: var(--text-muted);
}

.tag-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.cloud-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.68rem;
  border-radius: var(--br-pill);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  font-size: var(--fs-small);
  color: var(--text-muted);
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease), color var(--t-theme) var(--ease);
}

.cloud-chip:hover {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-strong);
}

.cloud-n {
  font-size: 0.72rem;
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 480px) {
  .pinned-item {
    flex-wrap: wrap;
  }

  .pinned-title {
    flex: 1 1 60%;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .pinned-meta {
    margin-left: 0;
  }
}
</style>
