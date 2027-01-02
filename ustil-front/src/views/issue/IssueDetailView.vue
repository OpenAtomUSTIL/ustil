<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { issuesApi } from '@/api/request'
import type { IssueDetail, IssueStatus } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatDateTime, roleLabel, timeAgo } from '@/utils/format'
import { extractMarkdownHeadings } from '@/utils/toc'
import AiQuickCard from '@/components/AiQuickCard.vue'
import AppAvatar from '@/components/AppAvatar.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownBody from '@/components/MarkdownBody.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import MarkdownToc from '@/components/MarkdownToc.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TagsChips from '@/components/TagsChips.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const issue = ref<IssueDetail | null>(null)
const loading = ref(true)
const error = ref('')

const replyContent = ref('')
const submittingReply = ref(false)

const newStatus = ref<IssueStatus>('OPEN')
const savingStatus = ref(false)

const issueId = computed(() => String(route.params.id))

/** 入口显隐仅为体验优化，权限以后端为准 */
const canChangeStatus = computed(() => auth.canManageContent)
/** 软删除讨论：WHEEL/ADMIN（显隐为体验优化，权限以后端为准） */
const canDelete = computed(() => auth.canAccessAdmin)

const confirmDelete = ref(false)
const deleting = ref(false)

const tocHeadings = computed(() => extractMarkdownHeadings(issue.value?.content ?? ''))
const aiContext = computed(() =>
  issue.value
    ? { type: 'ISSUE' as const, id: issue.value.id, title: issue.value.title }
    : null,
)

async function removeIssue(): Promise<void> {
  if (deleting.value || !issue.value) return
  deleting.value = true
  try {
    await issuesApi.remove(issue.value.id)
    toast.show('讨论已删除，可在后台回收站恢复')
    await router.push({ name: 'issues' })
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    deleting.value = false
    confirmDelete.value = false
  }
}

const STATUS_OPTIONS: Array<{ value: IssueStatus; label: string }> = [
  { value: 'OPEN', label: '未解决' },
  { value: 'ANSWERED', label: '已解答' },
  { value: 'ON_HOLD', label: '搁置' },
]

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    issue.value = await issuesApi.get(issueId.value)
    newStatus.value = issue.value.status
    // 旧 id 链接 → 301 到 slug 规范地址
    if (issue.value && route.params.id !== contentPathId(issue.value)) {
      void router.replace({ name: 'issue-detail', params: { id: contentPathId(issue.value) } })
    }
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

async function submitReply(): Promise<void> {
  if (submittingReply.value || !issue.value) return
  const content = replyContent.value.trim()
  if (!content) {
    toast.show('回复内容不能为空')
    return
  }
  submittingReply.value = true
  try {
    await issuesApi.reply(issue.value.id, { content })
    toast.show('回复已发布')
    replyContent.value = ''
    await load()
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    toast.show(describeError(err))
  } finally {
    submittingReply.value = false
  }
}

async function saveStatus(): Promise<void> {
  if (savingStatus.value || !issue.value || newStatus.value === issue.value.status) return
  savingStatus.value = true
  try {
    await issuesApi.updateStatus(issue.value.id, { status: newStatus.value })
    toast.show('状态已更新')
    await load()
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    toast.show(describeError(err))
  } finally {
    savingStatus.value = false
  }
}

onMounted(load)
</script>

