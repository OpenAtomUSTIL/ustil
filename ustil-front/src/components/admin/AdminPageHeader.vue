<script setup lang="ts">
/* 管理后台统一页头：标题 + 计数/状态摘要 + 主次操作按钮 */

defineProps<{
  title: string
  countLabel?: string
  subtitle?: string
}>()
</script>

<template>
  <header class="admin-page-head">
    <div class="aph-main">
      <div class="aph-title-row">
        <h1 class="aph-title">{{ title }}</h1>
        <span v-if="countLabel" class="aph-count">{{ countLabel }}</span>
        <slot name="badge" />
      </div>
      <p v-if="subtitle" class="aph-sub">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="aph-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.admin-page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  margin-bottom: 1.25rem;
  padding-bottom: 0.85rem;
  border-bottom: var(--bw-sm) solid var(--border);
}

.aph-main {
  min-width: 0;
}

.aph-title-row {
  display: flex;
  align-items: baseline;
  gap: 0.7rem;
  flex-wrap: wrap;
}

.aph-title {
  font-size: var(--fs-h3);
  letter-spacing: -0.01em;
}

.aph-count {
  font-size: var(--fs-small);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}

.aph-sub {
  margin-top: 0.25rem;
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.aph-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
</style>
