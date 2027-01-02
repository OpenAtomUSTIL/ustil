<script setup lang="ts">
/* 管理后台统一紧凑筛选条 */

const emit = defineEmits<{ submit: [] }>()
</script>

<template>
  <form class="admin-filter-bar" role="search" @submit.prevent="emit('submit')">
    <div class="afb-fields">
      <slot />
    </div>
    <div v-if="$slots.actions" class="afb-actions">
      <slot name="actions" />
    </div>
  </form>
</template>

<style scoped>
.admin-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  margin-bottom: 1rem;
  padding: 0.8rem 0.95rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
}

.afb-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  flex: 1;
  min-width: 0;
}

.afb-fields :deep(input),
.afb-fields :deep(select) {
  min-width: 10rem;
  padding: 0.46rem 0.72rem;
  border: var(--bw-sm) solid var(--border-strong);
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  color: var(--ink);
  font-size: var(--fs-meta);
}

.afb-fields :deep(input:focus),
.afb-fields :deep(select:focus) {
  outline: none;
  border-color: var(--clay);
  box-shadow: 0 0 0 3px var(--ring-focus);
}

.afb-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

@media (max-width: 820px) {
  .afb-fields :deep(input),
  .afb-fields :deep(select) {
    font-size: 16px;
    min-width: 0;
    flex: 1 1 11rem;
  }
}
</style>
