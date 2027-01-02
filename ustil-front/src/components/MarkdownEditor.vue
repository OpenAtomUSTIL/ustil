<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Compartment, EditorSelection, EditorState, type Extension } from '@codemirror/state'
import { EditorView, drawSelection, keymap, placeholder as cmPlaceholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import MarkdownBody from '@/components/MarkdownBody.vue'
import { resolvedTheme } from '@/utils/theme'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    minHeight?: string
    ariaLabel?: string
  }>(),
  { placeholder: '', minHeight: '240px', ariaLabel: '' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

type Mode = 'edit' | 'preview' | 'split'
const mode = ref<Mode>('split')
const syncScroll = ref(true)
const previewEl = ref<HTMLElement | null>(null)

function syncFrom(src: HTMLElement, dest: HTMLElement): void {
  if (syncing || !syncScroll.value || mode.value !== 'split') return
  syncing = true
  const max = src.scrollHeight - src.clientHeight
  const ratio = max > 0 ? src.scrollTop / max : 0
  dest.scrollTop = ratio * (dest.scrollHeight - dest.clientHeight)
  requestAnimationFrame(() => {
    syncing = false
  })
}

function onEditorScroll(): void {
  if (view && previewEl.value) syncFrom(view.scrollDOM, previewEl.value)
}

function onPreviewScroll(): void {
  if (view && previewEl.value) syncFrom(previewEl.value, view.scrollDOM)
}

const host = ref<HTMLElement | null>(null)
let view: EditorView | null = null
let syncing = false

function onRootClick(event: MouseEvent): void {
  const target = event.target
  if (target instanceof Element && target.closest('button, a, input, select, textarea, label, summary')) return
  event.preventDefault()
}

const theme = EditorView.theme({
  '&': {
    fontSize: 'var(--fs-body)',
    color: 'var(--text-primary)',
    backgroundColor: 'var(--input-bg)',
    lineHeight: '1.8',
  },
  '&.cm-focused': {
    outline: 'none',
    boxShadow: 'inset 0 0 0 2px var(--accent)',
  },
  '.cm-content': {
    fontFamily: 'var(--font-mono)',
    padding: '0.75rem 1rem',
    caretColor: 'var(--text-primary)',
  },
  '.cm-scroller': { maxHeight: '65vh' },
  '.cm-cursor': { borderLeftColor: 'var(--text-primary)' },
  '.cm-selectionBackground': { backgroundColor: 'var(--selection-bg)' },
  // 覆盖 base 主题的聚焦态选中色（&.cm-focused … 选择器特异性更高，须精确匹配）
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
    backgroundColor: 'var(--selection-bg)',
  },
  // base 主题占位符固定 #888，改用令牌适配深浅色
  '.cm-placeholder': { color: 'var(--text-faint)' },
})

/* base 主题的 &dark/&light 规则跟随 darkTheme facet，
   用 Compartment 随 resolvedTheme 重配，避免系统/手动主题不一致 */
const darkThemeComp = new Compartment()

function wrapSelection(before: string, after: string): void {
  if (!view) return
  const { state } = view
  const changes = state.changeByRange((range) => ({
    changes: [
      {
        from: range.from,
        to: range.to,
        insert: before + state.sliceDoc(range.from, range.to) + after,
      },
    ],
    range: EditorSelection.range(range.from + before.length, range.to + before.length),
  }))
  view.dispatch(changes, { scrollIntoView: true })
  view.focus()
}

function prefixLines(prefix: string): void {
  if (!view) return
  const { state } = view
  const changes = state.changeByRange((range) => {
    const first = state.doc.lineAt(range.from).number
    const last = state.doc.lineAt(range.to).number
    const lineChanges = []
    for (let n = first; n <= last; n += 1) {
      lineChanges.push({ from: state.doc.line(n).from, insert: prefix })
    }
    const mapped = state.changes(lineChanges)
    return {
      changes: lineChanges,
      range: EditorSelection.range(
        mapped.mapPos(range.from, 1),
        mapped.mapPos(range.to, -1),
      ),
    }
  })
  view.dispatch(changes, { scrollIntoView: true })
  view.focus()
}

