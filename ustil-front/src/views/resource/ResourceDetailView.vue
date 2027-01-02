<script setup lang="ts">
/* 资料详情页（/resources/:id，支持 slug 与旧 UUID 自动规范化） */
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { resourcesApi } from '@/api/request'
import type { ResourceItem } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatDateTime, roleLabel, timeAgo } from '@/utils/format'
import {
  RESOURCE_CATEGORY_LABELS,
  RESOURCE_CATEGORY_TONES,
  formatFileSize,
  resourceAttachmentDownloadUrl,
} from '@/utils/resources'
import AiQuickCard from '@/components/AiQuickCard.vue'
import AppAvatar from '@/components/AppAvatar.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownBody from '@/components/MarkdownBody.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TagsChips from '@/components/TagsChips.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const resource = ref<ResourceItem | null>(null)
const related = ref<ResourceItem[]>([])
const loading = ref(true)
const error = ref('')
const confirmDelete = ref(false)
const deleting = ref(false)
const pinBusy = ref(false)
const reviewBusy = ref(false)
const rejectPromptOpen = ref(false)
const rejectNote = ref('')

const routeId = computed(() => String(route.params.id ?? ''))

const isAuthor = computed(() => Boolean(auth.user && resource.value?.creatorId === auth.user.id))
const isStaff = computed(() => auth.canManageResources)
const canEdit = computed(() => {
  if (!resource.value) return false
  if (isStaff.value) return true
  if (!isAuthor.value) return false
  if (auth.role === 'MEMBER') return resource.value.status !== 'PUBLISHED'
  return auth.role === 'ALUMNI'
})
const canDelete = computed(() => {
  if (!resource.value) return false
  if (isStaff.value) return true
  if (!isAuthor.value) return false
  if (auth.role === 'MEMBER') return resource.value.status !== 'PUBLISHED'
  return auth.role === 'ALUMNI'
})

const aiContext = computed(() =>
  resource.value
    ? { type: 'RESOURCE' as const, id: resource.value.id, title: resource.value.title }
    : null,
)

const categoryLabel = computed(() =>
  resource.value ? (RESOURCE_CATEGORY_LABELS[resource.value.category] ?? resource.value.category) : '',
)
const categoryTone = computed(() =>
  resource.value ? (RESOURCE_CATEGORY_TONES[resource.value.category] ?? 'peach') : 'peach',
)

