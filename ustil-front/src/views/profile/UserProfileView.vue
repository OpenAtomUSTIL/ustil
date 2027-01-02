<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
/* 个人公开主页：纯粹的 GitHub 式双栏（资料卡 + README/置顶/热力图/内容 Tab）；
   个人编辑与账号设置已解耦至 /settings。 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError, describeError, isForbidden } from '@/api/error'
import { articlesApi, issuesApi, resourcesApi, usersApi } from '@/api/request'
import type {
  ActivityDay,
  ArticleListItem,
  FollowUserItem,
  IssueListItem,
  ProfileReplyItem,
  ResourceItem,
  UserProfile,
} from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { externalHref, formatDate, roleLabel, timeAgo } from '@/utils/format'
import AppAvatar from '@/components/AppAvatar.vue'
import ArticleCard from '@/components/ArticleCard.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import IssueCard from '@/components/IssueCard.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownBody from '@/components/MarkdownBody.vue'
import TagsChips from '@/components/TagsChips.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const profile = ref<UserProfile | null>(null)
const loading = ref(true)
const error = ref('')

const activity = ref<ActivityDay[]>([])
const activityLoading = ref(false)

type TabKey = 'articles' | 'issues' | 'replies' | 'resources' | 'followers' | 'following'
type TabItem = ArticleListItem | IssueListItem | ResourceItem | ProfileReplyItem | FollowUserItem
const activeTab = ref<TabKey>('articles')
const tabItems = ref<TabItem[]>([])
const tabTotal = ref(0)
const tabPage = ref(1)
const tabPageSize = 10
const tabLoading = ref(false)
const tabError = ref('')

const userId = computed(() => String(route.params.id ?? ''))
/** authorId/creatorId 过滤必须用 UUID（路由参数可能是 username） */
const ownerId = computed(() => profile.value?.id ?? '')
const isSelf = computed(() => profile.value?.isSelf ?? false)
const visibleSocials = computed(() => (profile.value?.socials ?? []).filter((s) => s.trim().length > 0))
/** VISITOR 无提交，统计行不显示提交项 */
const showSubmissionStat = computed(() => profile.value?.role !== 'VISITOR')

const followLoading = ref(false)

async function toggleFollow(): Promise<void> {
  if (!profile.value || followLoading.value) return
  const target = userId.value
  const targetId = profile.value.id
  followLoading.value = true
  try {
    const result = profile.value.isFollowing
      ? await usersApi.unfollow(userId.value)
      : await usersApi.follow(userId.value)
    if (userId.value !== target || profile.value?.id !== targetId) return
    profile.value = {
      ...profile.value,
      isFollowing: result.following,
      followerCount: profile.value.followerCount + (result.following ? 1 : -1),
    }
    toast.show(result.following ? '已关注' : '已取消关注')
    if (activeTab.value === 'followers' || activeTab.value === 'following') {
      void loadTab()
    }
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    followLoading.value = false
  }
}

let profileRequest = 0
let activityRequest = 0
let tabRequest = 0
onBeforeUnmount(() => {
  profileRequest++
  activityRequest++
  tabRequest++
})

async function load(): Promise<void> {
  const request = ++profileRequest
  const target = userId.value
  const current = () => request === profileRequest && target === userId.value

  activityRequest++
  tabRequest++
  profile.value = null
  activity.value = []
  tabItems.value = []
  tabTotal.value = 0
  loading.value = true
  error.value = ''

  // 兼容旧邀请码转正链接：/users/:me?settings=invite → 跳转独立设置页
  if (route.query.settings === 'invite' && auth.user?.username && target === auth.user.username) {
    void router.replace({ name: 'settings', query: { tab: 'account', section: 'invite' } })
    return
  }

  try {
    await auth.ensureReady()
    if (!current()) return
    const result = await usersApi.getProfile(target)
    if (!current()) return
    profile.value = result
    // 旧 id 链接 → 规范 username 地址
    if (profile.value && route.params.id !== profile.value.username) {
      void router.replace({ name: 'user-profile', params: { id: profile.value.username } })
      return
    }
    if (route.query.settings === 'invite' && result.isSelf && auth.user?.role === 'VISITOR') {
      void router.replace({ name: 'settings', query: { tab: 'account', section: 'invite' } })
      return
    }
    void loadActivity()
    void loadTab()
  } catch (err) {
    if (!current()) return
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    if (err instanceof ApiError && err.statusCode === 404) {
      void router.push('/404')
      return
    }
    error.value = describeError(err)
  } finally {
    if (current()) loading.value = false
  }
}

