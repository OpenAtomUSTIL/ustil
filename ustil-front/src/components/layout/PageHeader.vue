<script setup lang="ts">
/* 统一页头组件：标题 + 计数/副标题 + 主次操作按钮 */

defineProps<{
  title: string
  countLabel?: string
  subtitle?: string
}>()
</script>

<template>
  <header class="page-head">
    <div class="page-head-main">
      <div class="page-title-row">
        <h1 class="page-title">{{ title }}</h1>
        <span v-if="countLabel" class="page-count">{{ countLabel }}</span>
      </div>
      <p v-if="subtitle" class="page-subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="page-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.85rem 1.25rem;
  margin-bottom: 1.35rem;
  padding-bottom: 1rem;
  border-bottom: var(--bw-sm) solid var(--border);
}

.page-head-main {
  min-width: 0;
}

.page-title-row {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.page-title {
  font-size: var(--fs-h2);
  letter-spacing: -0.015em;
  color: var(--ink);
}

.page-count {
  font-size: var(--fs-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}

.page-subtitle {
  margin-top: 0.35rem;
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}

.page-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

@media (max-width: 480px) {
  .page-head {
    margin-bottom: 1rem;
  }

  .page-actions {
    width: 100%;
  }
}
</style>
