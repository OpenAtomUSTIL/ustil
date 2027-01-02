<script setup lang="ts">
/* AI 助手独立全宽页（/ai，仅 MEMBER+，VISITOR 直访跳 403） */

import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { describeError } from '@/api/error'
import { aiApi } from '@/api/request'
import type {
  AiCitation,
  AiConversationSummary,
  AiMessageItem,
  AiModelMode,
  AiQuotaSnapshot,
} from '@/api/types'
import { useToastStore } from '@/stores/toast'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import MarkdownBody from '@/components/MarkdownBody.vue'
import PageHeader from '@/components/layout/PageHeader.vue'

interface DisplayMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations: AiCitation[]
  streaming?: boolean
  model?: string | null
  modelMode?: AiModelMode | null
}

const route = useRoute()
const toast = useToastStore()

const quota = ref<AiQuotaSnapshot | null>(null)
const conversations = ref<AiConversationSummary[]>([])
const activeConversationId = ref<string | null>(null)
const messages = ref<DisplayMessage[]>([])
const inputText = ref('')
const useRag = ref(true)
const modelModeOverride = ref<AiModelMode | ''>('')
const sending = ref(false)
const error = ref('')
const degradedNotice = ref('')
const messageListRef = ref<HTMLElement | null>(null)
let abortCtrl: AbortController | null = null

const effectiveMode = computed<AiModelMode>(() => {
  if (modelModeOverride.value === 'personal' && quota.value?.personalEnabled) return 'personal'
  if (modelModeOverride.value === 'general') return 'general'
  return quota.value?.preferredMode ?? 'general'
})

const modeBadgeText = computed(() => {
  if (!quota.value) return 'AI 助手'
  if (effectiveMode.value === 'personal') {
    return `个人 BYOK · ${quota.value.personalModel ?? 'BYOK'}（今日 ${quota.value.personalDailyCallUsed}/${quota.value.personalDailyCallLimit} 次）`
  }
  if (!quota.value.generalConfigured) return '通用模型未配置'
  const left = Math.max(0, quota.value.dailyCallLimit - quota.value.dailyCallUsed)
  return `通用模型 · 剩余 ${left}/${quota.value.dailyCallLimit} 次`
})

const QUICK_PROMPTS = ['社区里有哪些热门技术文章？', '最近有什么开放中的作业？', '介绍一下 USTIL 社区']

function scrollToBottom(): void {
  void nextTick(() => {
    if (messageListRef.value) {
      messageListRef.value.scrollTop = messageListRef.value.scrollHeight
    }
  })
}

async function loadAll(): Promise<void> {
  try {
    const [q, convs] = await Promise.all([
      aiApi.quota(),
      aiApi.conversations({ page: 1, pageSize: 50 }),
    ])
    quota.value = q
    conversations.value = convs.items
  } catch (err) {
    error.value = describeError(err)
  }
}

async function selectConversation(id: string): Promise<void> {
  if (sending.value) return
  error.value = ''
  try {
    const detail = await aiApi.getConversation(id)
    activeConversationId.value = detail.id
    messages.value = detail.messages.map((m: AiMessageItem) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      citations: m.citations ?? [],
      model: m.model,
      modelMode: m.modelMode,
    }))
    scrollToBottom()
  } catch (err) {
    error.value = describeError(err)
  }
}

function startNew(): void {
  if (sending.value) return
  activeConversationId.value = null
  messages.value = []
  error.value = ''
  degradedNotice.value = ''
}

async function removeConv(id: string): Promise<void> {
  try {
    await aiApi.deleteConversation(id)
    conversations.value = conversations.value.filter((c) => c.id !== id)
    if (activeConversationId.value === id) startNew()
    quota.value = await aiApi.quota()
    toast.show('已删除会话（用量记录保留）')
  } catch (err) {
    toast.show(describeError(err))
  }
}

async function clearAll(): Promise<void> {
  try {
    await aiApi.clearConversations()
    conversations.value = []
    startNew()
    quota.value = await aiApi.quota()
    toast.show('已清空全部对话历史（用量记录保留）')
  } catch (err) {
    toast.show(describeError(err))
  }
}

