<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { assignmentsApi } from '@/api/request'
import type { AssignmentItem } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { formatCountdown, formatDateTime, timeAgo } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import AppAvatar from '@/components/AppAvatar.vue'
import BasePagination from '@/components/BasePagination.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const items = ref<AssignmentItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const loading = ref(true)
const error = ref('')
const now = ref(Date.now())

// 倒计时仅用于展示；能否提交只看接口返回的 canSubmit
let timer: number | undefined

const upcomingOpen = computed(() =>
  items.value
    .filter((item) => item.state === 'OPEN')
    .sort((a, b) => new Date(a.deadlineAt).getTime() - new Date(b.deadlineAt).getTime())
    .slice(0, 4),
)

function queryPage(): number {
  const raw = Number(route.query.page ?? 1)
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1
}

function queryKeyword(): string {
  return typeof route.query.keyword === 'string' ? route.query.keyword : ''
}

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await assignmentsApi.list({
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

function search(): void {
  void router.push({
    name: 'assignments',
    query: { keyword: keyword.value.trim() || undefined, page: 1 },
  })
}

function changePage(next: number): void {
  void router.push({
    name: 'assignments',
    query: { keyword: queryKeyword() || undefined, page: next },
  })
}

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 60_000)
  void load()
})

onBeforeUnmount(() => {
  if (timer !== undefined) window.clearInterval(timer)
})

watch(() => route.fullPath, load)
</script>

<template>
  <ContentLayout variant="list">
    <PageHeader title="作业" :count-label="`共 ${total} 个`" subtitle="练习任务与提交通道，按服务端时间窗口开放。">
      <template #actions>
        <RouterLink v-if="auth.canManageContent" class="btn btn-clay" :to="{ name: 'assignment-new' }">
          发布作业
        </RouterLink>
      </template>
    </PageHeader>

    <div class="unified-toolbar">
      <form class="search-box" role="search" @submit.prevent="search">
        <input v-model="keyword" type="search" :maxlength="KEYWORD_MAX" placeholder="搜索作业标题或说明…" aria-label="搜索作业">
        <button class="btn btn-secondary" type="submit">搜索</button>
      </form>
    </div>

    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>
    <EmptyState v-else-if="items.length === 0" title="暂时没有匹配的作业" hint="换个关键词，或等待新的练习任务发布。" />

    <div v-else class="topic-list">
      <div v-for="item in items" :key="item.id" class="topic-card">
        <div class="tc-top">
          <StatusBadge kind="assignment" :value="item.state" />
          <span v-if="item.mySubmission" class="tag tag-hash">已提交</span>
        </div>
        <h3>
          <RouterLink class="tc-title-link" :to="{ name: 'assignment-detail', params: { id: contentPathId(item) } }">
            {{ item.title }}
          </RouterLink>
        </h3>
        <p class="tc-excerpt">{{ item.description }}</p>
        <div class="meta-rows">
          <span>
            <span class="k">发布者</span>
            <RouterLink class="v inline-user" :to="{ name: 'user-profile', params: { id: item.publisher.username } }">
              {{ item.publisher.nickname }}
            </RouterLink>
          </span>
          <span>
            <span class="k">开始</span>
            <span class="v">{{ formatDateTime(item.startAt) }}</span>
          </span>
          <span>
            <span class="k">截止</span>
            <span class="v">{{ formatDateTime(item.deadlineAt) }}</span>
          </span>
          <span class="countdown" :class="{ ended: item.state !== 'OPEN' }">
            {{ item.state === 'NOT_STARTED' ? '尚未开始' : formatCountdown(item.deadlineAt, now) }}
          </span>
        </div>
        <div class="tc-meta">
          <RouterLink class="who" :to="{ name: 'user-profile', params: { id: item.publisher.username } }">
            <AppAvatar
              :nickname="item.publisher.nickname"
              :avatar-url="item.publisher.avatarUrl"
              :user-id="item.publisher.id"
            />
            {{ item.publisher.nickname }}
          </RouterLink>
          <span class="num">{{ timeAgo(item.createdAt) }}</span>
          <span v-if="item.canSubmit" class="num can-submit">可提交</span>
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
      <ContextRailCard title="快捷入口">
        <div class="rail-btn-stack">
          <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'my-submissions' }">
            我的作业提交
          </RouterLink>
          <RouterLink v-if="auth.canManageContent" class="btn btn-clay btn-sm" :to="{ name: 'assignment-new' }">
            发布新作业
          </RouterLink>
        </div>
      </ContextRailCard>

      <ContextRailCard title="即将截止">
        <div v-if="upcomingOpen.length === 0" class="rail-empty">当前没有进行中的作业。</div>
        <ul v-else class="upcoming-list">
          <li v-for="item in upcomingOpen" :key="item.id">
            <RouterLink
              class="upcoming-item"
              :to="{ name: 'assignment-detail', params: { id: contentPathId(item) } }"
            >
              <strong class="upcoming-title">{{ item.title }}</strong>
              <span class="upcoming-cd">剩 {{ formatCountdown(item.deadlineAt, now) }}</span>
              <span v-if="item.mySubmission" class="upcoming-done">已提交</span>
              <span v-else-if="item.canSubmit" class="upcoming-open">可提交</span>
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

.can-submit {
  color: var(--mineral);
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

.upcoming-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.upcoming-item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.6rem 0.75rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  transition: border-color var(--t-fast) var(--ease);
}

.upcoming-item:hover {
  border-color: var(--clay);
}

.upcoming-title {
  font-size: var(--fs-meta);
  color: var(--ink);
  line-height: 1.35;
}

.upcoming-cd {
  font-size: var(--fs-small);
  color: var(--clay-dark);
  font-variant-numeric: tabular-nums;
}

.upcoming-done {
  font-size: 0.74rem;
  color: var(--ink-faint);
}

.upcoming-open {
  font-size: 0.74rem;
  color: var(--mineral);
  font-weight: var(--fw-semibold);
}
</style>
