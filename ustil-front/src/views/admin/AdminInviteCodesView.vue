<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { InviteCode, Page } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import { formatDateTime, timeAgo } from '@/utils/format'
import AdminMoreMenu, { type MoreAction } from '@/components/admin/AdminMoreMenu.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const toast = useToastStore()
const router = useRouter()

const count = ref(1)
const maxUses = ref(1)
const expiresAt = ref('')
const generating = ref(false)
const generateError = ref('')
const newCodes = ref<string[]>([])

const statusFilter = ref('')
const page = ref(1)
const pageSize = 20

const data = ref<Page<InviteCode> | null>(null)
const loading = ref(true)
const error = ref('')
const busyId = ref('')
const confirmRevokeId = ref<string | null>(null)
const counts = ref<{ all: number | null; active: number | null; revoked: number | null }>({
  all: null,
  active: null,
  revoked: null,
})

const columns: AdminColumn<InviteCode>[] = [
  { key: 'code', label: '邀请码', primary: true, format: (i) => i.code },
  { key: 'status', label: '状态', format: (i) => statusOf(i).label },
  { key: 'usage', label: '用量', format: (i) => `${i.usedCount} / ${i.maxUses}` },
  { key: 'expiresAt', label: '过期时间', secondary: true, format: (i) => (i.expiresAt ? formatDateTime(i.expiresAt) : '永久有效') },
  { key: 'createdAt', label: '创建时间', secondary: true, format: (i) => formatDateTime(i.createdAt) },
]

async function loadCounts(): Promise<void> {
  try {
    const [all, active, revoked] = await Promise.all([
      adminApi.listInviteCodes({ page: 1, pageSize: 1 }),
      adminApi.listInviteCodes({ page: 1, pageSize: 1, status: 'ACTIVE' }),
      adminApi.listInviteCodes({ page: 1, pageSize: 1, status: 'REVOKED' }),
    ])
    counts.value = { all: all.total, active: active.total, revoked: revoked.total }
  } catch {
    counts.value = { all: null, active: null, revoked: null }
  }
}

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.listInviteCodes({
      page: page.value,
      pageSize,
      status: statusFilter.value || undefined,
    })
    if (version !== loadVersion) return
    data.value = result
    const lastPage = Math.max(1, Math.ceil(data.value.total / pageSize))
    if (page.value > lastPage) {
      page.value = lastPage
      await load()
      return
    }
    void loadCounts()
  } catch (err) {
    if (version !== loadVersion) return
    error.value = describeError(err)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

function search(): void {
  page.value = 1
  void load()
}

function changePage(next: number): void {
  page.value = next
  void load()
}

function statusOf(item: InviteCode): { label: string; cls: string } {
  if (item.status === 'REVOKED') return { label: '已作废', cls: 'badge-closed' }
  if (item.remaining <= 0) return { label: '已用尽', cls: 'badge-hold' }
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()) {
    return { label: '已过期', cls: 'badge-not-started' }
  }
  return { label: '生效中', cls: 'badge-answered' }
}

function usagePct(item: InviteCode): number {
  if (item.maxUses <= 0) return 0
  return Math.min(100, Math.round((item.usedCount / item.maxUses) * 100))
}

async function generate(): Promise<void> {
  if (generating.value) return
  generating.value = true
  generateError.value = ''
  try {
    const result = await adminApi.generateInviteCodes({
      count: count.value,
      maxUses: maxUses.value,
      expiresAt: expiresAt.value ? new Date(expiresAt.value).toISOString() : undefined,
    })
    newCodes.value = result.items.map((item) => item.code)
    toast.show(`已生成 ${result.items.length} 个邀请码`)
    page.value = 1
    await load()
  } catch (err) {
    generateError.value = describeError(err)
  } finally {
    generating.value = false
  }
}

async function copyText(text: string, okMessage = '已复制'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.show(okMessage)
  } catch {
    toast.show('复制失败，请手动选择复制')
  }
}

async function copyAll(): Promise<void> {
  await copyText(newCodes.value.join('\n'), `已复制 ${newCodes.value.length} 个邀请码`)
}

