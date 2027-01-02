<script setup lang="ts">
/* 管理后台 · AI 配额与用量治理（v13.0 阶段三）：全站统计、按角色配额在线调整与总熔断阈值 */

import { onMounted, ref } from 'vue'
import { describeError } from '@/api/error'
import { adminApi } from '@/api/request'
import type { AdminAiQuotas, AdminAiStats, ConfigurableAiRole, QuotaScopeKey } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import LoadingState from '@/components/LoadingState.vue'

const toast = useToastStore()

const stats = ref<AdminAiStats | null>(null)
const quotas = ref<AdminAiQuotas | null>(null)
const loading = ref(true)
const saving = ref(false)
const error = ref('')

const ROLE_KEYS: ConfigurableAiRole[] = ['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN']
const ROLE_LABELS: Record<ConfigurableAiRole, string> = {
  MEMBER: '学习成员（MEMBER）',
  ALUMNI: '校友（ALUMNI）',
  WHEEL: '负责人（WHEEL）',
  ADMIN: '管理员（ADMIN）',
}

const formLimits = ref<Record<QuotaScopeKey, { dailyCallLimit: number; dailyTokenLimit: number }>>({
  MEMBER: { dailyCallLimit: 15, dailyTokenLimit: 30000 },
  ALUMNI: { dailyCallLimit: 30, dailyTokenLimit: 60000 },
  WHEEL: { dailyCallLimit: 100, dailyTokenLimit: 200000 },
  ADMIN: { dailyCallLimit: 200, dailyTokenLimit: 500000 },
  GLOBAL: { dailyCallLimit: 500, dailyTokenLimit: 300000 },
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [q, s] = await Promise.all([adminApi.aiQuotas(), adminApi.aiStats()])
    quotas.value = q
    stats.value = s
    formLimits.value = {
      MEMBER: { ...q.roles.MEMBER },
      ALUMNI: { ...q.roles.ALUMNI },
      WHEEL: { ...q.roles.WHEEL },
      ADMIN: { ...q.roles.ADMIN },
      GLOBAL: { ...q.roles.GLOBAL },
    }
  } catch (err) {
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

async function saveQuotas(): Promise<void> {
  if (saving.value) return
  saving.value = true
  try {
    const updated = await adminApi.updateAiQuotas({
      roles: ROLE_KEYS.map((role) => ({
        role,
        dailyCallLimit: Math.max(1, Math.round(formLimits.value[role].dailyCallLimit)),
        dailyTokenLimit: Math.max(1000, Math.round(formLimits.value[role].dailyTokenLimit)),
      })),
      globalDailyCallLimit: Math.max(1, Math.round(formLimits.value.GLOBAL.dailyCallLimit)),
      globalDailyTokenLimit: Math.max(1000, Math.round(formLimits.value.GLOBAL.dailyTokenLimit)),
    })
    quotas.value = updated
    toast.show('AI 配额与熔断阈值已更新')
    await load()
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <AdminPageHeader
      title="AI 配额与用量"
      subtitle="监控全站通用 AI 调用量、Token 消耗、熔断状态，并在线调整各角色每日限额。"
    >
      <template #badge>
        <span v-if="stats" class="badge" :class="stats.globalCircuitOpen ? 'badge-error' : 'badge-mineral'">
          {{ stats.globalCircuitOpen ? '全站已触发熔断' : '服务正常' }}
        </span>
      </template>
      <template #actions>
        <button class="btn btn-ghost btn-sm" type="button" :disabled="loading" @click="load">刷新</button>
      </template>
    </AdminPageHeader>

    <div v-if="error" class="form-error">{{ error }}</div>
    <LoadingState v-else-if="loading && !stats" />

    <template v-else-if="stats && quotas">
      <!-- 1. 核心统计卡 -->
      <section class="ai-kpis">
        <div class="kpi-card">
          <b>{{ stats.today.calls }}</b>
          <span>今日总对话次数</span>
          <small>通用 {{ stats.today.generalCalls }} · 个人 BYOK {{ stats.today.personalCalls }}</small>
        </div>
        <div class="kpi-card">
          <b>{{ stats.today.tokens.toLocaleString() }}</b>
          <span>今日消耗 Token</span>
          <small>近 7 天趋势见下表</small>
        </div>
        <div class="kpi-card">
          <b>{{ stats.activePersonalConfigs }}</b>
          <span>启用个人 BYOK 人数</span>
          <small>个人密钥不消耗站点通用额度</small>
        </div>
        <div class="kpi-card">
          <b>{{ stats.generalConfigured ? (stats.generalModel ?? '已配置') : '未配置' }}</b>
          <span>站点通用模型</span>
          <small>VISITOR 固定禁用 AI</small>
        </div>
      </section>

      <!-- 2. 按角色今日分布 -->
      <section class="panel">
        <h2>今日各角色用量分布</h2>
        <div class="role-stat-grid">
          <div v-for="role in ROLE_KEYS" :key="role" class="role-stat-card">
            <strong>{{ ROLE_LABELS[role] }}</strong>
            <span class="mono">今日 {{ stats.byRole[role].calls }} 次 · {{ stats.byRole[role].tokens.toLocaleString() }} tokens</span>
          </div>
          <div class="role-stat-card is-disabled">
            <strong>临时访客（VISITOR）</strong>
            <span>已拍板完全禁用（固定 403，不计入配额）</span>
          </div>
        </div>
      </section>

      <!-- 3. 在线配额与熔断阈值设置 -->
      <section class="panel">
        <h2>每日配额与全站熔断设置</h2>
        <p class="panel-desc">修改后立即生效，新请求按最新限额执行；全站通用用量触顶时普通成员将收到 429 提示。</p>

        <form class="quota-form" @submit.prevent="saveQuotas">
          <table class="admin-table">
            <thead>
              <tr>
                <th>作用域</th>
                <th>今日已用次数</th>
                <th>每日次数上限</th>
                <th>每日 Token 上限</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="role in ROLE_KEYS" :key="role">
                <td><strong>{{ ROLE_LABELS[role] }}</strong></td>
                <td class="mono">{{ quotas.usedTodayByRole[role].calls }}</td>
                <td>
                  <input
                    v-model.number="formLimits[role].dailyCallLimit"
                    class="num-input"
                    type="number"
                    min="1"
                    max="100000"
                    required
                  >
                </td>
                <td>
                  <input
                    v-model.number="formLimits[role].dailyTokenLimit"
                    class="num-input"
                    type="number"
                    min="1000"
                    max="100000000"
                    step="1000"
                    required
                  >
                </td>
              </tr>
              <tr class="global-row">
                <td><strong>全站通用模型总熔断（GLOBAL）</strong></td>
                <td class="mono">{{ quotas.globalToday.calls }} 次 / {{ quotas.globalToday.tokens.toLocaleString() }} tokens</td>
                <td>
                  <input
                    v-model.number="formLimits.GLOBAL.dailyCallLimit"
                    class="num-input"
                    type="number"
                    min="1"
                    max="1000000"
                    required
                  >
                </td>
                <td>
                  <input
                    v-model.number="formLimits.GLOBAL.dailyTokenLimit"
                    class="num-input"
                    type="number"
                    min="1000"
                    max="1000000000"
                    step="10000"
                    required
                  >
                </td>
              </tr>
            </tbody>
          </table>

          <div class="form-actions">
            <button class="btn btn-clay" type="submit" :disabled="saving">
              {{ saving ? '保存中…' : '保存配额设置' }}
            </button>
          </div>
        </form>
      </section>

      <!-- 4. 近 7 天用量明细 -->
      <section class="panel">
        <h2>近 7 天调用趋势</h2>
        <div class="table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>日期（UTC）</th>
                <th>总次数</th>
                <th>通用模型</th>
                <th>个人 BYOK</th>
                <th>总 Token</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="day in stats.last7Days" :key="day.date">
                <td class="mono">{{ day.date }}</td>
                <td class="mono">{{ day.calls }}</td>
                <td class="mono">{{ day.generalCalls }}</td>
                <td class="mono">{{ day.personalCalls }}</td>
                <td class="mono">{{ day.tokens.toLocaleString() }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.ai-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.9rem;
  margin-bottom: 1.25rem;
}

.kpi-card {
  padding: 1rem 1.15rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
}

.kpi-card b {
  display: block;
  font-family: var(--font-serif);
  font-size: 1.55rem;
  color: var(--ink);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.kpi-card span {
  display: block;
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink);
  margin-top: 0.2rem;
}

.kpi-card small {
  display: block;
  font-size: var(--fs-small);
  color: var(--ink-faint);
  margin-top: 0.15rem;
}

.panel {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  padding: 1.15rem 1.25rem;
  margin-bottom: 1.25rem;
}

.panel h2 {
  font-family: var(--font-sans);
  font-size: 1.05rem;
  font-weight: var(--fw-semibold);
  margin-bottom: 0.65rem;
}

.panel-desc {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  margin-bottom: 1rem;
}

.role-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  gap: 0.75rem;
}

.role-stat-card {
  padding: 0.8rem 0.95rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.role-stat-card strong {
  font-size: var(--fs-meta);
  color: var(--ink);
}

.role-stat-card span {
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.role-stat-card.is-disabled {
  border-style: dashed;
  opacity: 0.8;
}

.quota-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.num-input {
  width: 8.5rem;
  padding: 0.42rem 0.65rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border-strong);
  background: var(--bg-sunken);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.global-row td {
  background: var(--tint-clay-bg);
}

@media (max-width: 820px) {
  .ai-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .num-input {
    font-size: 16px;
  }
}
</style>
