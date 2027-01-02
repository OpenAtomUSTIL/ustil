<script setup lang="ts">
/* 日志详情抽屉：复用管理后台统一 AdminDrawer 右侧滑出语言 */
import AdminDrawer from '@/components/admin/AdminDrawer.vue'

type DetailField = {
  label: string
  value: string
  mono?: boolean
}

defineProps<{
  title: string
  fields: DetailField[]
  json?: Record<string, unknown> | null
  jsonLabel?: string
}>()

const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <AdminDrawer :title="title" wide @close="emit('close')">
    <dl class="log-detail">
      <template v-for="field in fields" :key="field.label">
        <dt>{{ field.label }}</dt>
        <dd :class="{ mono: field.mono }">{{ field.value || '—' }}</dd>
      </template>
    </dl>
    <div v-if="json" class="log-json">
      <span class="log-json-label">{{ jsonLabel ?? '附加数据' }}</span>
      <pre>{{ JSON.stringify(json, null, 2) }}</pre>
    </div>
    <template #footer>
      <button class="btn btn-secondary" type="button" @click="emit('close')">关闭</button>
    </template>
  </AdminDrawer>
</template>

<style scoped>
.log-detail {
  display: grid;
  grid-template-columns: minmax(5rem, max-content) minmax(0, 1fr);
  gap: 0.65rem 1.15rem;
  margin: 0;
  font-size: var(--fs-meta);
}

.log-detail dt {
  color: var(--ink-faint);
  white-space: nowrap;
}

.log-detail dd {
  margin: 0;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.log-detail dd.mono {
  font-family: var(--font-mono);
  font-size: 0.82em;
  color: var(--ink-muted);
}

.log-json {
  margin-top: 1.25rem;
}

.log-json-label {
  display: block;
  font-size: var(--fs-small);
  color: var(--ink-faint);
  margin-bottom: 0.45rem;
}

.log-json pre {
  margin: 0;
  padding: 0.85rem 1rem;
  background: var(--bg-sunken);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-8);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  line-height: 1.65;
  max-height: 52vh;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 480px) {
  .log-detail {
    grid-template-columns: 1fr;
    gap: 0.2rem;
  }

  .log-detail dt {
    margin-top: 0.55rem;
  }

  .log-detail dt:first-of-type {
    margin-top: 0;
  }
}
</style>
