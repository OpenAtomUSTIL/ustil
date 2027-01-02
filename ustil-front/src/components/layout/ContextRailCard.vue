<script setup lang="ts">
/* 右侧上下文栏标准卡片 */

import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  title: string
  actionLabel?: string
  actionTo?: RouteLocationRaw
}>()
</script>

<template>
  <section class="rail-card">
    <header class="rail-card-head">
      <h2 class="rail-card-title">{{ title }}</h2>
      <RouterLink v-if="actionLabel && actionTo" class="rail-card-action" :to="actionTo">
        {{ actionLabel }}
      </RouterLink>
      <slot v-else name="action" />
    </header>
    <div class="rail-card-body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.rail-card {
  background: var(--surface);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: 1.1rem 1.15rem;
  box-shadow: var(--shadow-sm);
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease);
}

.rail-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  margin-bottom: 0.85rem;
}

.rail-card-title {
  font-family: var(--font-sans);
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.01em;
  color: var(--text-primary);
}

.rail-card-action {
  font-size: var(--fs-small);
  color: var(--accent-strong);
  font-weight: var(--fw-semibold);
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  transition: color var(--t-fast) var(--ease);
}

.rail-card-action:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.rail-card-body {
  font-size: var(--fs-meta);
  color: var(--text-muted);
}
</style>
