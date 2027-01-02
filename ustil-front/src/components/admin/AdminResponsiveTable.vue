<script setup lang="ts" generic="T extends object">
/* 管理后台自适应表格：桌面展示标准表格，窄屏（≤820px）自动降级为关键信息卡片 + 次要字段收入详情抽屉 */

import { computed, ref } from 'vue'
import AdminDrawer from './AdminDrawer.vue'

export interface AdminColumn<R> {
  key: string
  label: string
  /** 窄屏卡片主标题列 */
  primary?: boolean
  /** 窄屏卡片展示为关键摘要（默认非 secondary 即为摘要） */
  compact?: boolean
  /** 次要字段：窄屏卡片隐藏，可点「详情」进抽屉查看 */
  secondary?: boolean
  /** 窄屏/详情抽屉纯文本取值（用于默认展示） */
  format?: (row: R) => string
}

const props = defineProps<{
  rows: T[]
  columns: AdminColumn<T>[]
  rowKey: (row: T) => string
  /** 是否有操作列 */
  hasActions?: boolean
  /** 行详情抽屉标题（不传时默认「详细信息」） */
  detailTitle?: string
  /** 行详情字段覆盖生成器（可选，未提供时自动按 columns 生成） */
  rowDetails?: (row: T) => Array<{ label: string; value: string; mono?: boolean }>
}>()

const detailRow = ref<T | null>(null)

const primaryCol = computed(() => props.columns.find((c) => c.primary) ?? props.columns[0])
const compactCols = computed(() =>
  props.columns.filter((c) => c !== primaryCol.value && !c.secondary),
)
const secondaryCols = computed(() => props.columns.filter((c) => c.secondary))

function fallbackValue(col: AdminColumn<T>, row: T): string {
  if (col.format) return col.format(row)
  const raw = (row as Record<string, unknown>)[col.key]
  if (raw === null || raw === undefined || raw === '') return '—'
  return String(raw)
}

const activeDetailFields = computed<Array<{ label: string; value: string; mono?: boolean }>>(() => {
  if (!detailRow.value) return []
  if (props.rowDetails) return props.rowDetails(detailRow.value)
  return props.columns.map((col) => ({
    label: col.label,
    value: fallbackValue(col, detailRow.value as T),
  }))
})
</script>

<template>
  <div class="admin-rt">
    <!-- 桌面视图（> 820px） -->
    <div class="table-wrap admin-rt-desktop">
      <table class="admin-table">
        <thead>
          <tr>
            <th v-for="col in columns" :key="col.key">{{ col.label }}</th>
            <th v-if="hasActions">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="rowKey(row)">
            <td v-for="col in columns" :key="col.key">
              <slot :name="`cell-${col.key}`" :row="row">
                {{ fallbackValue(col, row) }}
              </slot>
            </td>
            <td v-if="hasActions">
              <div class="ops">
                <slot name="actions" :row="row" />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 窄屏卡片降级视图（≤ 820px） -->
    <div class="admin-rt-mobile">
      <article v-for="row in rows" :key="rowKey(row)" class="admin-mcard">
        <div v-if="primaryCol" class="mc-head">
          <div class="mc-primary">
            <slot :name="`cell-${primaryCol.key}`" :row="row">
              {{ fallbackValue(primaryCol, row) }}
            </slot>
          </div>
        </div>

        <dl class="mc-grid">
          <div v-for="col in compactCols" :key="col.key" class="mc-field">
            <dt>{{ col.label }}</dt>
            <dd>
              <slot :name="`cell-${col.key}`" :row="row">
                {{ fallbackValue(col, row) }}
              </slot>
            </dd>
          </div>
        </dl>

        <div v-if="hasActions || secondaryCols.length > 0 || rowDetails" class="mc-actions">
          <slot name="actions" :row="row" />
          <button
            v-if="secondaryCols.length > 0 || rowDetails"
            class="btn btn-ghost btn-sm mc-detail-btn"
            type="button"
            @click="detailRow = row"
          >
            详情
          </button>
        </div>
      </article>
    </div>

    <!-- 窄屏次要字段详情抽屉 -->
    <AdminDrawer
      v-if="detailRow"
      :title="detailTitle ?? '详细信息'"
      @close="detailRow = null"
    >
      <dl class="mc-drawer-dl">
        <template v-for="field in activeDetailFields" :key="field.label">
          <dt>{{ field.label }}</dt>
          <dd :class="{ mono: field.mono }">{{ field.value || '—' }}</dd>
        </template>
      </dl>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="detailRow = null">关闭</button>
      </template>
    </AdminDrawer>

    <!-- 分页插槽保持可见区对齐 -->
    <slot name="pagination" />
  </div>
</template>

<style scoped>
.admin-rt-mobile {
  display: none;
}

@media (max-width: 820px) {
  .admin-rt-desktop {
    display: none;
  }

  .admin-rt-mobile {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .admin-mcard {
    background: var(--bg-raised);
    border: var(--bw-sm) solid var(--border);
    border-radius: var(--br-12);
    padding: 0.95rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .mc-primary {
    font-weight: var(--fw-semibold);
    font-size: var(--fs-meta);
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .mc-grid {
    margin: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem 0.85rem;
    font-size: var(--fs-small);
  }

  .mc-field dt {
    color: var(--ink-faint);
    margin-bottom: 0.1rem;
  }

  .mc-field dd {
    margin: 0;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .mc-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    padding-top: 0.6rem;
    border-top: var(--bw-sm) solid var(--border);
  }

  .mc-detail-btn {
    margin-left: auto;
  }
}

.mc-drawer-dl {
  display: grid;
  grid-template-columns: minmax(5rem, max-content) minmax(0, 1fr);
  gap: 0.6rem 1rem;
  margin: 0;
  font-size: var(--fs-meta);
}

.mc-drawer-dl dt {
  color: var(--ink-faint);
}

.mc-drawer-dl dd {
  margin: 0;
  color: var(--ink);
  overflow-wrap: anywhere;
}
</style>