async function loadActivity(): Promise<void> {
  const request = ++activityRequest
  const target = userId.value
  const current = () => request === activityRequest && target === userId.value

  activityLoading.value = true
  try {
    const result = await usersApi.getActivity(userId.value)
    if (!current()) return
    activity.value = result.days
  } catch {
    if (!current()) return
  } finally {
    if (current()) activityLoading.value = false
  }
}

async function loadTab(): Promise<void> {
  const request = ++tabRequest
  const target = userId.value
  const current = () => request === tabRequest && target === userId.value

  if (!ownerId.value) return
  tabError.value = ''
  tabLoading.value = true
  try {
    if (activeTab.value === 'articles') {
      const result = await articlesApi.list({ authorId: ownerId.value, page: tabPage.value, pageSize: tabPageSize })
      if (!current()) return
      tabItems.value = result.items
      tabTotal.value = result.total
    } else if (activeTab.value === 'issues') {
      const result = await issuesApi.list({ authorId: ownerId.value, page: tabPage.value, pageSize: tabPageSize })
      if (!current()) return
      tabItems.value = result.items
      tabTotal.value = result.total
    } else if (activeTab.value === 'replies') {
      const result = await usersApi.getReplies(userId.value, { page: tabPage.value, pageSize: tabPageSize })
      if (!current()) return
      tabItems.value = result.items
      tabTotal.value = result.total
    } else if (activeTab.value === 'followers') {
      const result = await usersApi.getFollowers(userId.value, { page: tabPage.value, pageSize: tabPageSize })
      if (!current()) return
      tabItems.value = result.items
      tabTotal.value = result.total
    } else if (activeTab.value === 'following') {
      const result = await usersApi.getFollowing(userId.value, { page: tabPage.value, pageSize: tabPageSize })
      if (!current()) return
      tabItems.value = result.items
      tabTotal.value = result.total
    } else {
      const result = await resourcesApi.list({ creatorId: ownerId.value, page: tabPage.value, pageSize: tabPageSize })
      if (!current()) return
      tabItems.value = result.items
      tabTotal.value = result.total
    }
  } catch (err) {
    if (!current()) return
    tabError.value = describeError(err)
    tabItems.value = []
    tabTotal.value = 0
  } finally {
    if (current()) tabLoading.value = false
  }
}

function switchTab(tab: TabKey): void {
  activeTab.value = tab
  tabPage.value = 1
  void loadTab()
}

function changeTabPage(next: number): void {
  tabPage.value = next
  void loadTab()
}

function toArticle(item: TabItem): ArticleListItem {
  return item as ArticleListItem
}
function toIssue(item: TabItem): IssueListItem {
  return item as IssueListItem
}
function toReply(item: TabItem): ProfileReplyItem {
  return item as ProfileReplyItem
}
function toResource(item: TabItem): ResourceItem {
  return item as ResourceItem
}
function toFollowUser(item: TabItem): FollowUserItem {
  return item as FollowUserItem
}

const pendingFollows = new Set<string>()

async function toggleFollowUser(user: FollowUserItem): Promise<void> {
  if (pendingFollows.has(user.id)) return
  pendingFollows.add(user.id)
  try {
    const result = user.isFollowing
      ? await usersApi.unfollow(user.username)
      : await usersApi.follow(user.username)
    user.isFollowing = result.following
    toast.show(result.following ? '已关注' : '已取消关注')
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    pendingFollows.delete(user.id)
  }
}

function pinTypeLabel(type: 'ARTICLE' | 'ISSUE' | 'RESOURCE'): string {
  return type === 'ARTICLE' ? '文章' : type === 'ISSUE' ? '讨论' : '资源'
}

const tabEmptyHint = computed(() => {
  const who = isSelf.value ? '你' : 'TA'
  switch (activeTab.value) {
    case 'issues':
      return `${who}还没有发起讨论。`
    case 'replies':
      return `${who}还没有回复过讨论。`
    case 'resources':
      return `${who}还没有创建资源。`
    case 'followers':
      return `${who}还没有粉丝。`
    case 'following':
      return `${who}还没有关注任何人。`
    default:
      return `${who}还没有发布文章。`
  }
})

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

