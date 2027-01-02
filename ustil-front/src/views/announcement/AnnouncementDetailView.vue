<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
/* 公告详情：舒适正文行宽 + 右侧辅助栏（信息卡 / 目录 TOC / 快捷入口） */
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { announcementsApi } from '@/api/request'
import type { AnnouncementItem } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatDateTime, timeAgo } from '@/utils/format'
import { extractMarkdownHeadings } from '@/utils/toc'
import ConfirmModal from '@/components/ConfirmModal.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownBody from '@/components/MarkdownBody.vue'
import MarkdownToc from '@/components/MarkdownToc.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const announcement = ref<AnnouncementItem | null>(null)
const loading = ref(true)
const error = ref('')
const confirmDelete = ref(false)
const deleting = ref(false)

const announcementId = computed(() => String(route.params.id))

/** 入口显隐仅为体验优化，权限以后端为准 */
const canManage = computed(() => {
  if (!announcement.value) return false
  return auth.canAccessAdmin || auth.user?.id === announcement.value.authorId
})

const tocHeadings = computed(() => extractMarkdownHeadings(announcement.value?.content ?? ''))

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    announcement.value = await announcementsApi.get(announcementId.value)
    // 旧 id 链接 → 301 到 slug 规范地址
    if (route.params.id !== contentPathId(announcement.value)) {
      void router.replace({ name: 'announcement-detail', params: { id: contentPathId(announcement.value) } })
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
  if (!announcement.value || deleting.value) return
  deleting.value = true
  try {
    await announcementsApi.remove(announcement.value.id)
    toast.show('已移入回收站')
    await router.push({ name: 'announcements' })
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
  <ContentLayout v-if="announcement" variant="detail">
    <article class="thread announcement-detail">
      <nav class="crumbs" aria-label="面包屑">
        <RouterLink :to="{ name: 'home' }">首页</RouterLink>
        <span>/</span>
        <RouterLink :to="{ name: 'announcements' }">公告栏</RouterLink>
        <span>/</span>
        <span>正文</span>
      </nav>

      <div class="thread-head detail-prose-limit">
        <div class="tc-top">
          <span v-if="announcement.pinned" class="tag tag-cat" data-tone="clay">置顶</span>
          <span class="tag tag-cat" data-tone="sky">公告</span>
        </div>
        <h1>{{ announcement.title }}</h1>
        <div class="tc-meta">
          <RouterLink class="who" :to="{ name: 'user-profile', params: { id: announcement.authorUsername } }">
            {{ announcement.authorName }}
          </RouterLink>
          <span class="num">{{ timeAgo(announcement.createdAt) }}</span>
          <span class="num">更新于 {{ formatDateTime(announcement.updatedAt) }}</span>
        </div>
      </div>

      <div class="post-block">
        <div class="detail-prose-limit">
          <MarkdownBody class="pb-body" :content="announcement.content" />
        </div>
        <div v-if="canManage" class="pb-actions">
          <RouterLink
            class="btn btn-secondary"
            :to="{ name: 'announcement-edit', params: { id: contentPathId(announcement) } }"
          >
            编辑
          </RouterLink>
          <button class="btn btn-ghost" type="button" @click="confirmDelete = true">
            删除
          </button>
        </div>
      </div>
    </article>

    <template #aside>
      <ContextRailCard v-if="tocHeadings.length > 0" title="本页目录">
        <MarkdownToc :headings="tocHeadings" />
      </ContextRailCard>

      <ContextRailCard title="公告信息">
        <dl class="ann-dl">
          <div class="ann-dl-row">
            <dt>类型</dt>
            <dd>{{ announcement.pinned ? '置顶公告' : '普通公告' }}</dd>
          </div>
          <div class="ann-dl-row">
            <dt>发布者</dt>
            <dd>
              <RouterLink class="inline-user" :to="{ name: 'user-profile', params: { id: announcement.authorUsername } }">
                {{ announcement.authorName }}
              </RouterLink>
            </dd>
          </div>
          <div class="ann-dl-row">
            <dt>发布时间</dt>
            <dd>{{ formatDateTime(announcement.createdAt) }}</dd>
          </div>
          <div class="ann-dl-row">
            <dt>更新时间</dt>
            <dd>{{ formatDateTime(announcement.updatedAt) }}</dd>
          </div>
        </dl>
      </ContextRailCard>

      <ContextRailCard title="快捷导航">
        <div class="rail-links">
          <RouterLink class="rail-nav" :to="{ name: 'announcements' }">全部公告 →</RouterLink>
          <RouterLink class="rail-nav" :to="{ name: 'articles' }">社区文章 →</RouterLink>
          <RouterLink class="rail-nav" :to="{ name: 'resources' }">学习资料库 →</RouterLink>
        </div>
      </ContextRailCard>
    </template>
  </ContentLayout>

  <div v-else class="container thread">
    <LoadingState v-if="loading" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>
    <EmptyState v-else title="公告不存在" hint="它可能已被删除。" />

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
    v-if="announcement && confirmDelete"
    title="确认删除？"
    message="删除后可在后台回收站恢复"
    confirm-text="删除"
    :busy="deleting"
    @confirm="remove"
    @cancel="confirmDelete = false"
  />
</template>

<style scoped>
.announcement-detail {
  padding-block: 0;
}

.detail-prose-limit {
  max-width: 78ch;
}

.ann-dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.ann-dl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  font-size: var(--fs-meta);
}

.ann-dl-row dt {
  color: var(--ink-faint);
}

.ann-dl-row dd {
  margin: 0;
  color: var(--ink);
  text-align: right;
}

.rail-links {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.rail-nav {
  padding: 0.45rem 0.65rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.rail-nav:hover {
  color: var(--clay-dark);
}

@media (max-width: 820px) {
  .btn-sm {
    min-height: 2.5rem;
  }
}
</style>