function insertBlock(text: string, caretOffset = text.length): void {
  if (!view) return
  const range = view.state.selection.main
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: text },
    selection: EditorSelection.cursor(range.from + caretOffset),
    scrollIntoView: true,
  })
  view.focus()
}

function insertLink(): void {
  if (!view) return
  const { state } = view
  const changes = state.changeByRange((range) => {
    const selected = state.sliceDoc(range.from, range.to)
    const urlStart = range.from + 1 + selected.length + 2
    return {
      changes: [
        {
          from: range.from,
          to: range.to,
          insert: `[${selected}](https://)`,
        },
      ],
      range: EditorSelection.range(urlStart, urlStart + 'https://'.length),
    }
  })
  view.dispatch(changes, { scrollIntoView: true })
  view.focus()
}

const toolGroups = [
  {
    key: 'basic',
    items: [
      { label: 'B', title: '粗体 Ctrl/⌘+B', run: () => wrapSelection('**', '**') },
      { label: 'I', title: '斜体 Ctrl/⌘+I', run: () => wrapSelection('*', '*') },
      { label: 'S', title: '删除线', run: () => wrapSelection('~~', '~~') },
      { label: '<>', title: '行内代码', run: () => wrapSelection('`', '`') },
      { label: '链', title: '链接 Ctrl/⌘+K', run: () => insertLink() },
    ],
  },
  {
    key: 'structure',
    items: [
      { label: 'H2', title: '二级标题', run: () => prefixLines('## ') },
      { label: 'H3', title: '三级标题', run: () => prefixLines('### ') },
      { label: '•', title: '无序列表', run: () => prefixLines('- ') },
      { label: '1.', title: '有序列表', run: () => prefixLines('1. ') },
      { label: '❝', title: '引用', run: () => prefixLines('> ') },
      {
        label: '表',
        title: '插入表格',
        run: () => insertBlock('\n| 列1 | 列2 |\n| --- | --- |\n|     |     |\n'),
      },
      { label: '线', title: '分割线', run: () => insertBlock('\n---\n') },
      { label: '块', title: '代码块', run: () => insertBlock('```\n\n```\n', 4) },
    ],
  },
  {
    key: 'math',
    items: [
      { label: '∑', title: '行内公式', run: () => wrapSelection('$', '$') },
      { label: '∑∑', title: '块级公式', run: () => insertBlock('$$\n\n$$\n', 3) },
    ],
  },
]

onMounted(() => {
  if (!host.value) return
  const extensions: Extension[] = [
    markdown(),
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ 'aria-label': props.ariaLabel }),
    theme,
    darkThemeComp.of(EditorView.darkTheme.of(resolvedTheme.value === 'dark')),
    cmPlaceholder(props.placeholder),
    keymap.of([
      { key: 'Mod-b', run: () => (wrapSelection('**', '**'), true) },
      { key: 'Mod-i', run: () => (wrapSelection('*', '*'), true) },
      { key: 'Mod-k', run: () => (insertLink(), true) },
      indentWithTab,
      ...defaultKeymap,
      ...historyKeymap,
    ]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        emit('update:modelValue', update.state.doc.toString())
      }
    }),
  ]
  view = new EditorView({
    state: EditorState.create({ doc: props.modelValue, extensions }),
    parent: host.value,
  })
  view.scrollDOM.addEventListener('scroll', onEditorScroll)
})

watch(
  () => props.modelValue,
  (value) => {
    if (view && value !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
    }
  },
)

watch(resolvedTheme, (value) => {
  if (!view) return
  view.dispatch({ effects: darkThemeComp.reconfigure(EditorView.darkTheme.of(value === 'dark')) })
})

onBeforeUnmount(() => {
  view?.scrollDOM.removeEventListener('scroll', onEditorScroll)
  view?.destroy()
  view = null
})
</script>

