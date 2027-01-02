<script setup lang="ts">
/* 前台统一双栏版式容器：主内容 + 右侧上下文栏
   - 桌面端（> 1080px）：标准双栏（list 19rem / detail 18rem 粘性 / home 19rem）
   - 移动端（≤ 820px）：右侧栏转为可滑出的毛玻璃抽屉，浅色与深色双主题独立适配 */

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

withDefaults(
  defineProps<{
    /** 容器变体：list（19rem 上下文栏）/ detail（18rem 粘性阅读辅助栏）/ home（19rem 工作台侧栏）/ single（单列限宽） */
    variant?: 'list' | 'detail' | 'home' | 'single'
  }>(),
  { variant: 'list' },
)

const route = useRoute()
const mobileDrawerOpen = ref(false)

function closeDrawer(): void {
  mobileDrawerOpen.value = false
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && mobileDrawerOpen.value) {
    e.preventDefault()
    closeDrawer()
  }
}

watch(
  () => route?.fullPath,
  () => {
    mobileDrawerOpen.value = false
  },
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="container content-shell" :class="`content-shell--${variant}`">
    <div class="content-grid">
      <div class="content-primary">
        <!-- 窄屏右侧栏抽屉唤起按钮（仅 ≤820px 且存在 aside 插槽时展示） -->
        <div v-if="$slots.aside && !mobileDrawerOpen" class="mobile-aside-bar">
          <button
            class="btn btn-secondary btn-sm mobile-aside-trigger"
            type="button"
            :aria-expanded="mobileDrawerOpen"
            aria-haspopup="dialog"
            @click="mobileDrawerOpen = true"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4.5" width="18" height="15" rx="2" />
              <path d="M15 4.5v15" />
            </svg>
            <span>快捷面板 / 侧栏</span>
          </button>
        </div>

        <slot />
      </div>

      <!-- 桌面/平板右侧栏（> 820px 展示；≤ 820px 由下方抽屉承载） -->
      <aside v-if="$slots.aside" class="content-aside" aria-label="侧栏信息">
        <div class="content-aside-inner">
          <slot name="aside" />
        </div>
      </aside>
    </div>

    <!-- 移动端右侧栏滑出抽屉（≤ 820px，深浅双主题独立适配） -->
    <Teleport to="body">
      <Transition name="aside-drawer">
        <div
          v-if="$slots.aside && mobileDrawerOpen"
          class="aside-drawer-overlay"
          role="presentation"
          @click.self="closeDrawer"
        >
          <aside class="aside-drawer" role="dialog" aria-modal="true" aria-label="侧栏与快捷面板">
            <header class="aside-drawer-head">
              <h2>侧栏与快捷面板</h2>
              <button class="aside-drawer-close" type="button" aria-label="关闭侧栏" @click="closeDrawer">✕</button>
            </header>
            <div class="aside-drawer-body" @click="closeDrawer">
              <div class="content-aside-inner">
                <slot name="aside" />
              </div>
            </div>
          </aside>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.content-shell {
  padding-block: var(--pad-y-page) var(--pad-b-page);
}

.content-shell--single {
  max-width: var(--w-list-narrow);
}

.content-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--rail-w);
  gap: clamp(1.5rem, 3vw, 2.5rem);
  align-items: start;
}

.content-shell--detail .content-grid {
  grid-template-columns: minmax(0, 1fr) var(--rail-w-detail);
  gap: clamp(1.5rem, 2.8vw, 2.25rem);
}

.content-shell--detail .content-aside-inner {
  position: sticky;
  top: 1.75rem;
}

.content-primary {
  min-width: 0;
}

.content-aside {
  min-width: 0;
}

.content-aside-inner {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mobile-aside-bar {
  display: none;
}

/* 移动端右侧栏抽屉（深色模式加深 + backdrop-blur） */
.aside-drawer-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: var(--overlay-dim);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  justify-content: flex-end;
}

.aside-drawer {
  width: min(90vw, 22rem);
  height: 100dvh;
  background: var(--modal-bg);
  color: var(--text-primary);
  border-left: var(--bw-sm) solid var(--border);
  box-shadow: var(--shadow-modal);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  display: flex;
  flex-direction: column;
}

:root[data-theme='dark'] .aside-drawer {
  border-left-color: var(--border-strong);
}

.aside-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1rem 1.15rem;
  border-bottom: var(--bw-sm) solid var(--border);
  flex: none;
}

.aside-drawer-head h2 {
  font-family: var(--font-sans);
  font-size: 1.05rem;
  font-weight: var(--fw-semibold);
}

.aside-drawer-close {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: var(--br-8);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-size: 1rem;
}

.aside-drawer-close:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.aside-drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem 1.1rem 2rem;
}

.aside-drawer-enter-active,
.aside-drawer-leave-active {
  transition: opacity 180ms var(--ease);
}

.aside-drawer-enter-active .aside-drawer,
.aside-drawer-leave-active .aside-drawer {
  transition: transform 200ms var(--ease-spring);
}

.aside-drawer-enter-from,
.aside-drawer-leave-to {
  opacity: 0;
}

.aside-drawer-enter-from .aside-drawer,
.aside-drawer-leave-to .aside-drawer {
  transform: translateX(100%);
}

@media (max-width: 1080px) {
  .content-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .content-shell--detail .content-aside-inner {
    position: static;
  }
}

@media (max-width: 820px) {
  .content-aside {
    display: none;
  }

  .mobile-aside-bar {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 0.85rem;
  }

  .mobile-aside-trigger {
    gap: 0.4rem;
  }

  .mobile-aside-trigger svg {
    width: 0.95rem;
    height: 0.95rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .aside-drawer-enter-active,
  .aside-drawer-leave-active,
  .aside-drawer-enter-active .aside-drawer,
  .aside-drawer-leave-active .aside-drawer {
    transition: none;
  }
}
</style>
