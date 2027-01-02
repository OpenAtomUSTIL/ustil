<script setup lang="ts">
/* 管理后台行操作「更多」下拉菜单：Teleport 到 body 使用 fixed 定位，避免被 .table-wrap overflow-x 裁切 */

import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

export interface MoreAction {
  key: string
  label: string
  danger?: boolean
  disabled?: boolean
  title?: string
}

defineProps<{
  actions: MoreAction[]
}>()

const emit = defineEmits<{ select: [key: string] }>()

const open = ref(false)
const triggerRef = ref<HTMLButtonElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const menuPos = ref({ top: 0, right: 0 })

function updateMenuPosition(): void {
  const trigger = triggerRef.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const menuHeight = 120
  const openUpward = window.innerHeight - rect.bottom < menuHeight && rect.top > menuHeight
  menuPos.value = {
    top: openUpward ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4,
    right: Math.max(8, window.innerWidth - rect.right),
  }
}

async function toggle(): Promise<void> {
  open.value = !open.value
  if (open.value) {
    await nextTick()
    updateMenuPosition()
  }
}

function pick(key: string): void {
  open.value = false
  emit('select', key)
}

function onDocClick(e: MouseEvent): void {
  const target = e.target as Node | null
  if (
    (triggerRef.value && target && triggerRef.value.contains(target)) ||
    (menuRef.value && target && menuRef.value.contains(target))
  ) {
    return
  }
  open.value = false
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') open.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', () => { open.value = false }, true)
  window.addEventListener('resize', () => { open.value = false })
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <button
    ref="triggerRef"
    class="btn btn-ghost btn-sm more-trigger"
    type="button"
    :aria-expanded="open"
    aria-haspopup="menu"
    @click.stop="toggle"
  >
    更多 ▾
  </button>

  <Teleport to="body">
    <div
      v-if="open"
      ref="menuRef"
      class="more-pop"
      role="menu"
      :style="{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }"
    >
      <button
        v-for="action in actions"
        :key="action.key"
        class="more-item"
        :class="{ 'is-danger': action.danger }"
        type="button"
        role="menuitem"
        :disabled="action.disabled"
        :title="action.title"
        @click.stop="pick(action.key)"
      >
        {{ action.label }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.more-pop {
  position: fixed;
  z-index: 60;
  min-width: 8.5rem;
  padding: 0.3rem;
  background: var(--modal-bg);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-8);
  box-shadow: var(--shadow-lg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

:root[data-theme='dark'] .more-pop {
  border-color: var(--border-strong);
}

.more-item {
  width: 100%;
  text-align: left;
  padding: 0.45rem 0.65rem;
  border-radius: var(--br-6);
  font-size: var(--fs-small);
  color: var(--ink);
  white-space: nowrap;
}

.more-item:hover:not(:disabled) {
  background: var(--bg-sunken);
}

.more-item.is-danger {
  color: var(--error);
}

.more-item.is-danger:hover:not(:disabled) {
  background: var(--tint-error-bg);
}

.more-item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
