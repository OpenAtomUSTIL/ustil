<script setup lang="ts">
import { formatReadingTime } from '@/utils/reading-time'
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { articlesApi } from '@/api/request'
import type { ArticleDetail } from '@/api/types'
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
import MarkdownToc from '@/components/MarkdownToc.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TagsChips from '@/components/TagsChips.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const article = ref<ArticleDetail | null>(null)
const loading = ref(true)
const error = ref('')
const confirmDelete = ref(false)
const deleting = ref(false)

const articleId = computed(() => String(route.params.id))

const isAuthor = computed(() => auth.user !== null && article.value?.author.id === auth.user.id)
const isMember = computed(() => auth.role === 'MEMBER')
const isPendingOrRejected = computed(() => article.value?.status === 'PENDING' || article.value?.status === 'REJECTED')

/** 入口显隐仅为体验优化，权限以后端为准 */
const canEdit = computed(() => {
  if (!isAuthor.value) return false
  if (isMember.value) return isPendingOrRejected.value
  return auth.canManageContent
})
const canDelete = computed(() => {
  if (auth.isAdmin) return true
  if (!isAuthor.value) return false
  if (isMember.value) return isPendingOrRejected.value
  return auth.canManageContent
})

const tocHeadings = computed(() => extractMarkdownHeadings(article.value?.content ?? ''))

const aiContext = computed(() =>
  article.value
    ? { type: 'ARTICLE' as const, id: article.value.id, title: article.value.title }
    : null,
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    article.value = await articlesApi.get(articleId.value)
    // 旧 id 链接 → 301 到 slug 规范地址
    if (article.value && route.params.id !== contentPathId(article.value)) {
      void router.replace({ name: 'article-detail', params: { id: contentPathId(article.value) } })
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

async function remove(): Promise<void> {
  if (!article.value || deleting.value) return
  deleting.value = true
  try {
    await articlesApi.remove(article.value.id)
    toast.show('已移入回收站')
    await router.push({ name: 'articles' })
  } catch (err) {
    confirmDelete.value = false
    toast.show(describeError(err))
  } finally {
    deleting.value = false
  }
}

onMounted(load)
</script>

<template>
  <ContentLayout v-if="article" variant="detail">
    <article class="thread article-detail">
      <nav class="crumbs" aria-label="面包屑">
        <RouterLink :to="{ name: 'home' }">首页</RouterLink>
        <span>/</span>
        <RouterLink :to="{ name: 'articles' }">文章</RouterLink>
        <span>/</span>
        <span>正文</span>
      </nav>

      <div class="thread-head detail-prose-limit">
        <h1>{{ article.title }}</h1>
        <TagsChips v-if="article.tags.length > 0" class="head-tags" :tags="article.tags" target="articles" />
        <div v-if="article.status !== 'PUBLISHED'" class="status-banner" :class="`st-${article.status.toLowerCase()}`">
          <StatusBadge kind="article" :value="article.status" />
          <span v-if="article.status === 'PENDING'" class="st-hint">文章已提交，等待管理员审核后发布</span>
          <span v-else-if="article.status === 'REJECTED'" class="st-hint">文章未通过审核<span v-if="article.reviewNote">：{{ article.reviewNote }}</span></span>
          <span v-else-if="article.status === 'HIDDEN'" class="st-hint">文章已被管理员隐藏</span>
        </div>
        <div class="tc-meta">
          <RouterLink class="who" :to="{ name: 'user-profile', params: { id: article.author.username } }">
            <AppAvatar
              :nickname="article.author.nickname"
              :avatar-url="article.author.avatarUrl"
              :user-id="article.author.id"
              size="lg"
            />
            {{ article.author.nickname }} · {{ roleLabel(article.author.role) }}
          </RouterLink>
          <span class="num">{{ timeAgo(article.createdAt) }}</span>
          <span v-if="formatReadingTime(article.readingMinutes)" class="num">{{ formatReadingTime(article.readingMinutes) }}</span>
          <span class="num">更新于 {{ formatDateTime(article.updatedAt) }}</span>
        </div>
      </div>

      <div class="post-block">
        <div class="detail-prose-limit">
          <MarkdownBody class="pb-body" :content="article.content" />
        </div>
        <div v-if="canEdit || canDelete" class="pb-actions">
          <RouterLink
            v-if="canEdit"
            class="btn btn-secondary"
            :to="{ name: 'article-edit', params: { id: contentPathId(article) } }"
          >
            编辑
          </RouterLink>
          <button v-if="canDelete" class="btn btn-ghost" type="button" @click="confirmDelete = true">
            删除
          </button>
        </div>
      </div>
    </article>

    <template #aside>
      <ContextRailCard v-if="tocHeadings.length > 0" title="本页目录">
        <MarkdownToc :headings="tocHeadings" />
      </ContextRailCard>

      <ContextRailCard title="作者信息">
        <RouterLink class="author-card" :to="{ name: 'user-profile', params: { id: article.author.username } }">
          <AppAvatar
            :nickname="article.author.nickname"
            :avatar-url="article.author.avatarUrl"
            :user-id="article.author.id"
            size="lg"
          />
          <div class="author-meta">
            <strong>{{ article.author.nickname }}</strong>
            <span>@{{ article.author.username }} · {{ roleLabel(article.author.role) }}</span>
          </div>
        </RouterLink>
      </ContextRailCard>

      <!-- AI 总结 / 就本文提问快捷卡（仅 MEMBER+ 显示，VISITOR 隐藏） -->
      <AiQuickCard
        v-if="auth.canUseAi"
        title="AI 阅读助手"
        description="快速提炼本文要点，或针对本文内容直接提问。"
        :source-context="aiContext"
        :suggestions="[
          `总结《${article.title}》的核心要点`,
          '这篇文章涉及哪些关键技术细节？',
        ]"
      />

      <ContextRailCard v-if="article.tags.length > 0" title="同标签探索">
        <div class="tag-links">
          <RouterLink
            v-for="t in article.tags"
            :key="t"
            class="tag-link-item"
            :to="{ name: 'articles', query: { tag: t, page: 1 } }"
          >
            #{{ t }} 相关文章 →
          </RouterLink>
        </div>
      </ContextRailCard>
    </template>
  </ContentLayout>

  <div v-else class="container thread">
    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <p>
        <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
      </p>
    </EmptyState>
    <EmptyState v-else title="文章不存在" hint="它可能已被删除。" />

    <ConfirmModal
      v-if="confirmDelete"
      title="确认删除？"
      message="删除后可在后台回收站恢复"
      confirm-text="删除"
      :busy="deleting"
      @confirm="remove"
      @cancel="confirmDelete = false"
    />
  </div>

  <ConfirmModal
    v-if="article && confirmDelete"
    title="确认删除？"
    message="删除后可在后台回收站恢复"
    confirm-text="删除"
    :busy="deleting"
    @confirm="remove"
    @cancel="confirmDelete = false"
  />
</template>

<style scoped>
.article-detail {
  padding-block: 0;
}

/* 恢复舒适阅读行宽（75-80ch），避免 88rem 宽屏下正文拉得过长 */
.detail-prose-limit {
  max-width: 78ch;
}

.head-tags {
  margin-top: 1rem;
}

.st-hint {
  font-size: 0.85rem;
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
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  .status-banner {
    flex-wrap: wrap;
    row-gap: 0.35rem;
  }

  .st-hint {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .crumbs a {
    padding: 0.65rem 0.35rem;
  }
}
</style>