async function send(preset?: string): Promise<void> {
  const text = (preset ?? inputText.value).trim()
  if (!text || sending.value) return
  error.value = ''
  degradedNotice.value = ''
  inputText.value = ''

  const userMsg: DisplayMessage = { id: `u-${Date.now()}`, role: 'user', content: text, citations: [] }
  const aid = `a-${Date.now()}`
  const assistantMsg: DisplayMessage = { id: aid, role: 'assistant', content: '', citations: [], streaming: true }
  messages.value.push(userMsg, assistantMsg)
  sending.value = true
  scrollToBottom()

  abortCtrl = new AbortController()
  try {
    let streamErr: string | null = null
    const srcType = route.query.sourceType
    const srcId = route.query.sourceId
    await aiApi.streamChat(
      {
        conversationId: activeConversationId.value ?? undefined,
        message: text,
        useRag: useRag.value,
        modelMode: effectiveMode.value,
        sourceContext:
          typeof srcType === 'string' && typeof srcId === 'string' && ['ARTICLE', 'ISSUE', 'ASSIGNMENT', 'ANNOUNCEMENT', 'RESOURCE'].includes(srcType)
            ? { type: srcType as 'ARTICLE' | 'ISSUE' | 'ASSIGNMENT' | 'ANNOUNCEMENT' | 'RESOURCE', id: srcId }
            : undefined,
      },
      {
        signal: abortCtrl.signal,
        onMeta: (meta) => {
          activeConversationId.value = meta.conversationId
          assistantMsg.citations = meta.citations
          assistantMsg.model = meta.model
          assistantMsg.modelMode = meta.modelMode
          if (meta.degradedRag && meta.degradedRagMessage) degradedNotice.value = meta.degradedRagMessage
          scrollToBottom()
        },
        onDelta: (chunk) => {
          assistantMsg.content += chunk
          scrollToBottom()
        },
        onDone: (done) => {
          activeConversationId.value = done.conversationId
          assistantMsg.id = done.messageId
          assistantMsg.streaming = false
          assistantMsg.model = done.model
          assistantMsg.modelMode = done.modelMode
        },
        onError: (msg) => { streamErr = msg },
      },
    )
    if (streamErr) throw new Error(streamErr)
    assistantMsg.streaming = false
    if (!assistantMsg.content) assistantMsg.content = '（无回复内容）'
    void loadAll()
  } catch (err) {
    assistantMsg.streaming = false
    if (!assistantMsg.content) messages.value = messages.value.filter((m) => m.id !== aid)
    if (err instanceof DOMException && err.name === 'AbortError') {
      toast.show('已停止生成')
    } else {
      error.value = err instanceof Error ? err.message : describeError(err)
    }
  } finally {
    sending.value = false
    abortCtrl = null
  }
}

onMounted(async () => {
  await loadAll()
  if (typeof route.query.conversationId === 'string') {
    await selectConversation(route.query.conversationId)
  } else if (typeof route.query.q === 'string' && route.query.q.trim()) {
    inputText.value = route.query.q.trim()
  }
})
</script>

