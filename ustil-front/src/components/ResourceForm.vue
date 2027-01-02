<script setup lang="ts">
/* 资源表单：管理页抽屉与 /resources/new|:id/edit 共用
   - 9 大分类体系 + 分类引导说明
   - 外链与资料附件（pdf/doc/ppt/xls/md/epub/zip 等 ≤ 10MB）至少提供其一
   - WHEEL / ADMIN 可勾选置顶；支持编辑时移除已有附件与展示上传进度 */
import { computed, ref, watch } from 'vue'
import type { AttachmentView, ResourceCategory } from '@/api/types'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import TagInput from '@/components/TagInput.vue'
import {
  RESOURCE_ALLOWED_EXTENSIONS,
  RESOURCE_CATEGORY_MAP,
  RESOURCE_CATEGORY_META,
  RESOURCE_DESCRIPTION_MAX,
  RESOURCE_URL_MAX,
  formatFileSize,
  validateResourceForm,
} from '@/utils/resources'
import { RESOURCE_EXTENSIONS, validateUploadFile } from '@/utils/upload'

export interface ResourceFormPayload {
  title: string
  description?: string
  url?: string
  category: ResourceCategory
  tags: string[]
  pinned?: boolean
  removeAttachment?: boolean
  file?: File | null
}

export interface ResourceFormInitial {
  title: string
  description: string
  url: string
  category: ResourceCategory
  tags: string[]
  pinned?: boolean
  attachment?: AttachmentView | null
}

const props = withDefaults(
  defineProps<{
    initial?: ResourceFormInitial
    canPin?: boolean
    submitLabel?: string
    busy?: boolean
    uploadProgress?: number | null
    error?: string
    hideActions?: boolean
  }>(),
  {
    initial: undefined,
    canPin: false,
    submitLabel: '保存',
    busy: false,
    uploadProgress: null,
    error: '',
    hideActions: false,
  },
)

const emit = defineEmits<{
  submit: [payload: ResourceFormPayload]
  cancel: []
}>()

const title = ref('')
const description = ref('')
const url = ref('')
const category = ref<ResourceCategory>('ROADMAP')
const tags = ref<string[]>([])
const pinned = ref(false)
const existingAttachment = ref<AttachmentView | null>(null)
const removeExistingAttachment = ref(false)
const selectedFile = ref<File | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const problem = ref('')

const currentCategoryMeta = computed(() => RESOURCE_CATEGORY_MAP[category.value])
const keptExistingAttachment = computed(() => Boolean(existingAttachment.value && !removeExistingAttachment.value))
const hasAttachmentNow = computed(() => Boolean(selectedFile.value || keptExistingAttachment.value))

watch(
  () => props.initial,
  (value) => {
    title.value = value?.title ?? ''
    description.value = value?.description ?? ''
    url.value = value?.url ?? ''
    category.value = value?.category ?? 'ROADMAP'
    tags.value = value ? [...value.tags] : []
    pinned.value = Boolean(value?.pinned)
    existingAttachment.value = value?.attachment ?? null
    removeExistingAttachment.value = false
    selectedFile.value = null
    problem.value = ''
  },
  { immediate: true, deep: true },
)

function onFileChange(event: Event): void {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0] ?? null
  if (!file) {
    selectedFile.value = null
    return
  }
  const uploadErr = validateUploadFile(file, RESOURCE_EXTENSIONS)
  if (uploadErr) {
    problem.value = uploadErr
    target.value = ''
    selectedFile.value = null
    return
  }
  problem.value = ''
  selectedFile.value = file
  removeExistingAttachment.value = false
}

function clearSelectedFile(): void {
  selectedFile.value = null
  if (fileInputRef.value) fileInputRef.value.value = ''
}

function toggleRemoveExisting(): void {
  removeExistingAttachment.value = !removeExistingAttachment.value
}

function submit(): void {
  problem.value = ''
  const validationErr = validateResourceForm({
    title: title.value,
    description: description.value,
    url: url.value,
    hasAttachment: hasAttachmentNow.value,
    tags: tags.value,
  })
  if (validationErr) {
    problem.value = validationErr
    return
  }
  emit('submit', {
    title: title.value.trim(),
    description: description.value.trim() || undefined,
    url: url.value.trim(),
    category: category.value,
    tags: [...tags.value],
    ...(props.canPin ? { pinned: pinned.value } : {}),
    ...(props.initial ? { removeAttachment: removeExistingAttachment.value } : {}),
    file: selectedFile.value,
  })
}

defineExpose({ submit })
</script>