const heatmapWeeks = computed(() => {
  const map = new Map<string, number>()
  for (const d of activity.value) {
    map.set(d.date, d.count)
  }
  const today = new Date()
  const todayKey = utcDayKey(today)
  const current = new Date(today)
  current.setUTCDate(current.getUTCDate() - 371)
  current.setUTCDate(current.getUTCDate() - current.getUTCDay())
  const weeks: { date: string; count: number }[][] = []
  let week: { date: string; count: number }[] = []
  while (utcDayKey(current) <= todayKey) {
    const dateStr = utcDayKey(current)
    week.push({ date: dateStr, count: map.get(dateStr) ?? 0 })
    if (week.length === 7) {
      weeks.push(week)
      week = []
    }
    current.setUTCDate(current.getUTCDate() + 1)
  }
  if (week.length > 0) weeks.push(week)
  return weeks
})

const activityTotal = computed(() => activity.value.reduce((sum, d) => sum + d.count, 0))

function heatmapTitle(day: { date: string; count: number }): string {
  const localDate = new Date(`${day.date}T00:00:00Z`).toLocaleDateString()
  return `${localDate}：${day.count} 次`
}

onMounted(load)
watch(() => route.params.id, () => {
  if (route.name === 'user-profile') void load()
})
watch(() => route.query.settings, () => {
  if (route.query.settings === 'invite' && isSelf.value) {
    void router.replace({ name: 'settings', query: { tab: 'account', section: 'invite' } })
  }
})
</script>