<template>
  <ContentLayout variant="home">
    <PageHeader title="USTIL AI 助手" subtitle="基于站内知识库的智能问答工作台，支持引用溯源与双模型切换。">
      <template #actions>
        <span class="badge badge-clay">{{ modeBadgeText }}</span>
        <button class="btn btn-secondary btn-sm" type="button" @click="startNew">新建对话</button>
        <RouterLink class="btn btn-ghost btn-sm" :to="{ name: 'settings', query: { tab: 'ai' } }">
          AI 设置
        </RouterLink>
      </template>
    </PageHeader>

    <div class="ai-workspace">
      <div class="ai-controls-row">
        <label class="rag-check">
          <input v-model="useRag" type="checkbox" :disabled="sending">
          <span>启用站内知识库 RAG 检索</span>
        </label>
        <select v-model="modelModeOverride" class="select-sm" aria-label="模型模式" :disabled="sending">
          <option value="">默认模式（{{ quota?.preferredMode === 'personal' ? '个人 BYOK' : '通用模型' }}）</option>
          <option value="general">通用限额模型（剩 {{ quota ? Math.max(0, quota.dailyCallLimit - quota.dailyCallUsed) : '—' }} 次）</option>
          <option value="personal" :disabled="!quota?.personalEnabled">个人 BYOK（不扣通用额度）</option>
        </select>
      </div>

      <div v-if="degradedNotice" class="ws-banner ws-banner--warn">{{ degradedNotice }}</div>
      <div v-if="error" class="ws-banner ws-banner--err">{{ error }}</div>

      <section ref="messageListRef" class="ws-messages">
        <div v-if="messages.length === 0" class="ws-empty">
          <EmptyState title="开始新的站内知识问答" hint="可查询社区文章、公告、讨论、资料与作业信息，回答将附带可点击的站内引用卡片。" />
          <div class="ws-prompts">
            <button v-for="q in QUICK_PROMPTS" :key="q" class="btn btn-secondary btn-sm" type="button" @click="send(q)">
              {{ q }}
            </button>
          </div>
        </div>

        <article v-for="msg in messages" :key="msg.id" class="ws-msg" :class="`ws-msg--${msg.role}`">
          <div class="ws-role">{{ msg.role === 'user' ? '你' : (msg.model ? `AI · ${msg.modelMode === 'personal' ? '个人 BYOK' : '通用'} · ${msg.model}` : 'USTIL AI 助手') }}</div>
          <div class="ws-body">
            <p v-if="msg.role === 'user'" class="ws-user-text">{{ msg.content }}</p>
            <template v-else>
              <MarkdownBody v-if="msg.content" :content="msg.content" />
              <span v-else-if="msg.streaming" class="ws-typing">思考并检索站内知识库中…</span>
            </template>
          </div>
          <div v-if="msg.citations.length > 0" class="ws-cites">
            <span class="ws-cites-title">站内引用</span>
            <div class="ws-cites-grid">
              <RouterLink v-for="c in msg.citations" :key="`${msg.id}-${c.index}`" class="ws-cite-card" :to="c.urlPath">
                <span class="mono">[{{ c.index }}]</span>
                <strong>{{ c.title }}</strong>
                <small>{{ c.sourceType }}</small>
              </RouterLink>
            </div>
          </div>
        </article>
      </section>

      <footer class="ws-composer">
        <textarea
          v-model="inputText"
          rows="3"
          maxlength="4000"
          placeholder="输入你的问题…（Enter 发送，Shift+Enter 换行）"
          aria-label="输入 AI 问题"
          :disabled="sending"
          @keydown.enter.exact.prevent="send()"
        />
        <div class="ws-composer-foot">
          <span class="hint">回答由 AI 生成，请结合引用原文核实关键信息</span>
          <div class="ws-composer-btns">
            <button v-if="sending" class="btn btn-secondary btn-sm" type="button" @click="abortCtrl?.abort()">停止生成</button>
            <button v-else class="btn btn-clay btn-sm" type="button" :disabled="!inputText.trim()" @click="send()">发送</button>
          </div>
        </div>
      </footer>
    </div>

    <template #aside>
      <section class="rail-box">
        <header class="rail-box-head">
          <h2>会话历史</h2>
          <button v-if="conversations.length > 0" class="rail-link" type="button" @click="clearAll">清空</button>
        </header>
        <p v-if="conversations.length === 0" class="rail-empty">暂无历史会话</p>
        <ul v-else class="rail-convs">
          <li v-for="c in conversations" :key="c.id" :class="{ active: activeConversationId === c.id }">
            <button class="rc-btn" type="button" @click="selectConversation(c.id)">
              <span class="rc-title">{{ c.title }}</span>
              <small>{{ c.messageCount }} 条</small>
            </button>
            <button class="rc-del" type="button" aria-label="删除会话" @click="removeConv(c.id)">×</button>
          </li>
        </ul>
      </section>

      <section v-if="quota" class="rail-box">
        <header class="rail-box-head">
          <h2>今日配额</h2>
          <RouterLink class="rail-link" :to="{ name: 'settings', query: { tab: 'ai' } }">设置 →</RouterLink>
        </header>
        <dl class="quota-dl">
          <div><dt>角色</dt><dd>{{ quota.role }}</dd></div>
          <div><dt>通用次数</dt><dd class="mono">{{ quota.dailyCallUsed }} / {{ quota.dailyCallLimit }}</dd></div>
          <div><dt>通用 Token</dt><dd class="mono">{{ quota.dailyTokenUsed }} / {{ quota.dailyTokenLimit }}</dd></div>
          <div><dt>个人 BYOK</dt><dd>{{ quota.personalEnabled ? (quota.personalModel ?? '已启用') : '未配置' }}</dd></div>
        </dl>
      </section>
    </template>
  </ContentLayout>
