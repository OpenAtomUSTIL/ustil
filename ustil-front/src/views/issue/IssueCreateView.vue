<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { issuesApi } from '@/api/request'
import { useToastStore } from '@/stores/toast'
import EditorShell from '@/components/layout/EditorShell.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import TagInput from '@/components/TagInput.vue'
import { TITLE_MAX, checkTags, checkTitle } from '@/utils/limits'

const router = useRouter()
const toast = useToastStore()

const title = ref('')
const content = ref('')
const tags = ref<string[]>([])
const error = ref('')
const submitting = ref(false)

const crumbs = [
  { label: '首页', to: { name: 'home' } },
  { label: '讨论', to: { name: 'issues' } },
  { label: '发起讨论' },
]

const charCount = computed(() => content.value.trim().length)

async function submit(): Promise<void> {
  if (submitting.value) return
  error.value = ''
  const titleProblem = checkTitle(title.value)
  if (titleProblem) {
    error.value = titleProblem
    return
  }
  const tagsProblem = checkTags(tags.value)
  if (tagsProblem) {
    error.value = tagsProblem
    return
  }
  if (!content.value.trim()) {
    error.value = '正文不能为空'
    return
  }
  submitting.value = true
  try {
    await issuesApi.create({
      title: title.value.trim(),
      content: content.value,
      tags: tags.value.length > 0 ? tags.value : undefined,
    })
    toast.show('讨论已发布')
    await router.push({ name: 'issues' })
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
    title="发起讨论"
    lead="把问题描述清楚，把上下文补齐 —— 好的问题本身就是一半的答案。"
    status-hint="默认状态：未解决"
    :submit-text="submitting ? '发布中…' : '发布讨论'"
    :submitting="submitting"
    :meta-summary="`正文 ${charCount} 字 · 标签 ${tags.length} 个`"
    @submit="submit"
    @cancel="router.back()"
  >
    <div v-if="error" class="form-error form-col">{{ error }}</div>

    <form class="form-grid" @submit.prevent="submit">
      <div class="field">
        <label for="issue-title">标题</label>
        <input id="issue-title" v-model="title" type="text" required :maxlength="TITLE_MAX" placeholder="一句话说清你要讨论什么">
        <div class="hint">好的标题包含「对象 + 场景 + 问题」，例如：M1 上交叉编译 RISC-V 内核时链接报错</div>
      </div>
      <div class="field">
        <label>正文（Markdown）</label>
        <MarkdownEditor
          v-model="content"
          aria-label="正文（Markdown）"
          min-height="22rem"
          placeholder="支持 **粗体**、`代码`、> 引用。求助请附环境与复现步骤。"
        />
      </div>
      <div class="field">
        <span class="field-legend">标签</span>
        <TagInput v-model="tags" />
      </div>
    </form>
  </EditorShell>
</template>