<template>
  <ContentLayout v-if="issue" variant="detail">
    <article class="thread issue-detail">
      <nav class="crumbs" aria-label="面包屑">
        <RouterLink :to="{ name: 'home' }">首页</RouterLink>
        <span>/</span>
        <RouterLink :to="{ name: 'issues' }">讨论</RouterLink>
        <span>/</span>
        <span>正文</span>
      </nav>

      <div class="thread-head detail-prose-limit">
        <div class="tc-top">
          <StatusBadge kind="issue" :value="issue.status" />
          <span v-if="issue.status === 'ANSWERED' && issue.answeredBy" class="tag tag-hash">
            由
            <RouterLink class="inline-user" :to="{ name: 'user-profile', params: { id: issue.answeredBy.username } }">
              {{ issue.answeredBy.nickname }}
            </RouterLink>
            于 {{ formatDateTime(issue.answeredAt ?? issue.updatedAt) }} 解答
          </span>
        </div>
        <h1>{{ issue.title }}</h1>
        <TagsChips v-if="issue.tags.length > 0" class="head-tags" :tags="issue.tags" target="issues" />
        <div class="tc-meta">
          <RouterLink class="who" :to="{ name: 'user-profile', params: { id: issue.author.username } }">
            <AppAvatar
              :nickname="issue.author.nickname"
              :avatar-url="issue.author.avatarUrl"
              :user-id="issue.author.id"
              size="lg"
            />
            {{ issue.author.nickname }} · {{ roleLabel(issue.author.role) }}
          </RouterLink>
          <span class="num">{{ timeAgo(issue.createdAt) }}</span>
          <span class="num">{{ issue.replyCount }} 条回复</span>
        </div>
      </div>

      <div v-if="canChangeStatus" class="filter-bar status-toolbar">
        <label for="issue-status" class="status-label">讨论状态</label>
        <select id="issue-status" v-model="newStatus" class="select-sm">
          <option v-for="option in STATUS_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <button
          class="btn btn-secondary btn-sm"
          type="button"
          :disabled="savingStatus || newStatus === issue.status"
          @click="saveStatus"
        >
          {{ savingStatus ? '保存中…' : '保存状态' }}
        </button>
        <button
          v-if="canDelete"
          class="btn btn-danger btn-sm status-delete"
          type="button"
          :disabled="deleting"
          @click="confirmDelete = true"
        >
          删除讨论
        </button>
      </div>

      <div class="post-block">
        <div class="detail-prose-limit">
          <MarkdownBody class="pb-body" :content="issue.content" />
        </div>
      </div>

      <section class="replies">
        <div class="replies-head">
          <h2>{{ issue.replies.length }} 条回复</h2>
        </div>
        <EmptyState v-if="issue.replies.length === 0" title="还没有回复" hint="成为第一个分享看法的人。" />
        <div v-for="(reply, index) in issue.replies" :key="reply.id" class="reply">
          <div class="r-head">
            <AppAvatar
              :nickname="reply.author.nickname"
              :avatar-url="reply.author.avatarUrl"
              :user-id="reply.author.id"
            />
            <RouterLink class="r-name" :to="{ name: 'user-profile', params: { id: reply.author.username } }">
              {{ reply.author.nickname }}
            </RouterLink>
            <span class="r-time">{{ timeAgo(reply.createdAt) }}</span>
            <span class="r-floor">#{{ index + 1 }}</span>
          </div>
          <div class="detail-prose-limit">
            <MarkdownBody class="r-body" :content="reply.content" />
          </div>
        </div>
      </section>

      <form v-if="auth.isLoggedIn" class="composer" @submit.prevent="submitReply">
        <label class="sr-only">写下你的回复</label>
        <MarkdownEditor
          v-model="replyContent"
          aria-label="写下你的回复"
          min-height="8rem"
          placeholder="写下你的回复…… 支持 **粗体**、`代码` 与 > 引用"
        />
        <div class="cmp-foot">
          <span class="hint">友善、具体、可复现 —— 社区公约</span>
          <button class="btn btn-primary" type="submit" :disabled="submittingReply">
            {{ submittingReply ? '发布中…' : '发布回复' }}
          </button>
        </div>
      </form>
      <div v-else class="composer">
        <p class="login-hint">
          <RouterLink class="login-link" :to="{ name: 'login', query: { redirect: route.fullPath } }">
            登录
          </RouterLink>
          后即可参与回复。
        </p>
      </div>
    </article>

    <template #aside>
      <ContextRailCard v-if="tocHeadings.length > 0" title="本页目录">
        <MarkdownToc :headings="tocHeadings" />
      </ContextRailCard>

      <ContextRailCard title="讨论概览">
        <dl class="meta-dl">
          <div class="meta-dl-row">
            <dt>状态</dt>
            <dd><StatusBadge kind="issue" :value="issue.status" /></dd>
          </div>
          <div class="meta-dl-row">
            <dt>回复数</dt>
            <dd>{{ issue.replyCount }} 条</dd>
          </div>
          <div class="meta-dl-row">
            <dt>发布于</dt>
            <dd>{{ formatDateTime(issue.createdAt) }}</dd>
          </div>
          <div v-if="issue.answeredBy" class="meta-dl-row">
            <dt>解答人</dt>
            <dd>
              <RouterLink class="inline-user" :to="{ name: 'user-profile', params: { id: issue.answeredBy.username } }">
                {{ issue.answeredBy.nickname }}
              </RouterLink>
            </dd>
          </div>
        </dl>
      </ContextRailCard>

      <ContextRailCard title="发起人">
        <RouterLink class="author-card" :to="{ name: 'user-profile', params: { id: issue.author.username } }">
          <AppAvatar
            :nickname="issue.author.nickname"
            :avatar-url="issue.author.avatarUrl"
            :user-id="issue.author.id"
            size="lg"
          />
          <div class="author-meta">
            <strong>{{ issue.author.nickname }}</strong>
            <span>@{{ issue.author.username }} · {{ roleLabel(issue.author.role) }}</span>
          </div>
        </RouterLink>
      </ContextRailCard>

      <AiQuickCard
        v-if="auth.canUseAi"
        title="AI 讨论助手"
        description="基于当前讨论上下文快速提炼要点或给出排查思路。"
        :source-context="aiContext"
        :suggestions="[
          `梳理《${issue.title}》的已有回答与关键结论`,
          '针对这个讨论我该如何复现或排查？',
        ]"
      />

      <ContextRailCard v-if="issue.tags.length > 0" title="相关讨论">
        <div class="tag-links">
          <RouterLink
            v-for="t in issue.tags"
            :key="t"
            class="tag-link-item"
            :to="{ name: 'issues', query: { tag: t, page: 1 } }"
          >
            #{{ t }} 同标签讨论 →
          </RouterLink>
        </div>
      </ContextRailCard>
    </template>
  </ContentLayout>

  <div v-else class="container thread">
    <LoadingState v-if="loading" class="thread-loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>
    <EmptyState v-else title="讨论不存在" hint="它可能已被删除。" />
  </div>

  <ConfirmModal
    v-if="confirmDelete"
    title="确认删除讨论？"
    message="讨论与其回复将一并隐藏，可在后台回收站恢复。"
    confirm-text="删除"
    :busy="deleting"
    @confirm="removeIssue"
    @cancel="confirmDelete = false"
  />
