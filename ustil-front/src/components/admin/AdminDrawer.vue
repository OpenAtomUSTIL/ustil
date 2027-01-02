<script setup lang="ts">
/* 管理后台统一右侧滑出抽屉：用于详情查看、日志详情、新建/编辑表单，替代零碎弹窗与行内展开 */

import { onMounted, onUnmounted } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    wide?: boolean
  }>(),
  { wide: false },
)

const emit = defineEmits<{ close: [] }>()

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div class="admin-drawer-overlay" role="presentation" @click.self="emit('close')">
      <aside
        class="admin-drawer"
        :class="{ 'is-wide': props.wide }"
        role="dialog"
        aria-modal="true"
        :aria-label="props.title"
      >
        <header class="ad-head">
          <h2 class="ad-title">{{ props.title }}</h2>
          <button class="ad-close" type="button" aria-label="关闭抽屉" @click="emit('close')">✕</button>
        </header>
        <div class="ad-body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="ad-footer">
          <slot name="footer" />
        </footer>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
.admin-drawer-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: var(--overlay-dim);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  justify-content: flex-end;
}

.admin-drawer {
  width: min(100%, 32rem);
  height: 100dvh;
  background: var(--modal-bg);
  color: var(--text-primary);
  border-left: var(--bw-sm) solid var(--border);
  box-shadow: var(--shadow-modal);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  display: flex;
  flex-direction: column;
  animation: ad-slide-in 200ms var(--ease-spring);
}

:root[data-theme='dark'] .admin-drawer {
  border-left-color: var(--border-strong);
}

.admin-drawer.is-wide {
  width: min(100%, 44rem);
}

@keyframes ad-slide-in {
  from {
    transform: translateX(24px);
    opacity: 0.6;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
}

.ad-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.1rem 1.35rem;
  border-bottom: var(--bw-sm) solid var(--border);
  flex: none;
}

.ad-title {
  font-size: 1.15rem;
  color: var(--ink);
}

.ad-close {
  width: 2rem;
  height: 2rem;
  border-radius: var(--br-8);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-muted);
  font-size: 1rem;
}

.ad-close:hover {
  background: var(--bg-sunken);
  color: var(--ink);
}

.ad-body {
  flex: 1;
  overflow-y: auto;
  padding: 1.25rem 1.35rem;
}

.ad-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.6rem;
  padding: 0.9rem 1.35rem;
  border-top: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
}

@media (prefers-reduced-motion: reduce) {
  .admin-drawer {
    animation: none;
  }
}
</style>