</template>

<style scoped>
.ai-workspace {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: 1.25rem;
}

.ai-controls-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding-bottom: 0.85rem;
  border-bottom: var(--bw-sm) solid var(--border);
}

.rag-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  cursor: pointer;
}

.ws-banner {
  padding: 0.65rem 0.95rem;
  border-radius: var(--br-8);
  font-size: var(--fs-small);
}

.ws-banner--warn {
  background: var(--tint-clay-bg);
  border: var(--bw-sm) solid var(--tint-clay-bd);
  color: var(--clay-dark);
}

.ws-banner--err {
  background: var(--tint-error-bg);
  border: var(--bw-sm) solid var(--tint-error-bd);
  color: var(--error);
}

.ws-messages {
  min-height: 24rem;
  max-height: 62vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-right: 0.25rem;
}

.ws-empty {
  margin: auto 0;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ws-prompts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.55rem;
}

.ws-msg {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.ws-msg--user {
  align-self: flex-end;
  max-width: 85%;
}

.ws-role {
  font-size: 0.74rem;
  color: var(--ink-faint);
}

.ws-msg--user .ws-role {
  text-align: right;
}

.ws-user-text {
  padding: 0.65rem 1rem;
  border-radius: var(--br-12);
  background: var(--chat-user-bg);
  color: var(--chat-user-fg);
  border: var(--bw-sm) solid var(--chat-user-bd);
  font-size: var(--fs-meta);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ws-msg--assistant .ws-body {
  padding: 0.9rem 1.1rem;
  border-radius: var(--br-12);
  background: var(--surface-subtle);
  border: var(--bw-sm) solid var(--border);
  color: var(--text-primary);
  font-size: var(--fs-meta);
}

.ws-typing {
  color: var(--ink-faint);
}

.ws-cites {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: 0.25rem;
}

.ws-cites-title {
  font-size: 0.74rem;
  color: var(--ink-faint);
  font-weight: var(--fw-semibold);
}

.ws-cites-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.ws-cite-card {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.7rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  font-size: var(--fs-small);
}

.ws-cite-card:hover {
  border-color: var(--clay);
  color: var(--clay-dark);
}

.ws-composer {
  border-top: var(--bw-sm) solid var(--border);
  padding-top: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.ws-composer textarea {
  width: 100%;
  resize: vertical;
  padding: 0.7rem 0.9rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--input-border);
  background: var(--input-bg);
  color: var(--text-primary);
  font: inherit;
}

.ws-composer textarea:focus {
  outline: none;
  border-color: var(--clay);
  box-shadow: 0 0 0 3px var(--ring-focus);
}

.ws-composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.ws-composer-foot .hint {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

/* 右侧栏 */
.rail-box {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: 1.1rem 1.15rem;
}

.rail-box-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.rail-box-head h2 {
  font-family: var(--font-sans);
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
}

.rail-link {
  font-size: var(--fs-small);
  color: var(--clay-dark);
}

.rail-empty {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.rail-convs {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-height: 18rem;
  overflow-y: auto;
}

.rail-convs li {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  border-radius: var(--br-8);
  padding: 0.15rem 0.3rem;
}

.rail-convs li.active {
  background: var(--tint-clay-bg);
}

.rc-btn {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  padding: 0.35rem 0.4rem;
  text-align: left;
  font-size: var(--fs-small);
  color: var(--ink);
}

.rc-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rc-btn small {
  color: var(--ink-faint);
  flex: none;
}

.rc-del {
  color: var(--ink-faint);
  padding: 0.2rem 0.45rem;
}

.rc-del:hover {
  color: var(--error);
}

.quota-dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  font-size: var(--fs-small);
}

.quota-dl div {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
}

.quota-dl dt {
  color: var(--ink-faint);
}

.quota-dl dd {
  margin: 0;
  color: var(--ink);
}

@media (max-width: 820px) {
  .ws-composer textarea {
    font-size: 16px;
  }
}
</style>
