<script setup lang="ts">
/* 管理后台 · RAG 知识库管理（v13.0 阶段二）：健康状态、同步明细与单条重试、重建索引、角色模拟检索测试器 */

import { onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type {
  Page,
  RagSourceType,
  RagStatusView,
  RagSyncRecordItem,
  RagSyncStatus,
  RagTestSearchResult,
  Role,
} from '@/api/types'
import { useToastStore } from '@/stores/toast'
import { formatDateTime, roleLabel } from '@/utils/format'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const toast = useToastStore()

const SOURCE_LABELS: Record<RagSourceType, string> = {
  ARTICLE: '文章',
  ANNOUNCEMENT: '公告',
  ISSUE: '讨论',
  ISSUE_REPLY: '讨论回复',
  RESOURCE: '资料库',
  ASSIGNMENT: '作业（MEMBER+）',
}

const SOURCE_TYPES: RagSourceType[] = ['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT']
const SYNC_STATUS_LABELS: Record<RagSyncStatus, { label: string; cls: string }> = {
  PENDING: { label: '待同步', cls: 'badge-clay' },
  SYNCED: { label: '已同步', cls: 'badge-mineral' },
  FAILED: { label: '同步失败', cls: 'badge-error' },
  DELETED: { label: '已移除', cls: 'badge-gray' },
}
const SIMULATE_ROLES: Role[] = ['VISITOR', 'MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN']

// —— 状态区 ——
const status = ref<RagStatusView | null>(null)
const statusLoading = ref(true)
const statusError = ref('')

// —— 同步明细区 ——
const records = ref<Page<RagSyncRecordItem> | null>(null)
const recordsLoading = ref(true)
const recordsError = ref('')
const sourceTypeFilter = ref<RagSourceType | ''>('')
const syncStatusFilter = ref<RagSyncStatus | ''>('')
const keywordFilter = ref('')
const page = ref(1)
const pageSize = 20
const retryingId = ref<string | null>(null)
const confirmRebuild = ref(false)
const rebuilding = ref(false)

// —— 检索测试器 ——
const testQuery = ref('')
const testRole = ref<Role>('VISITOR')
const testTopK = ref(5)
const testing = ref(false)
const testError = ref('')
const testResult = ref<RagTestSearchResult | null>(null)

const columns: AdminColumn<RagSyncRecordItem>[] = [
  { key: 'title', label: '内容标题', primary: true, format: (r) => r.title || r.docKey },
  { key: 'sourceType', label: '类型', format: (r) => SOURCE_LABELS[r.sourceType] },
  { key: 'syncStatus', label: '状态', format: (r) => SYNC_STATUS_LABELS[r.syncStatus].label },
  { key: 'visibility', label: '可见域', format: (r) => (r.visibility === 'MEMBER_PLUS' ? 'MEMBER+' : '公开') },
  { key: 'chunkCount', label: '切片数', format: (r) => String(r.chunkCount) },
  { key: 'updatedAt', label: '更新时间', format: (r) => formatDateTime(r.updatedAt) },
  { key: 'docKey', label: '文档键', secondary: true, format: (r) => r.docKey },
  { key: 'lastError', label: '最近错误', secondary: true, format: (r) => r.lastError ?? '—' },
]

async function loadStatus(): Promise<void> {
  statusLoading.value = true
  statusError.value = ''
  try {
    status.value = await adminApi.ragStatus()
  } catch (err) {
    statusError.value = describeError(err)
  } finally {
    statusLoading.value = false
  }
}

let recordsVersion = 0
async function loadRecords(): Promise<void> {
  const version = ++recordsVersion
  recordsLoading.value = true
  recordsError.value = ''
  try {
    const result = await adminApi.ragRecords({
      page: page.value,
      pageSize,
      sourceType: sourceTypeFilter.value || undefined,
      syncStatus: syncStatusFilter.value || undefined,
      keyword: keywordFilter.value.trim() || undefined,
    })
    if (version !== recordsVersion) return
    records.value = result
  } catch (err) {
    if (version !== recordsVersion) return
    recordsError.value = describeError(err)
  } finally {
    if (version === recordsVersion) recordsLoading.value = false
  }
}

function searchRecords(): void {
  page.value = 1
  void loadRecords()
}

function resetRecords(): void {
  sourceTypeFilter.value = ''
  syncStatusFilter.value = ''
  keywordFilter.value = ''
  searchRecords()
}

function changePage(next: number): void {
  page.value = next
  void loadRecords()
}

async function retryRecord(item: RagSyncRecordItem): Promise<void> {
  if (retryingId.value) return
  retryingId.value = item.id
  try {
    await adminApi.retryRagRecord(item.id)
    toast.show('已重新加入同步队列')
    await Promise.all([loadStatus(), loadRecords()])
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    retryingId.value = null
  }
}

async function triggerRebuild(): Promise<void> {
  if (rebuilding.value) return
  rebuilding.value = true
  try {
    const res = await adminApi.rebuildRag(
      sourceTypeFilter.value ? { sourceType: sourceTypeFilter.value } : {},
    )
    toast.show(`已将 ${res.enqueued} 条内容加入同步队列`)
    confirmRebuild.value = false
    await Promise.all([loadStatus(), loadRecords()])
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    rebuilding.value = false
  }
}

async function runTestSearch(): Promise<void> {
  const q = testQuery.value.trim()
  if (!q || testing.value) return
  testing.value = true
  testError.value = ''
  try {
    testResult.value = await adminApi.testRagSearch({
      query: q,
      role: testRole.value,
      topK: testTopK.value,
    })
  } catch (err) {
    testError.value = describeError(err)
    testResult.value = null
  } finally {
    testing.value = false
  }
}

onMounted(() => {
  void loadStatus()
  void loadRecords()
})
</script>

<template>
  <div class="rag-page">
    <AdminPageHeader
      title="RAG 知识库管理"
      subtitle="阿里云百炼知识库连接状态、出站同步明细、重建索引与角色隔离检索测试。"
    >
      <template #badge>
        <span
          v-if="status"
          class="badge"
          :class="status.driver === 'bailian' ? (status.health.ok ? 'badge-mineral' : 'badge-error') : 'badge-gray'"
        >
          {{ status.driver === 'bailian' ? (status.health.ok ? '百炼知识库' : '百炼连接异常') : '关键词降级模式（none）' }}
        </span>
      </template>
      <template #actions>
        <button class="btn btn-ghost btn-sm" type="button" :disabled="statusLoading" @click="loadStatus">
          刷新状态
        </button>
        <button class="btn btn-clay btn-sm" type="button" :disabled="rebuilding || status?.rebuilding" @click="confirmRebuild = true">
          触发重建
        </button>
      </template>
    </AdminPageHeader>

    <!-- 1. 健康与统计概览 -->
    <div v-if="statusError" class="form-error">{{ statusError }}</div>
    <LoadingState v-else-if="statusLoading && !status" />

    <template v-else-if="status">
      <section class="rag-health-bar" :class="{ 'is-warn': !status.health.ok || status.driver === 'none' }">
        <div>
          <strong>驱动状态：</strong>
          <span>{{ status.health.detail }}</span>
        </div>
        <small class="mono">检测于 {{ formatDateTime(status.health.checkedAt) }}</small>
      </section>

      <section class="rag-kpi-grid" aria-label="同步统计">
        <div class="kpi-box">
          <b>{{ status.counts.SYNCED }}</b>
          <span>已同步</span>
        </div>
        <div class="kpi-box">
          <b>{{ status.counts.PENDING + status.pendingTasks }}</b>
          <span>待同步 / 队列任务</span>
        </div>
        <div class="kpi-box" :class="{ 'is-error': status.counts.FAILED > 0 }">
          <b>{{ status.counts.FAILED }}</b>
          <span>失败待重试</span>
        </div>
        <div class="kpi-box">
          <b>{{ status.counts.DELETED }}</b>
          <span>已移除</span>
        </div>
      </section>

      <section class="rag-type-chips" aria-label="已同步类型分布">
        <span v-for="t in SOURCE_TYPES" :key="t" class="type-chip">
          {{ SOURCE_LABELS[t] }}：<strong>{{ status.bySourceType[t] }}</strong>
        </span>
      </section>
    </template>

    <!-- 2. 管理员检索测试器（可模拟指定角色验证 VISITOR 无法检索作业） -->
    <section class="test-panel">
      <div class="tp-head">
        <h2>检索测试器</h2>
        <span class="hint">模拟指定角色执行检索，验证可见范围隔离与站内关键词降级</span>
      </div>

      <form class="tp-form" @submit.prevent="runTestSearch">
        <input
          v-model="testQuery"
          type="search"
          maxlength="200"
          placeholder="输入测试关键词，例如：作业 / 社区公约 / Vue…"
          aria-label="检索测试关键词"
        >
        <select v-model="testRole" aria-label="模拟角色">
          <option v-for="r in SIMULATE_ROLES" :key="r" :value="r">
            模拟角色：{{ roleLabel(r) }}（{{ r }}）
          </option>
        </select>
        <select v-model.number="testTopK" aria-label="返回条数">
          <option :value="3">前 3 条</option>
          <option :value="5">前 5 条</option>
          <option :value="10">前 10 条</option>
        </select>
        <button class="btn btn-primary btn-sm" type="submit" :disabled="testing || !testQuery.trim()">
          {{ testing ? '检索中…' : '测试检索' }}
        </button>
      </form>

      <div v-if="testError" class="form-error">{{ testError }}</div>

      <div v-if="testResult" class="tp-result">
        <div v-if="testResult.degraded" class="degraded-banner">
          {{ testResult.message ?? '语义检索暂不可用，已启用站内关键词检索' }}
          <span v-if="testResult.degradedReason" class="mono">（{{ testResult.degradedReason }}）</span>
        </div>
        <div v-else class="ok-banner">
          百炼语义检索成功 · 命中 {{ testResult.hits.length }} 条（已按 {{ roleLabel(testResult.role) }} 权限与 PG 实时状态二次校验）
        </div>

        <EmptyState v-if="testResult.hits.length === 0" title="未命中可见内容" hint="该角色下没有匹配的有效内容（例如 VISITOR 搜索作业关键词时将不会命中作业）。" />

        <ul v-else class="hit-list">
          <li v-for="hit in testResult.hits" :key="hit.docKey" class="hit-card">
            <div class="hit-top">
              <span class="badge badge-plum">{{ SOURCE_LABELS[hit.sourceType] }}</span>
              <span class="badge" :class="hit.visibility === 'MEMBER_PLUS' ? 'badge-clay' : 'badge-sky'">
                {{ hit.visibility === 'MEMBER_PLUS' ? 'MEMBER+' : '公开' }}
              </span>
              <span class="mono hit-score">分 {{ hit.score.toFixed(2) }}</span>
              <RouterLink class="hit-link" :to="hit.urlPath">打开引用 →</RouterLink>
            </div>
            <strong class="hit-title">{{ hit.title }}</strong>
            <p class="hit-excerpt">{{ hit.excerpt || '（无摘要）' }}</p>
          </li>
        </ul>
      </div>
    </section>

    <!-- 3. 同步记录明细表 -->
    <section class="records-section">
      <h2 class="section-title">同步明细</h2>

      <AdminFilterBar @submit="searchRecords">
        <select v-model="sourceTypeFilter" aria-label="按内容类型筛选">
          <option value="">全部内容类型</option>
          <option v-for="t in SOURCE_TYPES" :key="t" :value="t">{{ SOURCE_LABELS[t] }}</option>
        </select>
        <select v-model="syncStatusFilter" aria-label="按同步状态筛选">
          <option value="">全部同步状态</option>
          <option value="SYNCED">已同步</option>
          <option value="PENDING">待同步</option>
          <option value="FAILED">同步失败</option>
          <option value="DELETED">已移除</option>
        </select>
        <input v-model="keywordFilter" type="search" maxlength="100" placeholder="按标题或文档键搜索…" aria-label="搜索同步记录">
        <template #actions>
          <button class="btn btn-secondary btn-sm" type="submit">筛选</button>
          <button class="btn btn-ghost btn-sm" type="button" @click="resetRecords">重置</button>
        </template>
      </AdminFilterBar>

      <div v-if="recordsError" class="form-error">{{ recordsError }}</div>
      <LoadingState v-else-if="recordsLoading" />
      <EmptyState
        v-else-if="!records || records.items.length === 0"
        title="暂无 RAG 同步记录"
        hint="内容创建/更新后将自动入队同步，也可点击右上角「触发重建」扫描存量内容。"
      />

      <AdminResponsiveTable
        v-else
        :rows="records.items"
        :columns="columns"
        :row-key="(r) => r.id"
        :has-actions="true"
        detail-title="同步记录详情"
      >
        <template #cell-title="{ row }">
          <span class="rec-title">{{ row.title || row.docKey }}</span>
        </template>
        <template #cell-sourceType="{ row }">
          <span class="badge badge-plum">{{ SOURCE_LABELS[row.sourceType] }}</span>
        </template>
        <template #cell-syncStatus="{ row }">
          <span class="badge" :class="SYNC_STATUS_LABELS[row.syncStatus].cls">
            {{ SYNC_STATUS_LABELS[row.syncStatus].label }}
          </span>
        </template>
        <template #cell-visibility="{ row }">
          <span class="badge" :class="row.visibility === 'MEMBER_PLUS' ? 'badge-clay' : 'badge-sky'">
            {{ row.visibility === 'MEMBER_PLUS' ? 'MEMBER+' : '公开' }}
          </span>
        </template>
        <template #cell-lastError="{ row }">
          <span class="err-text">{{ row.lastError ?? '—' }}</span>
        </template>

        <template #actions="{ row }">
          <button
            class="btn btn-sm btn-secondary"
            type="button"
            :disabled="retryingId === row.id"
            @click="retryRecord(row)"
          >
            {{ retryingId === row.id ? '重试中…' : '重新同步' }}
          </button>
        </template>

        <template #pagination>
          <BasePagination :page="page" :page-size="pageSize" :total="records.total" @change="changePage" />
        </template>
      </AdminResponsiveTable>
    </section>

    <ConfirmModal
      v-if="confirmRebuild"
      title="确认触发 RAG 重建同步？"
      :message="sourceTypeFilter ? `将重新扫描并同步「${SOURCE_LABELS[sourceTypeFilter]}」类型的全部有效可见内容（未变更项会自动跳过）。` : '将扫描全部 6 类有效可见内容并写入同步出站队列（未变更项自动跳过，遵守百炼调用限流）。'"
      confirm-text="开始重建"
      :busy="rebuilding"
      @confirm="triggerRebuild"
      @cancel="confirmRebuild = false"
    />
  </div>
</template>

<style scoped>
.rag-health-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  padding: 0.85rem 1.1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--tint-mineral-bd);
  background: var(--tint-mineral-bg);
  color: var(--ink);
  font-size: var(--fs-meta);
  margin-bottom: 1rem;
}