<template>
  <div class="container profile-page">
    <LoadingState v-if="loading" class="profile-loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <p class="empty-action">
        <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
      </p>
    </EmptyState>

    <div v-else-if="profile" class="profile-layout">
      <!-- 左栏 · 公开资料卡 -->
      <aside class="profile-sidebar">
        <div class="profile-card">
          <div class="profile-avatar">
            <AppAvatar
              :nickname="profile.nickname"
              :avatar-url="profile.avatarUrl || ''"
              :user-id="profile.id"
              size="xl"
            />
          </div>
          <h1 class="profile-name">{{ profile.nickname }}</h1>
          <div class="profile-handle-row">
            <span class="profile-handle">@{{ profile.username }}</span>
            <span class="handle-dot" aria-hidden="true">·</span>
            <span class="role-badge" :class="`role-${profile.role.toLowerCase()}`">{{ roleLabel(profile.role) }}</span>
          </div>
          <p v-if="profile.bio" class="profile-bio">{{ profile.bio }}</p>

          <!-- 自视图：仅保留「编辑主页」「账号设置」两个清晰入口按钮 -->
          <div v-if="isSelf" class="self-actions">
            <RouterLink class="btn btn-outline profile-wide-btn" :to="{ name: 'settings', query: { tab: 'profile' } }">
              编辑主页
            </RouterLink>
            <RouterLink class="btn btn-secondary profile-wide-btn" :to="{ name: 'settings', query: { tab: 'account' } }">
              账号设置
            </RouterLink>
          </div>
          <button
            v-else-if="auth.isLoggedIn && auth.canFollow"
            class="btn profile-wide-btn"
            :class="profile.isFollowing ? 'btn-ghost' : 'btn-clay'"
            type="button"
            :disabled="followLoading"
            @click="toggleFollow"
          >
            {{ profile.isFollowing ? '已关注' : '关注' }}
          </button>

          <!-- 内容统计紧凑行 -->
          <div class="profile-stats">
            <button class="stat-item" type="button" @click="switchTab('articles')">文章 <strong>{{ profile.stats.articles }}</strong></button>
            <button class="stat-item" type="button" @click="switchTab('issues')">讨论 <strong>{{ profile.stats.issues }}</strong></button>
            <button class="stat-item" type="button" @click="switchTab('replies')">回复 <strong>{{ profile.stats.replies }}</strong></button>
            <template v-if="showSubmissionStat">
              <RouterLink v-if="isSelf && auth.canViewAssignments" class="stat-item" :to="{ name: 'my-submissions' }">
                提交 <strong>{{ profile.stats.submissions }}</strong>
              </RouterLink>
              <span v-else class="stat-item">提交 <strong>{{ profile.stats.submissions }}</strong></span>
            </template>
          </div>

          <!-- 粉丝 / 关注行 -->
          <div class="follow-stats">
            <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15.5 20.5v-1.8a3.7 3.7 0 0 0-3.7-3.7H6.2a3.7 3.7 0 0 0-3.7 3.7v1.8" />
              <circle cx="9" cy="7.5" r="3.7" />
              <path d="M21.5 20.5v-1.8a3.7 3.7 0 0 0-2.8-3.6M15.5 4.1a3.7 3.7 0 0 1 0 7" />
            </svg>
            <button class="follow-stat" type="button" @click="switchTab('followers')"><strong>{{ profile.followerCount }}</strong> 粉丝</button>
            <span class="handle-dot" aria-hidden="true">·</span>
            <button class="follow-stat" type="button" @click="switchTab('following')"><strong>{{ profile.followingCount }}</strong> 关注</button>
          </div>

          <!-- 带图标信息行 -->
          <hr class="profile-divider">
          <ul class="meta-list">
            <li v-if="profile.company" class="meta-row">
              <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 21V5.5A1.5 1.5 0 0 1 5.5 4h7A1.5 1.5 0 0 1 14 5.5V21" />
                <path d="M14 10h4.5A1.5 1.5 0 0 1 20 11.5V21" />
                <path d="M2.5 21h19" />
                <path d="M7.5 8h3M7.5 12h3M7.5 16h3" />
                <path d="M16.75 14h.01M16.75 17.5h.01" />
              </svg>
              <span>{{ profile.company }}</span>
            </li>
            <li v-if="profile.location" class="meta-row">
              <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 21.5s6.75-5.6 6.75-11a6.75 6.75 0 1 0-13.5 0c0 5.4 6.75 11 6.75 11Z" />
                <circle cx="12" cy="10.5" r="2.6" />
              </svg>
              <span>{{ profile.location }}</span>
            </li>
            <li v-if="profile.link" class="meta-row">
              <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M10.5 13.5a4.5 4.5 0 0 0 6.4.4l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4l-1.5 1.5" />
                <path d="M13.5 10.5a4.5 4.5 0 0 0-6.4-.4l-2.6 2.6a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5" />
              </svg>
              <a :href="externalHref(profile.link)" target="_blank" rel="noopener noreferrer">{{ profile.link }}</a>
            </li>
            <li v-for="(social, i) in visibleSocials" :key="`social-${i}`" class="meta-row">
              <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M10.5 13.5a4.5 4.5 0 0 0 6.4.4l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4l-1.5 1.5" />
                <path d="M13.5 10.5a4.5 4.5 0 0 0-6.4-.4l-2.6 2.6a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5" />
              </svg>
              <a :href="externalHref(social)" target="_blank" rel="noopener noreferrer">{{ social }}</a>
            </li>
            <li class="meta-row">
              <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
                <path d="M3.5 9.5h17M8 3v4M16 3v4" />
              </svg>
              <span>加入于 {{ formatDate(profile.createdAt) }}</span>
            </li>
            <li v-if="isSelf && profile.email" class="meta-row">
              <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="2.5" y="5" width="19" height="14" rx="2" />
                <path d="m3 6.8 9 6.2 9-6.2" />
              </svg>
              <span>邮箱：{{ profile.email }}</span>
            </li>
            <li v-if="isSelf && profile.phone" class="meta-row">
              <svg class="meta-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21.5 16.9v2.6a2 2 0 0 1-2.2 2 19.6 19.6 0 0 1-8.5-3 19.3 19.3 0 0 1-5.9-5.9 19.6 19.6 0 0 1-3-8.6 2 2 0 0 1 2-2.2h2.6a2 2 0 0 1 2 1.7c.1.8.3 1.6.6 2.4a2 2 0 0 1-.5 2.1L8 9.4a15.9 15.9 0 0 0 5.9 5.9l1.2-1.2a2 2 0 0 1 2.1-.5c.8.3 1.6.5 2.4.6a2 2 0 0 1 1.7 2Z" />
              </svg>
              <span>手机：{{ profile.phone }}</span>
            </li>
          </ul>

          <template v-if="profile.skillTags.length > 0">
            <hr class="profile-divider">
            <h2 class="profile-subheading">擅长标签</h2>
            <TagsChips :tags="profile.skillTags" target="articles" />
          </template>

          <nav v-if="isSelf" class="profile-quick-links" aria-label="我的快捷入口">
            <RouterLink class="btn btn-ghost btn-sm" :to="{ name: 'my-articles' }">我的文章</RouterLink>
            <RouterLink v-if="auth.canViewAssignments" class="btn btn-ghost btn-sm" :to="{ name: 'my-submissions' }">
              我的作业提交
            </RouterLink>
          </nav>
        </div>
      </aside>

      <!-- 右栏 · README / 置顶 / 热力图 / 内容 Tab -->
      <main class="profile-main">
        <section v-if="profile.profileReadme || isSelf" class="profile-section profile-readme">
          <MarkdownBody v-if="profile.profileReadme" :content="profile.profileReadme" />
          <EmptyState v-else-if="isSelf" title="写一段 Markdown 介绍自己吧。">
            <p class="empty-action">
              <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'settings', query: { tab: 'profile' } }">
                前往编辑主页
              </RouterLink>
            </p>
          </EmptyState>
        </section>

        <section v-if="profile.pinnedItems.length > 0" class="profile-section">
          <h2>置顶</h2>
          <div class="pinned-grid">
            <div v-for="item in profile.pinnedItems" :key="`${item.type}:${item.id}`" class="pinned-card">
              <span class="pinned-type">{{ pinTypeLabel(item.type) }}</span>
              <RouterLink
                v-if="item.type === 'RESOURCE'"
                class="pinned-title"
                :to="{ name: 'resource-detail', params: { id: contentPathId(item) } }"
              >
                {{ item.title }}
              </RouterLink>
              <RouterLink
                v-else-if="item.type === 'ARTICLE'"
                class="pinned-title"
                :to="{ name: 'article-detail', params: { id: contentPathId(item) } }"
              >
                {{ item.title }}
              </RouterLink>
              <RouterLink
                v-else-if="item.type === 'ISSUE'"
                class="pinned-title"
                :to="{ name: 'issue-detail', params: { id: contentPathId(item) } }"
              >
                {{ item.title }}
              </RouterLink>
              <RouterLink v-else class="pinned-title" :to="{ name: 'resources' }">
                {{ item.title }}
              </RouterLink>
            </div>
          </div>
        </section>

        <section class="profile-section">
          <h2>活跃度 <span class="section-hint">近一年 {{ activityTotal }} 次贡献</span></h2>
          <LoadingState v-if="activityLoading" />
          <div v-else class="heatmap">
            <div v-for="(week, wi) in heatmapWeeks" :key="wi" class="heatmap-week">
              <div
                v-for="day in week"
                :key="day.date"
                class="heatmap-cell"
                :class="`level-${Math.min(day.count, 4)}`"
                :title="heatmapTitle(day)"
              />
            </div>
          </div>
        </section>

        <section class="profile-section">
          <div class="tab-bar">
            <button
              v-for="tab in ([['articles', '文章'], ['issues', '讨论'], ['replies', '回复'], ['resources', '资源'], ['followers', `粉丝 ${profile.followerCount}`], ['following', `关注 ${profile.followingCount}`]] as const)"
              :key="tab[0]"
              class="tab-btn"
              :class="{ active: activeTab === tab[0] }"
              type="button"
              @click="switchTab(tab[0])"
            >
              {{ tab[1] }}
            </button>
          </div>

          <LoadingState v-if="tabLoading" />
          <EmptyState v-else-if="tabError" title="加载失败" :hint="tabError">
            <p class="empty-action">
              <button class="btn btn-sm btn-secondary" type="button" @click="loadTab">重试</button>
            </p>
          </EmptyState>
          <EmptyState v-else-if="tabItems.length === 0" title="暂无内容" :hint="tabEmptyHint" />
          <div v-else-if="activeTab === 'articles'" class="tab-list">
            <ArticleCard v-for="item in tabItems" :key="item.id" :article="toArticle(item)" />
          </div>
          <div v-else-if="activeTab === 'issues'" class="tab-list">
            <IssueCard v-for="item in tabItems" :key="item.id" :issue="toIssue(item)" />
          </div>
          <div v-else-if="activeTab === 'replies'" class="tab-list">
            <RouterLink
              v-for="item in tabItems"
              :key="item.id"
              class="tab-item"
              :to="{ name: 'issue-detail', params: { id: contentPathId({ id: toReply(item).issueId, slug: toReply(item).issueSlug }) } }"
            >
              <span class="tab-item-title">{{ toReply(item).issueTitle }}</span>
              <span class="tab-item-sub">{{ toReply(item).content }}</span>
              <span class="tab-item-time">{{ timeAgo(toReply(item).createdAt) }}</span>
            </RouterLink>
          </div>
          <div v-else-if="activeTab === 'followers' || activeTab === 'following'" class="tab-list">
            <div v-for="item in tabItems" :key="item.id" class="follow-card">
              <RouterLink class="follow-user" :to="{ name: 'user-profile', params: { id: toFollowUser(item).username } }">
                <AppAvatar
                  :nickname="toFollowUser(item).nickname"
                  :avatar-url="toFollowUser(item).avatarUrl || ''"
                  :user-id="toFollowUser(item).id"
                />
                <span class="follow-names">
                  <strong>{{ toFollowUser(item).nickname }}</strong>
                  <small>@{{ toFollowUser(item).username }}</small>
                </span>
              </RouterLink>
              <p v-if="toFollowUser(item).bio" class="follow-bio">{{ toFollowUser(item).bio }}</p>
              <button
                v-if="!toFollowUser(item).isSelf && auth.isLoggedIn && auth.canFollow"
                class="btn btn-ghost btn-sm"
                type="button"
                @click="toggleFollowUser(toFollowUser(item))"
              >
                {{ toFollowUser(item).isFollowing ? '已关注' : '关注' }}
              </button>
            </div>
          </div>
          <div v-else class="tab-list">
            <div v-for="item in tabItems" :key="item.id" class="tab-item">
              <RouterLink
                class="tab-item-title"
                :to="{ name: 'resource-detail', params: { id: contentPathId(toResource(item)) } }"
              >
                {{ toResource(item).title }}
              </RouterLink>
              <a
                v-if="toResource(item).url"
                class="tab-item-sub"
                :href="toResource(item).url!"
                target="_blank"
                rel="noopener noreferrer"
              >
                外链 ↗
              </a>
              <span class="tab-item-time">{{ timeAgo(toResource(item).createdAt) }}</span>
            </div>
          </div>

          <BasePagination
            v-if="!tabLoading && tabTotal > 0"
            :page="tabPage"
            :page-size="tabPageSize"
            :total="tabTotal"
            @change="changeTabPage"
          />
        </section>
      </main>
    </div>
  </div>
