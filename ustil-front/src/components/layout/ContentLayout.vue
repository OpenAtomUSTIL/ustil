<script setup lang="ts">
/* 前台统一双栏版式容器：主内容 minmax(0,1fr) + 右侧上下文栏（≤1080px 折叠单列） */

withDefaults(
  defineProps<{
    /** 容器变体：list（19rem 上下文栏）/ detail（18rem 粘性阅读辅助栏）/ home（19rem 工作台侧栏）/ single（单列限宽） */
    variant?: 'list' | 'detail' | 'home' | 'single'
  }>(),
  { variant: 'list' },
)
</script>

<template>
  <div class="container content-shell" :class="`content-shell--${variant}`">
    <div class="content-grid">
      <div class="content-primary">
        <slot />
      </div>
      <aside v-if="$slots.aside" class="content-aside">
        <div class="content-aside-inner">
          <slot name="aside" />
        </div>
      </aside>
    </div>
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
  gap: 1.1rem;
}

@media (max-width: 1080px) {
  .content-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .content-shell--detail .content-aside-inner {
    position: static;
  }
}
</style>
