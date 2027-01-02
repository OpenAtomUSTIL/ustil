<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { assignmentsApi } from '@/api/request'
import { useToastStore } from '@/stores/toast'
import EditorShell from '@/components/layout/EditorShell.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import { TITLE_MAX, checkTitle } from '@/utils/limits'

const router = useRouter()
const toast = useToastStore()

const title = ref('')
const description = ref('')
const startAt = ref('')
const deadlineAt = ref('')
const error = ref('')
const submitting = ref(false)

const crumbs = [
  { label: '首页', to: { name: 'home' } },
  { label: '作业', to: { name: 'assignments' } },
  { label: '发布作业' },
]

async function submit(): Promise<void> {
  if (submitting.value) return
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
    await assignmentsApi.create({
      title: title.value.trim(),
      description: description.value,
      startAt: start.toISOString(),
      deadlineAt: deadline.toISOString(),
    })
    toast.show('作业已发布')
    await router.push({ name: 'assignments' })
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    error.value = describeError(err)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <EditorShell
    :crumbs="crumbs"
    title="发布作业"
    lead="填写任务说明与时间窗口。提交窗口由服务端按开始/截止时间判定。"
    :submit-text="submitting ? '发布中…' : '发布作业'"
    :submitting="submitting"
    @submit="submit"
    @cancel="router.back()"
  >
    <div v-if="error" class="form-error form-col">{{ error }}</div>

    <form class="form-grid" @submit.prevent="submit">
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