</template>

<style scoped>
.profile-page {
  padding-block: var(--pad-y-page) var(--pad-b-page);
}

.profile-layout {
  display: grid;
  grid-template-columns: clamp(14rem, 24%, 18.5rem) minmax(0, 1fr);
  gap: var(--gap-sm);
  align-items: start;
}

@media (max-width: 820px) {
  .profile-layout {
    grid-template-columns: 1fr;
  }
  .profile-card .profile-avatar :deep(.avatar.xl) {
    max-width: 9.5rem;
  }
}

.profile-card {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: 1.25rem;
  text-align: left;
}

.profile-card .profile-avatar :deep(.avatar.xl) {
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  font-size: 4.25rem;
}

.profile-name {
  margin: 1.15rem 0 0.15rem;
  font-family: var(--font-sans);
  font-size: var(--fs-h2);
  font-weight: var(--fw-bold);
  line-height: 1.25;
  word-break: break-word;
}

.profile-handle-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.55rem;
}

.profile-handle {
  color: var(--ink-muted);
  font-size: var(--fs-meta);
  word-break: break-all;
}

.handle-dot {
  color: var(--ink-faint);
}

.self-actions {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0.85rem 0 0.55rem;
}

.profile-wide-btn {
  width: 100%;
  margin-top: 0;
}

