<script setup lang="ts">
/* 管理工作台（概览页）：核心指标卡 + 待办与系统健康提醒 + 快捷操作 + v13.0 知识与 AI 状态区 */

import { computed, onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { AdminStats, LoginLogItem } from '@/api/types'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { formatDateTime } from '@/utils/format'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import LoadingState from '@/components/LoadingState.vue'

const summary = useAdminSummaryStore()

const stats = ref<AdminStats | null>(null)
const recentFailedLogins = ref<LoginLogItem[]>([])
const failedLoginTotal = ref<number | null>(null)
const loading = ref(true)
const error = ref('')

const formalMembers = computed(() => {
  if (!stats.value) return 0
  const u = stats.value.users
  return u.MEMBER + u.ALUMNI + u.WHEEL + u.ADMIN
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''

  const [statsRes, pendingRes, trashRes, onlineRes, failedLoginRes] = await Promise.allSettled([
    adminApi.stats(),
    adminApi.listPendingArticles({ page: 1, pageSize: 1 }),
    adminApi.listTrash({ page: 1, pageSize: 1 }),
    adminApi.getOnlineUsers(15),
    adminApi.listLoginLogs({ page: 1, pageSize: 5, success: false }),
  ])

  if (statsRes.status === 'fulfilled') {
    stats.value = statsRes.value
  } else {
    error.value = describeError(statsRes.reason)
  }

  if (pendingRes.status === 'fulfilled') summary.setPendingArticles(pendingRes.value.total)
  if (trashRes.status === 'fulfilled') summary.setTrashTotal(trashRes.value.total)
  if (onlineRes.status === 'fulfilled') summary.setOnlineTotal(onlineRes.value.total)
  if (failedLoginRes.status === 'fulfilled') {
    recentFailedLogins.value = failedLoginRes.value.items
    failedLoginTotal.value = failedLoginRes.value.total
  }

  loading.value = false
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader
      title="管理工作台"
      subtitle="社区核心运营指标、待审待办与系统健康总览。"
    >
      <template #actions>
        <button class="btn btn-ghost btn-sm" type="button" :disabled="loading" @click="load">
          {{ loading ? '刷新中…' : '刷新数据' }}
        </button>
      </template>
    </AdminPageHeader>

    <div v-if="error" class="form-error">{{ error }}</div>
    <LoadingState v-else-if="loading && !stats" />

    <template v-else-if="stats">
      <!-- 核心指标卡区（可点击直达对应管理页） -->
      <section class="kpi-grid" aria-label="核心指标">
        <RouterLink class="kpi-card" :to="{ name: 'admin-users' }">
          <b>{{ formalMembers }}</b>
          <span>正式成员</span>
          <small>校友 {{ stats.users.ALUMNI }} · 负责人 {{ stats.users.WHEEL }}</small>
        </RouterLink>

        <RouterLink class="kpi-card" :to="{ name: 'admin-users', query: { role: 'VISITOR' } }">
          <b>{{ stats.users.VISITOR }}</b>
          <span>临时访客</span>
          <small>待清理 {{ stats.visitorPendingCleanup }}</small>
        </RouterLink>

        <RouterLink class="kpi-card" :to="{ name: 'admin-invite-codes' }">
          <b>{{ stats.activeInviteCodes }}</b>
          <span>有效邀请码</span>
          <small>点击生成与管理</small>
        </RouterLink>

        <RouterLink
          class="kpi-card"
          :class="{ 'is-attention': (summary.pendingArticles ?? 0) > 0 }"
          :to="{ name: 'admin-article-review' }"
        >
          <b>{{ summary.pendingArticles ?? '—' }}</b>
          <span>待审文章</span>
          <small>{{ (summary.pendingArticles ?? 0) > 0 ? '需要审核处理' : '暂无积压' }}</small>
        </RouterLink>

        <RouterLink class="kpi-card" :to="{ name: 'admin-trash' }">
          <b>{{ summary.trashTotal ?? '—' }}</b>
          <span>回收站条目</span>
          <small>软删内容可恢复</small>
        </RouterLink>

        <RouterLink class="kpi-card" :to="{ name: 'admin-online-users' }">
          <b>{{ summary.onlineTotal ?? '—' }}</b>
          <span>在线人数</span>
          <small>近 15 分钟活跃</small>
        </RouterLink>
      </section>

      <!-- 待办提醒与健康状态区 -->
      <div class="wb-panels">
        <section class="wb-card">
          <h2>待办与告警</h2>
          <ul class="todo-list">
            <li :class="{ 'is-warn': (summary.pendingArticles ?? 0) > 0 }">
              <div class="todo-text">
                <strong>文章审核队列</strong>
                <span>
                  {{ (summary.pendingArticles ?? 0) > 0 ? `当前有 ${summary.pendingArticles} 篇文章等待审核` : '所有文章已处理完毕' }}
                </span>
              </div>
              <RouterLink class="btn btn-sm btn-secondary" :to="{ name: 'admin-article-review' }">去审核</RouterLink>
            </li>

            <li :class="{ 'is-warn': stats.visitorPendingCleanup > 0 }">
              <div class="todo-text">
                <strong>待清理临时访客</strong>
                <span>
                  {{ stats.visitorPendingCleanup > 0 ? `有 ${stats.visitorPendingCleanup} 名临时访客已满 7 天，将由定时任务清理` : '当前无满期待清理访客' }}
                </span>
              </div>
              <RouterLink class="btn btn-sm btn-ghost" :to="{ name: 'admin-users', query: { role: 'VISITOR' } }">查看访客</RouterLink>
            </li>

            <li :class="{ 'is-warn': recentFailedLogins.length > 0 }">
              <div class="todo-text">
                <strong>登录安全状态</strong>
                <span>
                  {{ failedLoginTotal !== null ? `累计记录 ${failedLoginTotal} 条登录失败事件` : '近期无异常登录失败记录' }}
                </span>
              </div>
              <RouterLink class="btn btn-sm btn-ghost" :to="{ name: 'admin-login-logs', query: { success: 'false' } }">登录日志</RouterLink>
            </li>
          </ul>

          <div v-if="recentFailedLogins.length > 0" class="fail-mini">
            <div class="fail-mini-head">最近失败登录</div>
            <ul>
              <li v-for="log in recentFailedLogins.slice(0, 3)" :key="log.id">
                <span class="mono">{{ log.email ?? '未知标识' }}</span>
                <span class="mono">{{ log.ip }}</span>
                <span class="fail-reason">{{ log.failReason ?? '认证失败' }}</span>
                <span class="mono">{{ formatDateTime(log.createdAt) }}</span>
              </li>
            </ul>
          </div>
        </section>

        <section class="wb-card">
          <div class="wb-card-head">
            <h2>知识与 AI 状态</h2>
            <span class="badge badge-soon">即将上线更多模型扩展</span>
          </div>
          <p class="wb-card-desc">管理阿里云百炼 RAG 双库索引、通用 AI 每日配额与全站熔断状态。</p>

          <div class="service-slots">
            <div class="service-slot">
              <div class="ss-head">
                <strong>RAG 知识库同步</strong>
                <RouterLink class="badge badge-mineral" :to="{ name: 'admin-rag' }">进入管理 →</RouterLink>
              </div>
              <p>阿里云百炼双知识库物理隔离、出站表增量同步与角色模拟检索测试。</p>
            </div>
            <div class="service-slot">
              <div class="ss-head">
                <strong>今日通用 AI 用量与熔断</strong>
                <RouterLink class="badge badge-mineral" :to="{ name: 'admin-ai' }">进入管理 →</RouterLink>
              </div>
              <p>按角色配额消耗进度、全站总熔断状态与个人 BYOK 占比。</p>
            </div>
          </div>
        </section>
      </div>

      <!-- 快捷操作区 -->
      <section class="quick-actions-card">
        <h2>快捷操作</h2>
        <div class="quick-actions">
          <RouterLink class="btn btn-clay btn-sm" :to="{ name: 'admin-invite-codes' }">生成邀请码</RouterLink>
          <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'admin-article-review' }">审核文章</RouterLink>
          <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'admin-users' }">管理用户</RouterLink>
          <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'admin-announcements' }">发布公告</RouterLink>
          <RouterLink class="btn btn-ghost btn-sm" :to="{ name: 'admin-trash' }">查看回收站</RouterLink>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: 0.9rem;
  margin-bottom: 1.35rem;
}

