<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { describeError } from '@/api/error'
import { adminApi, usersApi } from '@/api/request'
import type { AdminUser, Page, UpdateUserRoleRequest } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatDate, roleLabel } from '@/utils/format'
import { KEYWORD_MAX } from '@/utils/limits'
import AdminFilterBar from '@/components/admin/AdminFilterBar.vue'
import AdminMoreMenu, { type MoreAction } from '@/components/admin/AdminMoreMenu.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminResponsiveTable, { type AdminColumn } from '@/components/admin/AdminResponsiveTable.vue'
import BasePagination from '@/components/BasePagination.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'

const route = useRoute()
const auth = useAuthStore()
const toast = useToastStore()

const ROLE_OPTIONS: UpdateUserRoleRequest['role'][] = ['VISITOR', 'MEMBER', 'ALUMNI', 'WHEEL']

const ROLE_CATEGORIES: { value: string; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'VISITOR', label: '临时访客' },
  { value: 'MEMBER', label: '学习成员' },
  { value: 'ALUMNI', label: '校友' },
  { value: 'WHEEL', label: '负责人' },
  { value: 'ADMIN', label: '管理员' },
]

const initialRole = typeof route.query.role === 'string' && ROLE_CATEGORIES.some((c) => c.value === route.query.role)
  ? route.query.role
  : ''
const keyword = ref('')
const roleFilter = ref(initialRole)
const statusFilter = ref('')
const page = ref(1)
const pageSize = 20

const data = ref<Page<AdminUser> | null>(null)
const loading = ref(true)
const error = ref('')
const busyId = ref('')
const pendingDelete = ref<AdminUser | null>(null)

const roleCounts = ref<Record<string, number | null>>({})
let countsVersion = 0

const columns: AdminColumn<AdminUser>[] = [
  { key: 'nickname', label: '昵称', primary: true, format: (u) => u.nickname },
  { key: 'role', label: '角色', format: (u) => roleLabel(u.role) },
  { key: 'status', label: '状态', format: (u) => (u.status === 'BANNED' ? '已封禁' : '正常') },
  { key: 'contact', label: '联系方式', secondary: true, format: (u) => u.contact ?? '—' },
  { key: 'createdAt', label: '注册时间', secondary: true, format: (u) => formatDate(u.createdAt) },
]

function countOf(value: string): number | null {
  return roleCounts.value[value] ?? null
}

async function loadCounts(): Promise<void> {
  const version = ++countsVersion
  const keywordValue = keyword.value.trim() || undefined
  const statusValue = statusFilter.value || undefined
  const settled = await Promise.allSettled(
    ROLE_CATEGORIES.map((cat) =>
      adminApi.listUsers({
        page: 1,
        pageSize: 1,
        keyword: keywordValue,
        role: cat.value || undefined,
        status: statusValue,
      }),
    ),
  )
  if (version !== countsVersion) return
  const next: Record<string, number | null> = {}
  ROLE_CATEGORIES.forEach((cat, index) => {
    const result = settled[index]
    next[cat.value] = result.status === 'fulfilled' ? result.value.total : null
  })
  roleCounts.value = next
}

function selectRole(value: string): void {
  if (roleFilter.value === value) return
  roleFilter.value = value
  page.value = 1
  void load()
}