async function loadRelated(current: ResourceItem): Promise<void> {
  try {
    const res = await resourcesApi.list({
      page: 1,
      pageSize: 5,
      category: current.category,
    })
    related.value = res.items.filter((item) => item.id !== current.id).slice(0, 4)
  } catch {
    related.value = []
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  related.value = []
  try {
    const data = await resourcesApi.get(routeId.value)
    resource.value = data
    if (route.params.id !== contentPathId(data)) {
      void router.replace({ name: 'resource-detail', params: { id: contentPathId(data) } })
    }
    void loadRelated(data)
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

async function togglePin(): Promise<void> {
  if (!resource.value || pinBusy.value || !isStaff.value) return
  pinBusy.value = true
  try {
    const updated = await resourcesApi.setPinned(resource.value.id, !resource.value.pinned)
    resource.value = updated
    toast.show(updated.pinned ? '已置顶该资料' : '已取消置顶')
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    pinBusy.value = false
  }
}

async function reviewAction(action: 'approve' | 'reject' | 'unpublish', note?: string): Promise<void> {
  if (!resource.value || reviewBusy.value || !isStaff.value) return
  if (action === 'reject' && !note?.trim()) {
    toast.show('请填写驳回原因')
    return
  }
  reviewBusy.value = true
  try {
    const updated = await resourcesApi.review(resource.value.id, { action, note: note?.trim() || undefined })
    resource.value = updated
    rejectPromptOpen.value = false
    rejectNote.value = ''
    toast.show(
      action === 'approve' ? '已通过审核并公开发布' : action === 'reject' ? '已驳回该资料投稿' : '已转为待审下架',
    )
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    reviewBusy.value = false
  }
}

async function remove(): Promise<void> {
  if (!resource.value || deleting.value) return
  deleting.value = true
  try {
    await resourcesApi.remove(resource.value.id)
    toast.show('已移入回收站')
    await router.push({ name: 'resources' })
  } catch (err) {
    confirmDelete.value = false
    toast.show(describeError(err))
  } finally {
    deleting.value = false
  }
}

watch(() => route.params.id, (next, prev) => {
  if (next && next !== prev) void load()
})
onMounted(load)
</script>

<template>
  <ContentLayout v-if="resource" variant="detail">
    <article class="thread resource-detail">
      <nav class="crumbs" aria-label="面包屑">
        <RouterLink :to="{ name: 'home' }">首页</RouterLink>
        <span>/</span>
        <RouterLink :to="{ name: 'resources' }">资料库</RouterLink>
        <span>/</span>
        <span>{{ categoryLabel }}</span>
      </nav>

      <header class="thread-head detail-prose-limit">
        <div class="head-badges">
          <span v-if="resource.pinned" class="badge badge-clay">置顶推荐</span>
          <span class="tag tag-cat" :data-tone="categoryTone">{{ categoryLabel }}</span>
          <span v-if="resource.attachment" class="badge badge-plum">含附件文件</span>
        </div>
        <h1>{{ resource.title }}</h1>
        <TagsChips v-if="resource.tags.length > 0" class="head-tags" :tags="resource.tags" target="resources" />

        <div v-if="resource.status !== 'PUBLISHED'" class="status-banner" :class="`st-${resource.status.toLowerCase()}`">
          <StatusBadge kind="resource" :value="resource.status" />
          <span v-if="resource.status === 'PENDING'" class="st-hint">该资料正在等待负责人审核，暂未对全站公开。</span>
          <span v-else-if="resource.status === 'REJECTED'" class="st-hint">
            该资料未通过审核<span v-if="resource.reviewNote">：{{ resource.reviewNote }}</span>
          </span>
        </div>

        <div class="tc-meta">
          <RouterLink class="who" :to="{ name: 'user-profile', params: { id: resource.creatorUsername } }">
            <AppAvatar
              :nickname="resource.creatorName"
              :avatar-url="''"
              :user-id="resource.creatorId"
              size="sm"
            />
            {{ resource.creatorName }}
          </RouterLink>
          <span class="num">收录于 {{ timeAgo(resource.createdAt) }}</span>
          <span class="num">更新于 {{ formatDateTime(resource.updatedAt) }}</span>
        </div>
      </header>

      <!-- 核心获取动作区：外链 + 附件下载 -->
      <section class="resource-actions-card detail-prose-limit" aria-label="获取资料">
        <div class="ra-main">
          <a
            v-if="resource.url"
            class="btn btn-clay"
            :href="resource.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            访问外部链接 ↗
          </a>

          <a
            v-if="resource.attachment"
            class="btn"
            :class="resource.url ? 'btn-secondary' : 'btn-clay'"
            :href="resourceAttachmentDownloadUrl(resource.attachment.id)"
            target="_blank"
            rel="noopener"
          >
            下载附件：{{ resource.attachment.originalName }}（{{ formatFileSize(resource.attachment.size) }}）
          </a>
        </div>
        <p v-if="resource.url" class="ra-url">{{ resource.url }}</p>

        <div class="ra-ops">
          <button
            v-if="isStaff"
            class="btn btn-ghost btn-sm"
            type="button"
            :disabled="pinBusy"
            @click="togglePin"
          >
            {{ resource.pinned ? '取消置顶' : '置顶推荐' }}
          </button>
          <button
            v-if="isStaff && resource.status === 'PENDING'"
            class="btn btn-clay btn-sm"
            type="button"
            :disabled="reviewBusy"
            @click="reviewAction('approve')"
          >
            通过审核
          </button>
          <button
            v-if="isStaff && resource.status === 'PENDING'"
            class="btn btn-secondary btn-sm"
            type="button"
            :disabled="reviewBusy"
            @click="rejectPromptOpen = !rejectPromptOpen"
          >
            驳回投稿
          </button>
          <button
            v-if="isStaff && resource.status === 'PUBLISHED'"
            class="btn btn-ghost btn-sm"
            type="button"
            :disabled="reviewBusy"
            @click="reviewAction('unpublish')"
          >
            下架待审
          </button>
          <RouterLink
            v-if="canEdit"
            class="btn btn-secondary btn-sm"
            :to="{ name: 'resource-edit', params: { id: contentPathId(resource) } }"
          >
            编辑
          </RouterLink>
          <button v-if="canDelete" class="btn btn-ghost btn-sm" type="button" @click="confirmDelete = true">
            删除
          </button>
        </div>

        <form v-if="rejectPromptOpen" class="reject-inline" @submit.prevent="reviewAction('reject', rejectNote)">
          <label for="detail-reject-note">请填写驳回原因（将通知投稿人）</label>
          <div class="reject-row">
            <input
              id="detail-reject-note"
              v-model="rejectNote"
              type="text"
              maxlength="500"
              placeholder="例如：链接失效 / 介绍过于简略 / 分类不准确"
            >
            <button class="btn btn-danger btn-sm" type="submit" :disabled="reviewBusy">确认驳回</button>
            <button class="btn btn-ghost btn-sm" type="button" @click="rejectPromptOpen = false">取消</button>
          </div>
        </form>
      </section>

      <!-- 正文介绍 -->
      <section class="post-block detail-prose-limit">
        <h2 class="sec-heading">资料说明</h2>
        <MarkdownBody v-if="resource.description" class="pb-body" :content="resource.description" />
        <p v-else class="empty-desc">暂未填写详细介绍，请直接点击上方按钮访问链接或下载附件。</p>
      </section>
    </article>

    <template #aside>
      <ContextRailCard title="收录贡献者">
        <RouterLink class="author-card" :to="{ name: 'user-profile', params: { id: resource.creatorUsername } }">
          <AppAvatar
            :nickname="resource.creatorName"
            :avatar-url="''"
            :user-id="resource.creatorId"
            size="lg"
          />
          <div class="author-meta">
            <strong>{{ resource.creatorName }}</strong>
            <span>@{{ resource.creatorUsername }}</span>
          </div>
        </RouterLink>
        <div class="author-foot">
          <span>分类：{{ categoryLabel }}</span>
          <span>贡献者角色：{{ isAuthor && auth.role ? roleLabel(auth.role) : '社区成员' }}</span>
        </div>
      </ContextRailCard>

      <AiQuickCard
        v-if="auth.canUseAi"
        title="AI 资料助手"
        description="基于社区资料库与知识库，为你解读这份资料的适用场景或推荐延伸学习路径。"
        :source-context="aiContext"
        :suggestions="[
          `帮我梳理《${resource.title}》适合什么阶段的同学`,
          '社区资料库里还有哪些同方向的推荐资源？',
        ]"
      />

      <ContextRailCard :title="`同分类 · ${categoryLabel}`">
        <div v-if="related.length > 0" class="related-list">
          <RouterLink
            v-for="item in related"
            :key="item.id"
            class="related-item"
            :to="{ name: 'resource-detail', params: { id: contentPathId(item) } }"
          >
            <strong>{{ item.title }}</strong>
            <span>{{ item.attachment ? '含附件' : '外部链接' }} · {{ timeAgo(item.createdAt) }}</span>
          </RouterLink>
        </div>
        <p v-else class="rail-empty">该分类下暂无其他推荐资料。</p>
        <RouterLink
          class="btn btn-ghost btn-sm rail-more-btn"
          :to="{ name: 'resources', query: { category: resource.category, page: 1 } }"
        >
          查看全部{{ categoryLabel }} →
        </RouterLink>
      </ContextRailCard>

      <ContextRailCard v-if="resource.tags.length > 0" title="同标签探索">
        <div class="tag-links">
          <RouterLink
            v-for="t in resource.tags"
            :key="t"
            class="tag-link-item"
            :to="{ name: 'resources', query: { tag: t, page: 1 } }"
          >
            #{{ t }} 相关资料 →
          </RouterLink>
        </div>
      </ContextRailCard>
    </template>
  </ContentLayout>

  <div v-else class="container thread">
    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="无法查看该资料" :hint="error">
      <p>
        <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
      </p>
    </EmptyState>
    <EmptyState v-else title="资料不存在" hint="它可能已被删除或尚未公开。" />

    <ConfirmModal
      v-if="confirmDelete"
      title="确认删除该资料？"
      message="删除后可在后台回收站恢复"
      confirm-text="删除"
      :busy="deleting"
      @confirm="remove"
      @cancel="confirmDelete = false"
    />
  </div>

  <ConfirmModal
    v-if="resource && confirmDelete"
    title="确认删除该资料？"
    message="删除后可在后台回收站恢复"
    confirm-text="删除"
    :busy="deleting"
    @confirm="remove"
    @cancel="confirmDelete = false"
  />
</template>

<style scoped>
.resource-detail {
  padding-block: 0;
}

.detail-prose-limit {
  max-width: 78ch;
}

.head-badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.75rem;
}

.head-tags {
  margin-top: 0.9rem;
}

.st-hint {
  font-size: 0.85rem;
}

.resource-actions-card {
  margin-top: 1.25rem;
  padding: 1.15rem 1.25rem;
  border-radius: var(--br-16);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.ra-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.7rem;
}

.ra-url {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--ink-faint);
  word-break: break-all;
}

