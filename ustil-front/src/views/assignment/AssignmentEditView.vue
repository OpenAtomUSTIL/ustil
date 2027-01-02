<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { assignmentsApi } from '@/api/request'
import { useToastStore } from '@/stores/toast'
import { toDatetimeLocalValue } from '@/utils/format'
import EditorShell from '@/components/layout/EditorShell.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import { TITLE_MAX, checkTitle } from '@/utils/limits'

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const assignmentId = computed(() => String(route.params.id))

const recordId = ref('')
const title = ref('')
const description = ref('')
const startAt = ref('')
const deadlineAt = ref('')
const error = ref('')
const loading = ref(true)
const submitting = ref(false)

const crumbs = computed(() => [
  { label: '首页', to: { name: 'home' } },
  { label: '作业', to: { name: 'assignments' } },
  { label: '编辑作业' },
])

onMounted(async () => {
  loading.value = true
  try {
    const assignment = await assignmentsApi.get(assignmentId.value)
    recordId.value = assignment.id
    if (route.params.id !== contentPathId(assignment)) {
      void router.replace({ name: 'assignment-edit', params: { id: contentPathId(assignment) } })
    }
    title.value = assignment.title
    description.value = assignment.description
    startAt.value = toDatetimeLocalValue(assignment.startAt)
    deadlineAt.value = toDatetimeLocalValue(assignment.deadlineAt)
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
})

async function submit(): Promise<void> {
  if (submitting.value || loading.value) return
  error.value = ''

  const titleProblem = checkTitle(title.value)
  if (titleProblem) {
    error.value = titleProblem
    return
  }

  const start = new Date(startAt.value)
  const deadline = new Date(deadlineAt.value)
  if (Number.isNaN(start.getTime()) || Number.isNaN(deadline.getTime())) {
    error.value = '请填写开始与截止时间'
    return
  }
  if (deadline.getTime() <= start.getTime()) {
    error.value = '截止时间必须晚于开始时间'
    return
  }

  if (!description.value.trim()) {
    error.value = '请填写任务说明'
    return
  }

  submitting.value = true
  try {
    await assignmentsApi.update(recordId.value, {
      title: title.value.trim(),
      description: description.value,
      startAt: start.toISOString(),
      deadlineAt: deadline.toISOString(),
    })
    toast.show('作业已更新')
    await router.push({ name: 'assignment-detail', params: { id: assignmentId.value } })
  } catch (err) {
    error.value = describeError(err)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <EditorShell
    :crumbs="crumbs"
    title="编辑作业"
    lead="修改任务说明与时间窗口。提交窗口由服务端按开始/截止时间判定。"
    status-hint="编辑模式"
    :submit-text="submitting ? '保存中…' : '保存修改'"
    :submitting="submitting"
    :can-submit="!loading && !submitting"
    :show-actions="!loading"
    @submit="submit"
    @cancel="router.back()"
  >
    <div v-if="error" class="form-error form-col">{{ error }}</div>
    <LoadingState v-if="loading" class="form-col" />

    <form v-else class="form-grid" @submit.prevent="submit">
      <div class="field">
        <label for="assignment-title">标题</label>
        <input id="assignment-title" v-model="title" type="text" required :maxlength="TITLE_MAX" placeholder="例如：第三周练习 —— 实现一个简易词法分析器">
      </div>
      <div class="field">
        <label>任务说明（Markdown）</label>
        <MarkdownEditor
          v-model="description"
          aria-label="任务说明（Markdown）"
          min-height="20rem"
          placeholder="说明任务目标、要求与提交物格式"
        />
      </div>
      <div class="date-grid">
        <div class="field">
          <label for="assignment-start">开始时间（本地时区）</label>
          <input id="assignment-start" v-model="startAt" type="datetime-local" required>
          <div class="hint">将以 UTC 时间提交给后端，展示时转回本地时区</div>
        </div>
        <div class="field">
          <label for="assignment-deadline">截止时间（本地时区）</label>
          <input id="assignment-deadline" v-model="deadlineAt" type="datetime-local" required>
        </div>
      </div>
    </form>
  </EditorShell>
</template>

<style scoped>
.date-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem;
}

@media (max-width: 820px) {
  .date-grid {
    grid-template-columns: 1fr;
  }
}
</style>
