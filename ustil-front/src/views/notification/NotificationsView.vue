<script setup lang="ts">
/* 通知中心：列表 + 未读筛选 + 全部已读；点击条目标记已读并跳转 link */
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { describeError } from '@/api/error'
import { notificationsApi } from '@/api/request'
import type { NotificationItem, NotificationType, Page } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useNotificationsStore } from '@/stores/notifications'
import { useToastStore } from '@/stores/toast'
import { formatDateTime } from '@/utils/format'
import BasePagination from '@/components/BasePagination.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import PageHeader from '@/components/layout/PageHeader.vue'

const router = useRouter()
const auth = useAuthStore()
const notifications = useNotificationsStore()
const toast = useToastStore()

const TYPE_ICONS: Record<NotificationType, string> = {
  ANNOUNCEMENT: '📢',
  ASSIGNMENT: '📝',
  ISSUE_REPLY: '💬',
  ROLE: '🎖',
  SYSTEM: '⚙️',
  FOLLOW: '👤',
}

const data = ref<Page<NotificationItem> | null>(null)
const loading = ref(true)
const error = ref('')
const unreadOnly = ref(false)
const page = ref(1)
const pageSize = 20
const busyId = ref('')
const readingAll = ref(false)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    data.value = await notificationsApi.list({
      page: page.value,
      pageSize,
      unreadOnly: unreadOnly.value || undefined,
    })
    void notifications.refresh()
  } catch (err) {
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

function toggleUnreadOnly(next: boolean): void {
  if (unreadOnly.value === next) return
  unreadOnly.value = next
  page.value = 1
  void load()
}

function changePage(next: number): void {
  page.value = next
  void load()
}

async function open(item: NotificationItem): Promise<void> {
  if (item.readAt === null && busyId.value === '') {
    busyId.value = item.id
    try {
      await notificationsApi.markRead(item.id)
      item.readAt = new Date().toISOString()
      notifications.decrement()
    } catch (err) {
      toast.show(describeError(err))
    } finally {
      busyId.value = ''
    }
  }
  if (!item.link) return
  if (/^https?:\/\//.test(item.link)) {
    window.open(item.link, '_blank', 'noopener')
  } else {
    void router.push(item.link)
  }
}

async function readAll(): Promise<void> {
  if (readingAll.value) return
  readingAll.value = true
  try {
    await notificationsApi.readAll()
    toast.show('已全部标记为已读')
    notifications.reset()
    await load()
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    readingAll.value = false
  }
}

onMounted(load)
</script>

<template>
  <ContentLayout variant="list">
    <PageHeader
      title="通知"
      :count-label="notifications.unreadCount > 0 ? `${notifications.unreadCount} 条未读` : (data ? `共 ${data.total} 条` : '')"
      subtitle="查看回复、关注、作业与公告提醒。"
    >
      <template #actions>
        <button
          class="btn btn-secondary"
          type="button"
          :disabled="readingAll || ((data?.total ?? 0) === 0 && notifications.unreadCount === 0)"
          @click="readAll"
        >
          {{ readingAll ? '处理中…' : '全部已读' }}
        </button>
      </template>
    </PageHeader>

    <div class="unified-toolbar">
      <div class="filter-bar" role="tablist" aria-label="已读筛选">
        <button class="chip" :class="{ active: !unreadOnly }" type="button" role="tab" :aria-selected="!unreadOnly" @click="toggleUnreadOnly(false)">
          全部
        </button>
        <button class="chip" :class="{ active: unreadOnly }" type="button" role="tab" :aria-selected="unreadOnly" @click="toggleUnreadOnly(true)">
          仅未读<span v-if="notifications.unreadCount > 0" class="n">{{ notifications.unreadCount }}</span>
        </button>
      </div>
    </div>

    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>
    <EmptyState
      v-else-if="!data || data.items.length === 0"
      :title="unreadOnly ? '没有未读通知' : '暂无通知'"
      hint="有新动态时会在这里提醒你。"
    />
    <div v-else class="topic-list">
      <div
        v-for="item in data.items"
        :key="item.id"
        class="notice-card"
        :class="{ unread: item.readAt === null }"
        role="button"
        tabindex="0"
        @click="open(item)"
        @keydown.enter="open(item)"
      >
        <span class="notice-ic" aria-hidden="true">{{ TYPE_ICONS[item.type] ?? '🔔' }}</span>
        <div class="notice-main">
          <div class="notice-title">
            <span v-if="item.readAt === null" class="unread-dot" aria-label="未读" />
            {{ item.title }}
          </div>
          <p class="notice-body">{{ item.body }}</p>
          <div class="tc-meta">
            <span class="num">{{ formatDateTime(item.createdAt) }}</span>
          </div>
        </div>
      </div>
    </div>

    <BasePagination
      v-if="!loading && !error && data && data.total > 0"
      :page="page"
      :page-size="pageSize"
      :total="data.total"
      @change="changePage"
    />

    <template #aside>
      <ContextRailCard title="通知概览">
        <div class="unread-summary">
          <strong>{{ notifications.unreadCount }}</strong>
          <span>条未读通知</span>
        </div>
        <p class="rail-desc">点击通知条目标记已读并直达相关内容。</p>
        <button
          v-if="notifications.unreadCount > 0"
          class="btn btn-secondary btn-sm rail-full-btn"
          type="button"
          :disabled="readingAll"
          @click="readAll"
        >
          全部标为已读
        </button>
      </ContextRailCard>

      <ContextRailCard title="偏好设置">
        <div class="rail-link-stack">
          <RouterLink class="rail-nav-item" :to="{ name: 'settings', query: { tab: 'notifications' } }">
            邮件提醒偏好设置 →
          </RouterLink>
          <RouterLink
            v-if="auth.user?.username"
            class="rail-nav-item"
            :to="{ name: 'user-profile', params: { id: auth.user.username } }"
          >
            返回个人主页 →
          </RouterLink>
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

.notice-card {
  display: flex;
  gap: 0.95rem;
  align-items: flex-start;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: 1.15rem 1.35rem;
  cursor: pointer;
  transition: border-color var(--t-med) var(--ease), box-shadow var(--t-med) var(--ease),
    transform var(--t-med) var(--ease);
}

.notice-card:hover {
  border-color: var(--gray-400);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}

.notice-card.unread {
  border-color: var(--tint-clay-bd);
  background: var(--tint-clay-bg);
}

.notice-ic {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.35rem;
  height: 2.35rem;
  border-radius: var(--br-12);
  background: var(--gray-150);
  font-size: 1.15rem;
  line-height: 1;
}

.notice-main {
  min-width: 0;
  flex: 1;
}

.notice-title {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-weight: var(--fw-semibold);
  font-size: var(--fs-meta);
  overflow-wrap: anywhere;
}

.unread-dot {
  flex: none;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: var(--clay);
}

.notice-body {
  margin-top: 0.35rem;
  color: var(--ink-muted);
  font-size: var(--fs-meta);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.unread-summary {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  margin-bottom: 0.5rem;
}

.unread-summary strong {
  font-family: var(--font-serif);
  font-size: 1.9rem;
  color: var(--clay-dark);
  font-variant-numeric: tabular-nums;
}

.unread-summary span {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.rail-desc {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  margin-bottom: 0.75rem;
}

.rail-full-btn {
  width: 100%;
}

.rail-link-stack {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.rail-nav-item {
  padding: 0.48rem 0.65rem;
  border-radius: var(--br-8);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  background: var(--bg-sunken);
}

.rail-nav-item:hover {
  color: var(--clay-dark);
}

@media (max-width: 820px) {
  .chip,
  .btn-sm {
    min-height: 2.5rem;
  }
}

@media (max-width: 480px) {
  .notice-card {
    padding: 1.05rem 1.1rem;
  }
}
</style>
