<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
/* 公告新建/编辑独立页：统一 EditorShell（72rem + 底部粘性保存条） */
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { announcementsApi } from '@/api/request'
import type {
  AnnouncementCreateRequest,
  AnnouncementItem,
  AnnouncementUpdateRequest,
} from '@/api/types'
import AnnouncementForm from '@/components/AnnouncementForm.vue'
import EmptyState from '@/components/EmptyState.vue'
import EditorShell from '@/components/layout/EditorShell.vue'
import LoadingState from '@/components/LoadingState.vue'
import { useToastStore } from '@/stores/toast'

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const isEdit = computed(() => route.name === 'announcement-edit')
const announcementId = computed(() => String(route.params.id ?? ''))

const recordId = ref('')
const formRef = ref<InstanceType<typeof AnnouncementForm> | null>(null)
const initial = ref<{ title: string; content: string; pinned: boolean } | null>(null)
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const formError = ref('')

const crumbs = computed(() => [
  { label: '首页', to: { name: 'home' } },
  { label: '公告栏', to: { name: 'announcements' } },
  { label: isEdit.value ? '编辑公告' : '发布公告' },
])

async function load(): Promise<void> {
  if (!isEdit.value) return
  loading.value = true
  loadError.value = ''
  try {
    const item: AnnouncementItem = await announcementsApi.get(announcementId.value)
    recordId.value = item.id
    if (route.params.id !== contentPathId(item)) {
      void router.replace({ name: 'announcement-edit', params: { id: contentPathId(item) } })
    }
    initial.value = { title: item.title, content: item.content, pinned: item.pinned }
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

async function submit(
  payload: AnnouncementCreateRequest | AnnouncementUpdateRequest,
): Promise<void> {
  if (saving.value) return
  saving.value = true
  formError.value = ''
  try {
    if (isEdit.value) {
      await announcementsApi.update(recordId.value, payload)
      toast.show('公告已更新')
      await router.push({ name: 'announcement-detail', params: { id: announcementId.value } })
    } else {
      await announcementsApi.create(payload as AnnouncementCreateRequest)
      toast.show('公告已发布')
      await router.push({ name: 'announcements' })
    }
  } catch (err) {
    formError.value = describeError(err)
  } finally {
    saving.value = false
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
    :title="isEdit ? '编辑公告' : '发布公告'"
    lead="公告以 Markdown 书写，发布后展示在公告栏与首页。"
    :status-hint="isEdit ? '编辑模式' : '面向全站发布'"
    status-tone="clay"
    :submit-text="saving ? '保存中…' : isEdit ? '保存修改' : '发布公告'"
    :submitting="saving"
    :can-submit="!loading && !loadError && !saving"
    :show-actions="!loading && !loadError"
    @submit="triggerSubmit"
    @cancel="cancel"
  >
    <LoadingState v-if="loading" class="form-col" />
    <EmptyState v-else-if="loadError" title="加载失败" :hint="loadError">
      <p>
        <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
      </p>
      <p>
        <button class="btn btn-secondary" type="button" @click="router.back()">返回</button>
      </p>
    </EmptyState>
    <AnnouncementForm
      v-else
      ref="formRef"
      :mode="isEdit ? 'edit' : 'create'"
      :initial="initial ?? undefined"
      :busy="saving"
      :error="formError"
      hide-actions
      @submit="submit"
      @cancel="cancel"
    />
  </EditorShell>
</template>

<style scoped>
@media (max-width: 820px) {
  .btn-sm {
    min-height: 2.5rem;
  }
}
</style>