.follow-card {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.85rem 1rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
}

.follow-card .follow-user {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  text-decoration: none;
  color: inherit;
  min-width: 0;
  flex: 1;
}

.follow-card .follow-user:hover strong {
  color: var(--link-hover);
}

.follow-names {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
}

.follow-names small {
  color: var(--ink-faint);
}

.follow-bio {
  flex: 2;
  min-width: 0;
  margin: 0;
  color: var(--ink-muted);
  font-size: var(--fs-meta);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-bio {
  color: var(--ink-muted);
  font-size: var(--fs-meta);
  margin: 0.75rem 0;
}

.profile-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  margin: 0.85rem 0 0.55rem;
  font-size: var(--fs-small);
}

.stat-item {
  background: none;
  border: none;
  cursor: pointer;
  font-size: var(--fs-small);
  color: var(--ink-muted);
  padding: 0.2rem 0;
  text-decoration: none;
}

.stat-item + .stat-item::before {
  content: '·';
  margin: 0 0.45rem;
  color: var(--ink-faint);
}

.stat-item:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.stat-item strong {
  font-size: inherit;
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.follow-stats {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.95rem;
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}

.follow-stats .meta-ic {
  margin-top: 0;
}

.follow-stat {
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  font-size: inherit;
  color: inherit;
}

.follow-stat:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.follow-stat strong {
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.profile-divider {
  border: none;
  border-top: var(--bw-sm) solid var(--border);
  margin: 0.95rem 0;
}

.meta-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.meta-row {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  min-width: 0;
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}

.meta-row > span,
.meta-row > a {
  min-width: 0;
  word-break: break-word;
}

.meta-row a {
  color: var(--clay);
  text-decoration: none;
}

.meta-row a:hover {
  color: var(--link-hover);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.meta-ic {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  margin-top: 0.15rem;
  color: var(--ink-faint);
}

.profile-subheading {
  font-family: var(--font-sans);
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink);
  margin: 0 0 0.55rem;
}

.profile-quick-links {
  margin-top: 1.15rem;
  padding-top: 1.05rem;
  border-top: var(--bw-sm) solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.profile-quick-links .btn {
  width: 100%;
  justify-content: flex-start;
}

.profile-main {
  min-width: 0;
}

.profile-section {
  margin-bottom: var(--gap-md);
}

.profile-section h2 {
  font-family: var(--font-serif);
  font-size: var(--fs-lead);
  font-weight: var(--fw-regular);
  margin-bottom: 0.75rem;
}

.profile-readme :deep(.md-body h1),
.profile-readme :deep(.md-body h2) {
  border-bottom: var(--bw-sm) solid var(--border);
  padding-bottom: 0.35rem;
}

.section-hint {
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  font-weight: var(--fw-regular);
  color: var(--ink-faint);
}

.pinned-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14.375rem), 1fr));
  gap: 1rem;
}