</template>

<style scoped>
.issue-detail {
  padding-block: 0;
}

.detail-prose-limit {
  max-width: 78ch;
}

.head-tags {
  margin-top: 1rem;
}

.status-toolbar {
  margin-top: 1.25rem;
}

.status-label {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}

.status-delete {
  margin-left: auto;
}

.thread-loading {
  margin-top: 3rem;
}

.login-hint {
  color: var(--ink-muted);
}

.login-link {
  color: var(--clay-dark);
}

.meta-dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.meta-dl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: var(--fs-meta);
}

.meta-dl-row dt {
  color: var(--ink-faint);
}

.meta-dl-row dd {
  margin: 0;
  color: var(--ink);
  text-align: right;
}

.author-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.45rem;
  border-radius: var(--br-12);
}

.author-card:hover {
  background: var(--bg-sunken);
}

.author-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}

.author-meta strong {
  font-size: var(--fs-meta);
  color: var(--ink);
}

.author-meta span {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.tag-links {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.tag-link-item {
  padding: 0.45rem 0.65rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.tag-link-item:hover {
  color: var(--clay-dark);
}

@media (max-width: 480px) {
  .r-head {
    flex-wrap: wrap;
    row-gap: 0.15rem;
  }

  .r-name {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .select-sm,
  .btn-sm {
    min-height: 40px;
  }

  .crumbs a {
    padding: 0.65rem 0.35rem;
  }
}
</style>
