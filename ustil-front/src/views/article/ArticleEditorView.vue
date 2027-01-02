<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { articlesApi } from '@/api/request'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import EmptyState from '@/components/EmptyState.vue'
import EditorShell from '@/components/layout/EditorShell.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import TagInput from '@/components/TagInput.vue'
import { TITLE_MAX, checkTags, checkTitle } from '@/utils/limits'

const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const auth = useAuthStore()

const isEdit = computed(() => route.name === 'article-edit')
const articleId = computed(() => String(route.params.id ?? ''))

const recordId = ref('')
const title = ref('')
const content = ref('')
const tags = ref<string[]>([])
const error = ref('')
const loadError = ref('')
const loading = ref(false)
const submitting = ref(false)

const crumbs = computed(() => [
  { label: '首页', to: { name: 'home' } },
  { label: '文章', to: { name: 'articles' } },
  { label: isEdit.value ? '编辑文章' : '发布文章' },
])

const charCount = computed(() => content.value.trim().length)
const canSubmit = computed(() => auth.canPublishArticle && !loading.value && !submitting.value && !loadError.value)

async function load(): Promise<void> {
  if (!auth.canPublishArticle || !isEdit.value) return
  loading.value = true
  loadError.value = ''
  try {
    const article = await articlesApi.get(articleId.value)
    recordId.value = article.id
    if (route.params.id !== contentPathId(article)) {
      void router.replace({ name: 'article-edit', params: { id: contentPathId(article) } })
    }
    title.value = article.title
    content.value = article.content
    tags.value = [...(article.tags ?? [])]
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

async function submit(): Promise<void> {
  if (!auth.canPublishArticle || submitting.value) return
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
    const payload = {
      title: title.value.trim(),
      content: content.value,
      tags: [...tags.value],
    }
    if (isEdit.value) {
      await articlesApi.update(recordId.value, payload)
      toast.show('文章已更新')
      await router.push({ name: 'article-detail', params: { id: articleId.value } })
    } else {
      await articlesApi.create(payload)
      toast.show('文章已发布')
      await router.push({ name: 'articles' })
    }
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
    :title="isEdit ? '编辑文章' : '发布文章'"
    lead="文章以 Markdown 书写，发布后由前端渲染。"
    :status-hint="auth.role === 'MEMBER' ? '发布后需审核' : (isEdit ? '编辑中' : '')"
    status-tone="clay"
    :submit-text="submitting ? '提交中…' : isEdit ? '保存修改' : '发布文章'"
    :submitting="submitting"
    :can-submit="canSubmit"
    :show-actions="auth.canPublishArticle && !loading && !loadError"
    :meta-summary="`正文 ${charCount} 字 · 标题 ${title.length}/${TITLE_MAX}`"
    @submit="submit"
    @cancel="router.back()"
  >
    <EmptyState
      v-if="!auth.canPublishArticle"
      class="form-col"
      title="转为学习成员后可发布文章"
      hint="你目前是临时访客，暂不能发布或编辑文章。使用邀请码转正后即可发布，学习成员的文章需审核通过后公开。"
    >
      <div class="form-actions">
        <RouterLink class="btn btn-clay" :to="{ name: 'settings', query: { tab: 'account', section: 'invite' } }">使用邀请码转正</RouterLink>
        <RouterLink class="btn btn-secondary" :to="{ name: 'articles' }">返回文章列表</RouterLink>
      </div>
    </EmptyState>

    <div v-if="auth.canPublishArticle && error" class="form-error form-col">{{ error }}</div>
    <LoadingState v-if="auth.canPublishArticle && loading" class="form-col" />
    <EmptyState v-else-if="auth.canPublishArticle && loadError" class="form-col" title="加载失败" :hint="loadError">
      <p>
        <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
      </p>
    </EmptyState>

    <form v-else-if="auth.canPublishArticle" id="article-editor-form" class="form-grid" @submit.prevent="submit">
      <div class="field">
        <label for="article-title">标题</label>
        <input id="article-title" v-model="title" type="text" required :maxlength="TITLE_MAX" placeholder="一句话说清这篇文章讲什么">
      </div>
      <div class="field">
        <label>正文（Markdown）</label>
        <MarkdownEditor
          v-model="content"
          aria-label="正文（Markdown）"
          min-height="28rem"
          placeholder="支持 **粗体**、`代码`、> 引用、列表与链接。空行分段。"
        />
      </div>
      <div class="field">
        <span class="field-legend">标签</span>
        <TagInput v-model="tags" />
      </div>
    </form>
  </EditorShell>
</template>