.pinned-card {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: 0.75rem 1rem;
}

.pinned-type {
  display: inline-block;
  padding: 0.1rem 0.4rem;
  border-radius: var(--br-4);
  font-size: 0.7rem;
  background: var(--bg-sunken);
  color: var(--ink-muted);
  margin-bottom: 0.35rem;
}

.pinned-title {
  display: block;
  font-size: var(--fs-meta);
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.pinned-title:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.heatmap {
  display: flex;
  gap: 3px;
  overflow-x: auto;
}

.heatmap-week {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.heatmap-cell {
  width: 12px;
  height: 12px;
  border-radius: var(--br-2);
  background: var(--gray-200);
}

.heatmap-cell.level-1 { background: var(--hm-1); }
.heatmap-cell.level-2 { background: var(--hm-2); }
.heatmap-cell.level-3 { background: var(--hm-3); }
.heatmap-cell.level-4 { background: var(--hm-4); }

.tab-bar {
  display: flex;
  flex-wrap: wrap;
  max-width: 100%;
  gap: 0.5rem;
  margin-bottom: 1rem;
  border-bottom: var(--bw-sm) solid var(--border);
}

.tab-btn {
  flex: 0 0 auto;
  background: none;
  border: none;
  padding: 0.5rem 1rem;
  cursor: pointer;
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  border-bottom: var(--bw-lg) solid transparent;
}

.tab-btn.active {
  color: var(--ink);
  border-bottom-color: var(--accent);
  font-weight: var(--fw-semibold);
}

.tab-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.tab-item {
  display: block;
  padding: 0.65rem 1rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  text-decoration: none;
  color: var(--ink);
}

.tab-item:hover {
  border-color: var(--accent);
}

.tab-item-title {
  display: block;
  font-size: var(--fs-meta);
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.tab-item-title:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.tab-item-sub {
  display: block;
  margin-top: 0.25rem;
  font-size: var(--fs-small);
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab-item-time {
  display: block;
  margin-top: 0.25rem;
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

@media (max-width: 820px) {
  .btn-sm,
  .tab-btn,
  .stat-item,
  .follow-stat {
    min-height: 2.5rem;
  }
}

@media (max-width: 480px) {
  .profile-card {
    padding: 1.1rem;
  }
  .follow-card {
    flex-wrap: wrap;
  }
  .follow-bio {
    flex: 1 1 100%;
    order: 3;
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
  }
}
</style>