function inviteLink(code: string): string {
  const { href } = router.resolve({ name: 'register', query: { invite: code } })
  return `${window.location.origin}${href}`
}

async function copyLink(code: string): Promise<void> {
  await copyText(inviteLink(code), '已复制注册邀请链接')
}

async function copyAllLinks(): Promise<void> {
  await copyText(
    newCodes.value.map((code) => inviteLink(code)).join('\n'),
    `已复制 ${newCodes.value.length} 条注册邀请链接`,
  )
}

async function revoke(item: InviteCode): Promise<void> {
  if (busyId.value) return
  busyId.value = item.id
  try {
    await adminApi.revokeInviteCode(item.id)
    toast.show('已作废')
    confirmRevokeId.value = null
    await load()
  } catch (err) {
    confirmRevokeId.value = null
    toast.show(describeError(err))
  } finally {
    busyId.value = ''
  }
}

function moreActionsFor(item: InviteCode): MoreAction[] {
  const actions: MoreAction[] = [{ key: 'copy-link', label: '复制注册链接' }]
  if (item.status === 'ACTIVE') {
    actions.push({ key: 'revoke', label: '作废邀请码', danger: true })
  }
  return actions
}

function onMoreSelect(item: InviteCode, key: string): void {
  if (key === 'copy-link') void copyLink(item.code)
  else if (key === 'revoke') confirmRevokeId.value = item.id
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader title="邀请码" :count-label="data ? `共 ${data.total} 个` : ''" />

    <section class="gen-card">
      <header class="gen-head">
        <h3>批量生成</h3>
        <p class="hint">一个邀请码可限制被邀请人数，用尽、过期或作废后即失效。</p>
      </header>

      <form class="gen-form" @submit.prevent="generate">
        <div class="field">
          <label for="ic-count">生成个数</label>
          <input id="ic-count" v-model.number="count" type="number" min="1" max="50" required>
        </div>

        <div class="field">
          <label for="ic-max">每码可用人数</label>
          <input id="ic-max" v-model.number="maxUses" type="number" min="1" max="100" required>
        </div>

        <div class="field">
          <label for="ic-exp">过期时间</label>
          <input id="ic-exp" v-model="expiresAt" type="datetime-local">
        </div>

        <button class="btn btn-clay" type="submit" :disabled="generating">
          {{ generating ? '生成中…' : '生成邀请码' }}
        </button>

        <span class="row-hint">过期时间留空为永久有效</span>

        <div v-if="generateError" class="form-error">{{ generateError }}</div>
      </form>

      <div v-if="newCodes.length" class="gen-result">
        <div class="gen-result-head">
          <strong>刚生成 {{ newCodes.length }} 个邀请码</strong>
          <div class="gen-result-ops">
            <button class="btn btn-sm btn-secondary" type="button" @click="copyAll">复制全部</button>
            <button class="btn btn-sm btn-secondary" type="button" @click="copyAllLinks">复制全部链接</button>
            <button class="btn btn-sm btn-ghost" type="button" @click="newCodes = []">收起</button>
          </div>
        </div>
        <ul class="code-grid">
          <li v-for="code in newCodes" :key="code">
            <code>{{ code }}</code>
            <button class="btn btn-sm btn-ghost" type="button" @click="copyText(code)">复制</button>
            <button class="btn btn-sm btn-ghost" type="button" @click="copyLink(code)">复制链接</button>
          </li>
        </ul>
      </div>
    </section>

    <div class="filter-bar">
      <button
        class="chip"
        :class="{ active: statusFilter === '' }"
        type="button"
        @click="statusFilter = ''; search()"
      >
        全部<span v-if="counts.all !== null" class="n">{{ counts.all }}</span>
      </button>
      <button
        class="chip"
        :class="{ active: statusFilter === 'ACTIVE' }"
        type="button"
        @click="statusFilter = 'ACTIVE'; search()"
      >
        未作废<span v-if="counts.active !== null" class="n">{{ counts.active }}</span>
      </button>
      <button
        class="chip"
        :class="{ active: statusFilter === 'REVOKED' }"
        type="button"
        @click="statusFilter = 'REVOKED'; search()"
      >
        已作废<span v-if="counts.revoked !== null" class="n">{{ counts.revoked }}</span>
      </button>
    </div>

    <div v-if="error" class="form-error">{{ error }}</div>
    <LoadingState v-else-if="loading" />
    <EmptyState
      v-else-if="!data || data.items.length === 0"
      title="还没有邀请码"
      hint="用上方「批量生成」创建第一批邀请码"
    />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(item) => item.id"
      :has-actions="true"
      detail-title="邀请码详情"
    >
      <template #cell-code="{ row }">
        <code class="code-mono">{{ row.code }}</code>
      </template>

      <template #cell-status="{ row }">
        <span class="badge" :class="statusOf(row).cls">{{ statusOf(row).label }}</span>
      </template>

      <template #cell-usage="{ row }">
        <div class="usage-cell">
          <span class="mono">{{ row.usedCount }} / {{ row.maxUses }}</span>
          <div class="progress usage-bar">
            <div class="bar" :style="{ width: usagePct(row) + '%' }" />
          </div>
        </div>
      </template>

      <template #cell-expiresAt="{ row }">
        <span>{{ row.expiresAt ? formatDateTime(row.expiresAt) : '不设到期时间' }}</span>
        <div v-if="row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()" class="hint">已过期</div>
      </template>

      <template #cell-createdAt="{ row }">
        <span>{{ formatDateTime(row.createdAt) }}</span>
        <div class="hint">{{ timeAgo(row.createdAt) }}</div>
      </template>

      <template #actions="{ row }">
        <template v-if="confirmRevokeId === row.id">
          <button class="btn btn-sm btn-danger" type="button" :disabled="busyId === row.id" @click="revoke(row)">
            {{ busyId === row.id ? '作废中…' : '确认作废' }}
          </button>
          <button class="btn btn-sm btn-ghost" type="button" :disabled="busyId === row.id" @click="confirmRevokeId = null">
            取消
          </button>
        </template>
        <template v-else>
          <button class="btn btn-sm btn-secondary" type="button" @click="copyText(row.code)">复制</button>
          <AdminMoreMenu :actions="moreActionsFor(row)" @select="(key) => onMoreSelect(row, key)" />
        </template>
      </template>

      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>
  </div>
</template>

<style scoped>
.gen-card {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  padding: 1.15rem 1.25rem 1.25rem;
  margin-bottom: 1.25rem;
}

.gen-head {
  margin-bottom: 1rem;
}

.gen-head h3 {
  font-size: var(--fs-h3);
  margin-bottom: 0.25rem;
}

.gen-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.15rem;
}

.gen-form .field {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
}

.gen-form label {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  white-space: nowrap;
}

.gen-form input {
  padding: 0.45rem 0.65rem;
  border: var(--bw-sm) solid var(--border-strong);
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  font-size: var(--fs-meta);
}

.gen-form input[type='number'] {
  width: 5.5rem;
}

.gen-form input[type='datetime-local'] {
  width: 13.5rem;
}

.row-hint {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.gen-form .form-error {
  flex-basis: 100%;
  margin: 0;
}

.gen-result {
  margin-top: 1.15rem;
  padding: 0.95rem 1rem;
  border: var(--bw-sm) dashed var(--border-strong);
  border-radius: var(--br-8);
  background: var(--bg-sunken);
}

.gen-result-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.gen-result-ops {
  display: flex;
  gap: 0.45rem;
}

.code-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  gap: 0.45rem;
}

.code-grid li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0.55rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-8);
}

.code-grid code,
.code-mono {
  font-family: var(--font-mono);
  letter-spacing: 0.06em;
  font-weight: var(--fw-semibold);
}

.usage-bar {
  width: 6.5rem;
  margin-top: 0.35rem;
}

@media (max-width: 820px) {
  .gen-form input {
    font-size: 16px;
  }
}
</style>