<template>
  <form class="form-grid resource-form" @submit.prevent="submit">
    <div v-if="problem || error" class="form-error">{{ problem || error }}</div>

    <div class="field">
      <label for="resource-title">资料标题 <span class="req">*</span></label>
      <input
        id="resource-title"
        v-model="title"
        type="text"
        required
        :maxlength="200"
        placeholder="例如：CSDIY 自学计算机指南 / 社区 Vue 3 入门手册"
      >
    </div>

    <div class="field-row">
      <div class="field">
        <label for="resource-category">分类 <span class="req">*</span></label>
        <select id="resource-category" v-model="category" required>
          <option v-for="opt in RESOURCE_CATEGORY_META" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
        <small class="field-hint">{{ currentCategoryMeta.hint }}</small>
      </div>

      <div v-if="canPin" class="field pin-field">
        <span class="field-legend">展示控制</span>
        <label class="checkbox-row">
          <input v-model="pinned" type="checkbox">
          <span>置顶推荐（显示在资料库顶部）</span>
        </label>
      </div>
    </div>

    <div class="field">
      <label for="resource-url">外部链接 <span class="opt">（与上传文件至少提供一项）</span></label>
      <input
        id="resource-url"
        v-model="url"
        type="url"
        :maxlength="RESOURCE_URL_MAX"
        placeholder="https://..."
      >
      <small class="field-hint">须以 http:// 或 https:// 开头；如为纯离线电子书/文档附件可留空。</small>
    </div>

    <div class="field">
      <label for="resource-file">资料附件 <span class="opt">（选填，单文件 ≤ 10MB）</span></label>

      <div v-if="existingAttachment" class="existing-file" :class="{ removed: removeExistingAttachment }">
        <div class="ef-info">
          <strong>{{ existingAttachment.originalName }}</strong>
          <span>{{ formatFileSize(existingAttachment.size) }} · {{ removeExistingAttachment ? '保存后将移除' : '当前已上传' }}</span>
        </div>
        <button class="btn btn-ghost btn-sm" type="button" :disabled="busy" @click="toggleRemoveExisting">
          {{ removeExistingAttachment ? '保留此附件' : '移除附件' }}
        </button>
      </div>

      <div class="upload-row">
        <input
          id="resource-file"
          ref="fileInputRef"
          type="file"
          :accept="RESOURCE_ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(',')"
          :disabled="busy"
          @change="onFileChange"
        >
        <button
          v-if="selectedFile"
          class="btn btn-ghost btn-sm"
          type="button"
          :disabled="busy"
          @click="clearSelectedFile"
        >
          取消选择
        </button>
      </div>

      <p v-if="selectedFile" class="selected-file-info">
        已选择：<strong>{{ selectedFile.name }}</strong>（{{ formatFileSize(selectedFile.size) }}）
      </p>

      <div v-if="busy && uploadProgress !== null" class="upload-progress" role="progressbar" :aria-valuenow="uploadProgress" aria-valuemin="0" aria-valuemax="100">
        <div class="up-bar" :style="{ width: `${uploadProgress}%` }" />
        <span class="up-text">上传中 {{ uploadProgress }}%</span>
      </div>

      <small class="field-hint">
        支持格式：{{ RESOURCE_ALLOWED_EXTENSIONS.join(' / ') }}（上传文件与外部链接可同时保留）。
      </small>
    </div>

    <div class="field">
      <label>详细介绍 / 推荐理由 <span class="opt">（选填，支持 Markdown）</span></label>
      <MarkdownEditor
        v-model="description"
        aria-label="资料介绍"
        min-height="11rem"
        placeholder="介绍这份资料的核心内容、适合人群与使用建议…"
      />
      <small class="field-hint char-count">{{ description.trim().length }} / {{ RESOURCE_DESCRIPTION_MAX }}</small>
    </div>

    <div class="field">
      <span class="field-legend">标签（选填，最多 10 个）</span>
      <TagInput v-model="tags" />
    </div>

    <div v-if="!hideActions" class="form-actions">
      <button class="btn btn-primary" type="submit" :disabled="busy">
        {{ busy ? '保存中…' : submitLabel }}
      </button>
      <button class="btn btn-secondary" type="button" :disabled="busy" @click="emit('cancel')">
        取消
      </button>
    </div>
  </form>
</template>

<style scoped>
.resource-form {
  max-width: var(--prose-max);
}

.field-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 1rem;
}

.req {
  color: var(--clay-dark);
}

.opt {
  color: var(--ink-faint);
  font-weight: normal;
  font-size: var(--fs-small);
}

.field-hint {
  display: block;
  margin-top: 0.3rem;
  font-size: 0.8rem;
  color: var(--ink-faint);
}

.char-count {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.pin-field {
  justify-content: flex-end;
}

.checkbox-row {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.65rem;
  padding: 0.5rem 0.75rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  font-size: var(--fs-small);
  color: var(--ink);
  cursor: pointer;
}

.existing-file {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  margin-bottom: 0.6rem;
}

.existing-file.removed {
  opacity: 0.65;
  text-decoration: line-through;
}

.ef-info {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.ef-info strong {
  font-size: var(--fs-small);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ef-info span {
  font-size: 0.78rem;
  color: var(--ink-faint);
}

.upload-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.selected-file-info {
  margin-top: 0.45rem;
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.upload-progress {
  position: relative;
  margin-top: 0.5rem;
  height: 1.5rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  border: var(--bw-sm) solid var(--border);
  overflow: hidden;
}

.up-bar {
  height: 100%;
  background: var(--clay);
  transition: width 150ms ease;
}

.up-text {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.78rem;
  font-weight: var(--fw-semibold);
  color: var(--ink);
}
</style>
