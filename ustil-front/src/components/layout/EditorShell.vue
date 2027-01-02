<script setup lang="ts">
/* 创作与编辑页统一壳层：72rem 宽裕编辑区 + 顶部面包屑与状态提示 + 底部粘性保存操作条（避让左右悬浮球） */

import type { RouteLocationRaw } from 'vue-router'

export interface CrumbItem {
  label: string
  to?: RouteLocationRaw
}

withDefaults(
  defineProps<{
    crumbs: CrumbItem[]
    title: string
    lead?: string
    statusHint?: string
    statusTone?: 'neutral' | 'clay' | 'mineral'
    submitText?: string
    cancelText?: string
    submitting?: boolean
    canSubmit?: boolean
    showActions?: boolean
    metaSummary?: string
  }>(),
  {
    lead: '',
    statusHint: '',
    statusTone: 'neutral',
    submitText: '保存',
    cancelText: '取消',
    submitting: false,
    canSubmit: true,
    showActions: true,
    metaSummary: '',
  },
)

const emit = defineEmits<{
  submit: []
  cancel: []
}>()
</script>

<template>
  <div class="container editor-page">
    <div class="editor-wrap">
      <nav class="crumbs" aria-label="面包屑">
        <template v-for="(crumb, idx) in crumbs" :key="idx">
          <RouterLink v-if="crumb.to" :to="crumb.to">{{ crumb.label }}</RouterLink>
          <span v-else>{{ crumb.label }}</span>
          <span v-if="idx < crumbs.length - 1">/</span>
        </template>
      </nav>

      <header class="editor-head">
        <div class="editor-title-row">
          <h1>{{ title }}</h1>
          <span
            v-if="statusHint"
            class="badge"
            :class="statusTone === 'clay' ? 'badge-clay' : statusTone === 'mineral' ? 'badge-mineral' : 'badge-gray'"
          >
            {{ statusHint }}
          </span>
        </div>
        <p v-if="lead" class="lead">{{ lead }}</p>
      </header>

      <div class="editor-body">
        <slot />
      </div>

      <!-- 底部粘性保存操作条：在左右两侧预留安全间距，避免与左/右停靠的悬浮球互相遮挡 -->
      <div v-if="showActions && $slots['extra-actions'] !== undefined || showActions" class="editor-bar-outer">
        <div class="editor-action-bar">
          <div class="editor-bar-meta">
            <slot name="bar-meta">
              <span v-if="metaSummary">{{ metaSummary }}</span>
            </slot>
          </div>
          <div class="editor-bar-btns">
            <slot name="extra-actions" />
            <button
              class="btn btn-secondary"
              type="button"
              :disabled="submitting"
              @click="emit('cancel')"
            >
              {{ cancelText }}
            </button>
            <button
              class="btn btn-primary"
              type="button"
              :disabled="submitting || !canSubmit"
              @click="emit('submit')"
            >
              {{ submitText }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-page {
  padding-block: var(--pad-y-page) 3.5rem;
}

.editor-wrap {
  max-width: var(--prose-max);
  margin-inline: auto;
  min-width: 0;
}

.editor-head {
  margin-bottom: 1.75rem;
}

.editor-title-row {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.editor-title-row h1 {
  font-size: var(--fs-h2);
}

.editor-head .lead {
  margin-top: 0.45rem;
  color: var(--ink-muted);
  max-width: var(--text-w-title);
}

.editor-body {
  min-width: 0;
}

.editor-bar-outer {
  position: sticky;
  bottom: 1rem;
  z-index: 20;
  margin-top: 1.75rem;
  /* 桌面与窄屏均给左右悬浮球预留安全通道，防止左停或右停悬浮球压住提交/取消按钮 */
  padding-inline: 0.25rem;
}

@media (max-width: 1240px) {
  .editor-bar-outer {
    bottom: 4.75rem;
    padding-inline: 3.25rem;
  }
}

@media (max-width: 820px) {
  .editor-bar-outer {
    bottom: calc(4.75rem + env(safe-area-inset-bottom, 0px));
    padding-inline: 0.25rem;
  }

  .editor-action-bar {
    padding: 0.75rem 0.95rem;
  }
}

.editor-action-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
  padding: 0.85rem 1.25rem;
  background: color-mix(in srgb, var(--bg-raised) 92%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  box-shadow: var(--shadow-md);
}

.editor-bar-meta {
  font-size: var(--fs-small);
  color: var(--ink-faint);
  min-width: 0;
}

.editor-bar-btns {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-left: auto;
  flex-wrap: wrap;
}

@media (max-width: 480px) {
  .editor-bar-btns {
    width: 100%;
  }

  .editor-bar-btns .btn {
    flex: 1;
  }
}
</style>