.rag-health-bar.is-warn {
  border-color: var(--tint-clay-bd);
  background: var(--tint-clay-bg);
}

.rag-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.85rem;
  margin-bottom: 0.9rem;
}

.kpi-box {
  padding: 0.9rem 1rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
}

.kpi-box.is-error {
  border-color: var(--tint-error-bd);
  background: var(--tint-error-bg);
}

.kpi-box b {
  display: block;
  font-family: var(--font-serif);
  font-size: 1.7rem;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.kpi-box span {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.rag-type-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1.35rem;
}

.type-chip {
  padding: 0.3rem 0.7rem;
  border-radius: var(--br-pill);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.type-chip strong {
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

/* 检索测试器 */
.test-panel {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  padding: 1.15rem 1.25rem;
  margin-bottom: 1.5rem;
}

.tp-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.5rem 0.85rem;
  margin-bottom: 0.85rem;
}

.tp-head h2,
.section-title {
  font-family: var(--font-sans);
  font-size: 1.05rem;
  font-weight: var(--fw-semibold);
}

.tp-head .hint {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.tp-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-bottom: 0.85rem;
}

.tp-form input,
.tp-form select {
  padding: 0.48rem 0.75rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border-strong);
  background: var(--bg-sunken);
  color: var(--ink);
  font-size: var(--fs-meta);
}

.tp-form input {
  flex: 1 1 14rem;
  min-width: 0;
}

.degraded-banner {
  padding: 0.65rem 0.9rem;
  border-radius: var(--br-8);
  background: var(--tint-clay-bg);
  border: var(--bw-sm) solid var(--tint-clay-bd);
  color: var(--clay-dark);
  font-size: var(--fs-small);
  margin-bottom: 0.75rem;
}

.ok-banner {
  padding: 0.65rem 0.9rem;
  border-radius: var(--br-8);
  background: var(--tint-mineral-bg);
  border: var(--bw-sm) solid var(--tint-mineral-bd);
  color: var(--mineral);
  font-size: var(--fs-small);
  margin-bottom: 0.75rem;
}

.hit-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.hit-card {
  padding: 0.8rem 0.95rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
}

.hit-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.35rem;
}

.hit-score {
  font-size: var(--fs-small);
}

.hit-link {
  margin-left: auto;
  font-size: var(--fs-small);
  color: var(--clay-dark);
  font-weight: var(--fw-medium);
}

.hit-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.hit-title {
  display: block;
  font-size: var(--fs-meta);
  color: var(--ink);
  margin-bottom: 0.2rem;
}

.hit-excerpt {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  line-height: 1.55;
}

.records-section {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.rec-title {
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.err-text {
  color: var(--error);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

@media (max-width: 820px) {
  .rag-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .tp-form input,
  .tp-form select {
    font-size: 16px;
  }
}
</style>