.kpi-card {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 1.05rem 1.15rem;
  background: var(--surface);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  box-shadow: var(--shadow-sm);
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease), box-shadow var(--t-theme) var(--ease), transform var(--t-fast) var(--ease);
}

.kpi-card:hover {
  background: var(--surface-hover);
  border-color: var(--accent);
  transform: translateY(-1px);
}

.kpi-card.is-attention {
  border-color: var(--accent-soft-border);
  background: var(--accent-soft);
}

.kpi-card b {
  font-family: var(--font-serif);
  font-size: 1.85rem;
  font-weight: var(--fw-semibold);
  line-height: 1.1;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.kpi-card span {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
}

.kpi-card small {
  font-size: var(--fs-small);
  color: var(--text-muted);
}

.wb-panels {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.15rem;
  margin-bottom: 1.35rem;
}

.wb-card {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  padding: 1.15rem 1.25rem;
}

.wb-card h2,
.quick-actions-card h2 {
  font-family: var(--font-sans);
  font-size: 1.02rem;
  font-weight: var(--fw-semibold);
  margin-bottom: 0.85rem;
}

.wb-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
}

.wb-card-head h2 {
  margin-bottom: 0;
}

.wb-card-desc {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  margin-bottom: 0.9rem;
}

.todo-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.todo-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  padding: 0.7rem 0.85rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  border: var(--bw-sm) solid var(--border);
}

.todo-list li.is-warn {
  border-color: var(--tint-clay-bd);
  background: var(--tint-clay-bg);
}

.todo-text {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.todo-text strong {
  font-size: var(--fs-meta);
  color: var(--ink);
}

.todo-text span {
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.fail-mini {
  margin-top: 0.95rem;
  padding-top: 0.85rem;
  border-top: var(--bw-sm) solid var(--border);
}

.fail-mini-head {
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--ink-faint);
  margin-bottom: 0.45rem;
}

.fail-mini ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: var(--fs-small);
}

.fail-mini li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.75rem;
  color: var(--ink-muted);
}

.fail-reason {
  color: var(--error);
}

.service-slots {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.service-slot {
  padding: 0.8rem 0.95rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) dashed var(--border-strong);
  background: var(--bg-sunken);
}

.ss-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
}

.ss-head strong {
  font-size: var(--fs-meta);
  color: var(--ink);
}

.service-slot p {
  font-size: var(--fs-small);
  color: var(--ink-faint);
  line-height: 1.5;
}

.quick-actions-card {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  padding: 1.15rem 1.25rem;
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

@media (max-width: 820px) {
  .wb-panels {
    grid-template-columns: 1fr;
  }
}
</style>