<template>
  <div class="md-editor" @click="onRootClick">
    <div class="md-toolbar">
      <div v-for="group in toolGroups" :key="group.key" class="md-tools">
        <button
          v-for="tool in group.items"
          :key="tool.title"
          type="button"
          class="md-tool"
          :title="tool.title"
          :disabled="mode === 'preview'"
          @click="tool.run"
        >
          {{ tool.label }}
        </button>
      </div>
      <div class="md-modes">
        <button
          type="button"
          class="md-mode"
          :class="{ active: mode === 'edit' }"
          @click="mode = 'edit'"
        >
          仅编辑
        </button>
        <button
          type="button"
          class="md-mode"
          :class="{ active: mode === 'preview' }"
          @click="mode = 'preview'"
        >
          仅预览
        </button>
        <button
          type="button"
          class="md-mode"
          :class="{ active: mode === 'split' }"
          @click="mode = 'split'"
        >
          分栏
        </button>
      </div>
      <label v-if="mode === 'split'" class="md-sync">
        <input v-model="syncScroll" type="checkbox">
        同步滚动
      </label>
    </div>
    <div class="md-panes" :class="`mode-${mode}`">
      <div v-show="mode !== 'preview'" ref="host" class="md-pane md-edit" />
      <div
        v-show="mode !== 'edit'"
        ref="previewEl"
        class="md-pane md-preview"
        @scroll="onPreviewScroll"
      >
        <MarkdownBody :content="props.modelValue" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.md-editor {
  --md-min-height: v-bind(minHeight);
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}

.md-pane {
  min-height: var(--md-min-height);
}

.md-edit :deep(.cm-editor) {
  min-height: var(--md-min-height);
}

.md-toolbar {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: nowrap;
  overflow-x: auto;
  background: var(--surface-subtle);
  padding: 0.45rem 0.65rem;
  border-bottom: var(--bw-hair) solid var(--border);
  margin-bottom: 0;
}

.md-tools {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
  background: var(--surface-hover);
  padding: 3px;
  border-radius: var(--br-8);
}

.md-tool {
  padding: 0.2rem 0.45rem;
  font-size: 0.75rem;
  line-height: 1.4;
  white-space: nowrap;
  color: var(--ink);
  background: transparent;
  border: none;
  border-radius: 6px;
  cursor: pointer;
}

.md-tool:hover:not(:disabled) {
  background: var(--bg-raised);
  box-shadow: var(--shadow-md);
}

.md-tool:disabled {
  opacity: 0.4;
  cursor: default;
}

.md-modes {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  flex-shrink: 0;
  background: var(--surface-hover);
  padding: 3px;
  border-radius: var(--br-8);
}

.md-mode {
  padding: 0.2rem 0.55rem;
  font-size: 0.75rem;
  white-space: nowrap;
  color: var(--ink-muted);
  background: transparent;
  border: none;
  border-radius: 6px;
  cursor: pointer;
}

.md-mode.active {
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 0 1px 2px var(--ring-focus);
}

.md-sync {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: 0.35rem;
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 0.75rem;
  color: var(--ink-muted);
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-8);
  padding: 0.2rem 0.55rem;
}

.md-panes {
  display: flex;
}

.md-panes.mode-split .md-edit {
  border-right: var(--bw-hair) solid var(--border);
}

.md-pane {
  flex: 1;
  min-width: 0;
}

.md-preview {
  max-height: 65vh;
  overflow: auto;
  padding: 0.75rem 1rem;
}

/* 预览行宽对齐详情页最终渲染（随容器满宽），所见即所得 */
.md-preview :deep(.md-body) {
  max-width: none;
}

@media (max-width: 820px) {
  .md-panes {
    flex-direction: column;
  }

  .md-panes.mode-split .md-edit {
    border-right: none;
    border-bottom: var(--bw-hair) solid var(--gray-150);
  }

  /* 工具栏换行铺开（按钮组不拆散），避免窄屏横向滚动藏起按钮；
     保留 overflow-x: auto 兜底超窄视口（320px）下单组过宽的情况 */
  .md-toolbar {
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .md-modes {
    margin-left: 0;
  }

  /* 触控目标 ≥40px */
  .md-tool,
  .md-mode {
    min-height: 2.5rem;
    padding: 0.25rem 0.7rem;
  }

  .md-sync {
    min-height: 2.5rem;
  }
}
</style>
