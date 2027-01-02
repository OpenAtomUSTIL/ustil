<script setup lang="ts">
/* 资源新建/编辑独立页：统一 EditorShell（72rem + 底部粘性保存条）
   - MEMBER 投稿进入审核队列（PENDING），ALUMNI/WHEEL/ADMIN 直接发布（PUBLISHED）
   - 被驳回的投稿编辑保存后自动重新进入待审状态 */
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { resourcesApi } from '@/api/request'
import type { AttachmentView, ResourceCategory, ResourceItem } from '@/api/types'
import EmptyState from '@/components/EmptyState.vue'
import EditorShell from '@/components/layout/EditorShell.vue'
import LoadingState from '@/components/LoadingState.vue'
import ResourceForm, { type ResourceFormPayload } from '@/components/ResourceForm.vue'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const isEdit = computed(() => route.name === 'resource-edit')
const resourceId = computed(() => String(route.params.id ?? ''))
const needsReview = computed(() => auth.role === 'MEMBER')
const canPin = computed(() => auth.canManageResources)

const recordId = ref('')
const recordSlug = ref('')
const recordStatus = ref<ResourceItem['status']>('PUBLISHED')
const recordReviewNote = ref<string | null>(null)
const formRef = ref<InstanceType<typeof ResourceForm> | null>(null)
const uploadProgress = ref<number | null>(null)

const initial = ref<{
  title: string
  description: string
  url: string
  category: ResourceCategory
  tags: string[]
  pinned: boolean
  attachment: AttachmentView | null
} | null>(null)
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const formError = ref('')

const crumbs = computed(() => [
  { label: '首页', to: { name: 'home' } },
  { label: '资料库', to: { name: 'resources' } },
  { label: isEdit.value ? '编辑资料' : '投稿资料' },
])

const shellTitle = computed(() => {
  if (isEdit.value) return '编辑资料'
  return needsReview.value ? '投稿新资料' : '收录新资料'
})

const shellLead = computed(() => {
  if (isEdit.value && recordStatus.value === 'REJECTED' && recordReviewNote.value) {
    return `原投稿未通过审核（${recordReviewNote.value}）。修改并保存后将重新提交审核。`
  }
  if (needsReview.value) {
    return '收录对社区有帮助的学习路线、开源仓库、竞赛靶场、文档或电子书。成员投稿需负责人审核后公开。'
  }
  return '收录对社区有用的学习路线、教程课程、开源仓库、竞赛资源、文档与电子书，支持外链与文件附件。'
})

const shellHint = computed(() => {
  if (isEdit.value) {
    if (recordStatus.value === 'REJECTED') return '驳回重提模式'
    if (recordStatus.value === 'PENDING') return '待审修改'
    return '编辑模式'
  }
  return needsReview.value ? '先审后发' : '直接发布'
})

const submitText = computed(() => {
  if (saving.value) return '保存中…'
  if (isEdit.value) {
    return recordStatus.value === 'REJECTED' && needsReview.value ? '重新提交审核' : '保存修改'
  }
  return needsReview.value ? '提交投稿' : '发布资料'
})

async function load(): Promise<void> {
  if (!isEdit.value) return
  loading.value = true
  loadError.value = ''
  try {
    const item: ResourceItem = await resourcesApi.get(resourceId.value)
    recordId.value = item.id
    recordSlug.value = contentPathId(item)
    recordStatus.value = item.status
    recordReviewNote.value = item.reviewNote
    if (route.params.id !== contentPathId(item)) {
      void router.replace({ name: 'resource-edit', params: { id: contentPathId(item) } })
    }
    initial.value = {
      title: item.title,
      description: item.description ?? '',
      url: item.url ?? '',
      category: item.category,
      tags: [...item.tags],
      pinned: item.pinned,
      attachment: item.attachment,
    }
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    loadError.value = describeError(err)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})

async function submit(payload: ResourceFormPayload): Promise<void> {
  if (saving.value) return
  saving.value = true
  formError.value = ''
  uploadProgress.value = payload.file ? 0 : null
  try {
    const progressCb = (pct: number): void => {
      uploadProgress.value = pct
    }
    const saved = isEdit.value
      ? await resourcesApi.update(recordId.value, payload, progressCb)
      : await resourcesApi.create(payload, progressCb)

    if (isEdit.value) {
      toast.show(
        saved.status === 'PENDING' && recordStatus.value === 'REJECTED'
          ? '已重新提交审核，待负责人通过后公开'
          : '资料已更新',
      )
    } else {
      toast.show(saved.status === 'PENDING' ? '资料已提交，等待负责人审核后公开' : '资料已发布')
    }
    if (saved.status === 'PUBLISHED') {
      await router.push({ name: 'resource-detail', params: { id: contentPathId(saved) } })
    } else {
      await router.push({ name: 'resources', query: { view: 'mine' } })
    }
  } catch (err) {
    formError.value = describeError(err)
  } finally {
    saving.value = false
    uploadProgress.value = null
  }
}

function triggerSubmit(): void {
  formRef.value?.submit()
}

function cancel(): void {
  router.back()
}
</script>

<template>
  <EditorShell
    :crumbs="crumbs"
    :title="shellTitle"
    :lead="shellLead"
    :status-hint="shellHint"
    :submit-text="submitText"
    :submitting="saving"
    :can-submit="!loading && !loadError && !saving"
    :show-actions="!loading && !loadError"
    @submit="triggerSubmit"
    @cancel="cancel"
  >
    <div v-if="!isEdit && needsReview" class="review-notice">
      <strong>投稿说明：</strong>你的资料提交后将进入待审队列，负责人审核通过后将在资料库公开；你可以随时在「我的投稿」中查看进度或修改被驳回的条目。
    </div>
    <div v-else-if="isEdit && recordStatus === 'REJECTED' && recordReviewNote" class="review-notice rejected">
      <strong>驳回原因：</strong>{{ recordReviewNote }}（保存后将自动重新提交审核）
    </div>

    <LoadingState v-if="loading" class="form-col" />
    <EmptyState v-else-if="loadError" title="加载失败" :hint="loadError">
      <p>
        <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
      </p>
      <p>
        <button class="btn btn-secondary" type="button" @click="router.back()">返回</button>
      </p>
    </EmptyState>
    <ResourceForm
      v-else
      ref="formRef"
      :initial="initial ?? undefined"
      :can-pin="canPin"
      :submit-label="submitText"
      :busy="saving"
      :upload-progress="uploadProgress"
      :error="formError"
      hide-actions
      @submit="submit"
      @cancel="cancel"
    />
  </EditorShell>
</template>

<style scoped>
.review-notice {
  margin-bottom: 1.15rem;
  padding: 0.8rem 1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--tint-clay-bd);
  background: var(--tint-clay-bg);
  color: var(--ink);
  font-size: var(--fs-small);
  line-height: 1.6;
}

.review-notice.rejected {
  border-color: var(--error-bd);
  background: var(--error-bg);
  color: var(--error);
}
</style>