let loadVersion = 0

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await adminApi.listUsers({
      page: page.value,
      pageSize,
      keyword: keyword.value.trim() || undefined,
      role: roleFilter.value || undefined,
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
  void loadCounts()
}

function reset(): void {
  keyword.value = ''
  roleFilter.value = ''
  statusFilter.value = ''
  search()
}

function changePage(next: number): void {
  page.value = next
  void load()
}

async function runAction(id: string, action: () => Promise<unknown>, message: string): Promise<void> {
  if (busyId.value) return
  busyId.value = id
  try {
    await action()
    toast.show(message)
    await load()
    void loadCounts()
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    busyId.value = ''
  }
}

function changeRole(user: AdminUser, event: Event): void {
  const select = event.target as HTMLSelectElement
  const role = select.value as UpdateUserRoleRequest['role']
  if (!role || role === user.role) return
  select.value = user.role
  void runAction(user.id, () => adminApi.updateUserRole(user.id, { role }), '角色已更新')
}

function promote(user: AdminUser): void {
  void runAction(user.id, () => adminApi.promoteUser(user.id), '已提前提拔为校友')
}

function toggleBan(user: AdminUser): void {
  const banned = user.status === 'BANNED'
  void runAction(
    user.id,
    () => (banned ? usersApi.unban(user.id) : usersApi.ban(user.id)),
    banned ? '已解封' : '已封禁',
  )
}

function confirmRemove(): void {
  const user = pendingDelete.value
  if (!user) return
  pendingDelete.value = null
  void runAction(user.id, () => adminApi.deleteUser(user.id), '已剔除')
}

/** 构造某用户的「更多」操作项，保持表格行操作整洁不折行 */
function moreActionsFor(user: AdminUser): MoreAction[] {
  const actions: MoreAction[] = []
  if (auth.isAdmin && user.role !== 'ADMIN') {
    actions.push({
      key: 'ban',
      label: user.status === 'BANNED' ? '解除封禁' : '封禁账号',
      danger: user.status !== 'BANNED',
    })
  }
  if (user.role === 'MEMBER' || user.role === 'VISITOR') {
    actions.push({
      key: 'remove',
      label: '剔除账号',
      danger: true,
      title: '硬删账号及其名下内容，不可恢复',
    })
  }
  return actions
}

function onMoreSelect(user: AdminUser, key: string): void {
  if (key === 'ban') toggleBan(user)
  else if (key === 'remove') pendingDelete.value = user
}

function hasRowOps(user: AdminUser): boolean {
  return (auth.isAdmin && user.role !== 'ADMIN') || user.role === 'MEMBER' || user.role === 'VISITOR'
}

const roleNotice = computed(() =>
  auth.role === 'WHEEL' ? '负责人视角：可提拔与剔除成员；角色任免与封禁仅管理员（ADMIN）可操作' : '',
)

onMounted(() => {
  void load()
  void loadCounts()
})
</script>

<template>
  <div>
    <AdminPageHeader
      title="用户管理"
      :count-label="data ? `共 ${data.total} 人` : ''"
      :subtitle="roleNotice"
    />

    <AdminFilterBar @submit="search">
      <input v-model="keyword" type="search" :maxlength="KEYWORD_MAX" placeholder="搜索昵称 / 用户名 / 邮箱 / 手机号">
      <select v-model="statusFilter">
        <option value="">全部状态</option>
        <option value="ACTIVE">正常</option>
        <option value="BANNED">已封禁</option>
      </select>
      <template #actions>
        <button class="btn btn-secondary btn-sm" type="submit">搜索</button>
        <button class="btn btn-ghost btn-sm" type="button" @click="reset">重置</button>
      </template>
    </AdminFilterBar>

    <div class="filter-bar" role="tablist" aria-label="用户分类">
      <button
        v-for="cat in ROLE_CATEGORIES"
        :key="cat.value"
        class="chip"
        :class="{ active: roleFilter === cat.value }"
        type="button"
        role="tab"
        :aria-selected="roleFilter === cat.value"
        @click="selectRole(cat.value)"
      >
        {{ cat.label }}<span v-if="countOf(cat.value) !== null" class="n">{{ countOf(cat.value) }}</span>
      </button>
    </div>

    <div v-if="error" class="form-error">{{ error }}</div>
    <LoadingState v-else-if="loading" />
    <EmptyState v-else-if="!data || data.items.length === 0" title="没有匹配的用户" hint="换个筛选条件试试" />

    <AdminResponsiveTable
      v-else
      :rows="data.items"
      :columns="columns"
      :row-key="(u) => u.id"
      :has-actions="true"
      detail-title="用户详情"
    >
      <template #cell-nickname="{ row }">
        <span class="user-nick">{{ row.nickname }}</span>
      </template>
      <template #cell-contact="{ row }">
        <span class="mono">{{ row.contact ?? '—' }}</span>
      </template>
      <template #cell-role="{ row }">
        <span class="badge badge-role" :data-role="row.role">{{ roleLabel(row.role) }}</span>
      </template>
      <template #cell-status="{ row }">
        <span class="badge" :class="row.status === 'BANNED' ? 'badge-error' : 'badge-mineral'">
          {{ row.status === 'BANNED' ? '已封禁' : '正常' }}
        </span>
      </template>

      <template #actions="{ row }">
        <select
          v-if="auth.isAdmin && row.role !== 'ADMIN'"
          class="role-select"
          :value="row.role"
          :disabled="busyId === row.id"
          aria-label="修改角色"
          @change="changeRole(row, $event)"
        >
          <option v-for="opt in ROLE_OPTIONS" :key="opt" :value="opt">{{ roleLabel(opt) }}</option>
        </select>
        <button
          v-if="row.role === 'MEMBER'"
          class="btn btn-sm btn-secondary"
          type="button"
          :disabled="busyId === row.id"
          @click="promote(row)"
        >
          提拔
        </button>
        <AdminMoreMenu
          v-if="moreActionsFor(row).length > 0"
          :actions="moreActionsFor(row)"
          @select="(key) => onMoreSelect(row, key)"
        />
        <span v-if="!hasRowOps(row)" class="hint">—</span>
      </template>

      <template #pagination>
        <BasePagination :page="page" :page-size="pageSize" :total="data.total" @change="changePage" />
      </template>
    </AdminResponsiveTable>

    <ConfirmModal
      v-if="pendingDelete"
      title="剔除用户"
      :message="`确定剔除「${pendingDelete.nickname}」？该账号及其讨论、提交、发布的文章/公告/资料/作业将被删除（含回收站中的），不可恢复；其发布且已有他人提交的作业会转由你继续发布。`"
      confirm-text="剔除"
      @confirm="confirmRemove"
      @cancel="pendingDelete = null"
    />
  </div>
</template>

<style scoped>
.user-nick {
  font-weight: var(--fw-medium);
  color: var(--ink);
}
</style>