.ra-ops {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding-top: 0.6rem;
  border-top: var(--bw-sm) solid var(--border);
}

.reject-inline {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.75rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  font-size: var(--fs-small);
}

.reject-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.reject-row input {
  flex: 1;
  min-width: 12rem;
}

.sec-heading {
  font-size: 1.05rem;
  font-weight: var(--fw-semibold);
  color: var(--ink);
  margin-bottom: 0.85rem;
}

.empty-desc {
  color: var(--ink-faint);
  font-size: var(--fs-small);
}

.author-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.45rem;
  border-radius: var(--br-12);
  transition: background var(--t-fast) var(--ease);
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

.author-meta span,
.author-foot {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.author-foot {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-top: 0.55rem;
  padding-top: 0.55rem;
  border-top: var(--bw-sm) solid var(--border);
}

.related-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.related-item {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.5rem 0.65rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  transition: color var(--t-fast) var(--ease);
}

.related-item strong {
  font-size: var(--fs-small);
  color: var(--ink);
  line-height: 1.4;
}

.related-item span {
  font-size: 0.76rem;
  color: var(--ink-faint);
}

.related-item:hover strong {
  color: var(--clay-dark);
}

.rail-empty {
  font-size: var(--fs-small);
  color: var(--ink-faint);
  margin-bottom: 0.6rem;
}

.rail-more-btn {
  margin-top: 0.5rem;
  width: 100%;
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
</style>
