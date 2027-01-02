<script setup lang="ts">
/* AI 助手对话抽屉（右侧滑出，z-index: 75，仅 MEMBER+ 挂载，VISITOR 完全不可见） */

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { describeError } from '@/api/error'
import { aiApi } from '@/api/request'
import type {
  AiCitation,
  AiConversationSummary,
  AiMessageItem,
  AiModelMode,
  AiQuotaSnapshot,
} from '@/api/types'
import { useAiAssistantStore } from '@/stores/aiAssistant'
import { useToastStore } from '@/stores/toast'
import MarkdownBody from '@/components/MarkdownBody.vue'

interface DisplayMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations: AiCitation[]
  streaming?: boolean
  model?: string | null
  modelMode?: AiModelMode | null
}

const router = useRouter()
const aiStore = useAiAssistantStore()
const toast = useToastStore()

const quota = ref<AiQuotaSnapshot | null>(null)
const quotaLoading = ref(false)
const conversations = ref<AiConversationSummary[]>([])
const activeConversationId = ref<string | null>(null)
const messages = ref<DisplayMessage[]>([])
const inputText = ref('')
const useRag = ref(true)
const modelModeOverride = ref<AiModelMode | ''>('')
const currentContext = ref<{ type: 'ARTICLE' | 'ISSUE' | 'ASSIGNMENT' | 'ANNOUNCEMENT' | 'RESOURCE'; id: string; title: string } | null>(null)
const sending = ref(false)
const error = ref('')
const degradedNotice = ref('')
const showHistory = ref(false)
const messageListRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLTextAreaElement | null>(null)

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
  return `通用模型 · 今日剩余 ${left}/${quota.value.dailyCallLimit} 次`
})

const QUICK_PROMPTS = ['社区里有哪些热门技术文章？', '最近有什么开放中的作业？', '介绍一下 USTIL 社区']

function scrollToBottom(): void {
  void nextTick(() => {
    if (messageListRef.value) {
      messageListRef.value.scrollTop = messageListRef.value.scrollHeight
    }
  })
}

async function loadQuotaAndHistory(): Promise<void> {
  quotaLoading.value = true
  try {
    const [q, convs] = await Promise.all([
      aiApi.quota(),
      aiApi.conversations({ page: 1, pageSize: 30 }),
    ])
    quota.value = q
    conversations.value = convs.items
  } catch (err) {
    error.value = describeError(err)
  } finally {
    quotaLoading.value = false
  }
}

async function openConversation(id: string): Promise<void> {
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
    showHistory.value = false
    scrollToBottom()
  } catch (err) {
    error.value = describeError(err)
  }
}

function startNewConversation(): void {
  if (sending.value) return
  activeConversationId.value = null
  messages.value = []
  error.value = ''
  degradedNotice.value = ''
  currentContext.value = null
  showHistory.value = false
  void nextTick(() => inputRef.value?.focus())
}

async function deleteConversationItem(id: string): Promise<void> {
  try {
    await aiApi.deleteConversation(id)
    conversations.value = conversations.value.filter((c) => c.id !== id)
    if (activeConversationId.value === id) {
      startNewConversation()
    }
    quota.value = await aiApi.quota()
    toast.show('已删除该会话（用量记录保留）')
  } catch (err) {
    toast.show(describeError(err))
  }
}

async function clearAllHistory(): Promise<void> {
  try {
    await aiApi.clearConversations()
    conversations.value = []
    startNewConversation()
    quota.value = await aiApi.quota()
    toast.show('已清空全部对话历史（用量记录保留）')
  } catch (err) {
    toast.show(describeError(err))
  }
}

async function sendMessage(preset?: string): Promise<void> {
  const text = (preset ?? inputText.value).trim()
  if (!text || sending.value) return
  error.value = ''
  degradedNotice.value = ''
  inputText.value = ''

  const userMsg: DisplayMessage = {
    id: `local-u-${Date.now()}`,
    role: 'user',
    content: text,
    citations: [],
  }
  const assistantMsgId = `local-a-${Date.now()}`
  const assistantMsg: DisplayMessage = {
    id: assistantMsgId,
    role: 'assistant',
    content: '',
    citations: [],
    streaming: true,
  }
  messages.value.push(userMsg, assistantMsg)
  sending.value = true
  scrollToBottom()

  abortCtrl = new AbortController()

  try {
    let streamErr: string | null = null
    await aiApi.streamChat(
      {
        conversationId: activeConversationId.value ?? undefined,
        message: text,
        useRag: useRag.value,
        modelMode: effectiveMode.value,
        sourceContext: currentContext.value
          ? { type: currentContext.value.type, id: currentContext.value.id }
          : undefined,
      },
      {
        signal: abortCtrl.signal,
        onMeta: (meta) => {
          activeConversationId.value = meta.conversationId
          assistantMsg.citations = meta.citations
          assistantMsg.model = meta.model
          assistantMsg.modelMode = meta.modelMode
          if (meta.degradedRag && meta.degradedRagMessage) {
            degradedNotice.value = meta.degradedRagMessage
          }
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
        onError: (msg) => {
          streamErr = msg
        },
      },
    )

    if (streamErr) {
      throw new Error(streamErr)
    }

    assistantMsg.streaming = false
    if (!assistantMsg.content) {
      assistantMsg.content = '（无回复内容）'
    }
    // 刷新配额与会话列表
    void loadQuotaAndHistory()
  } catch (err) {
    assistantMsg.streaming = false
    if (!assistantMsg.content) {
      messages.value = messages.value.filter((m) => m.id !== assistantMsgId)
    }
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

function stopStreaming(): void {
  abortCtrl?.abort()
}

function goFullPage(): void {
  const cid = activeConversationId.value
  aiStore.closePanel()
  void router.push({ name: 'ai-assistant', query: cid ? { conversationId: cid } : {} })
}

function goAiSettings(): void {
  aiStore.closePanel()
  void router.push({ name: 'settings', query: { tab: 'ai' } })
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && aiStore.panelOpen) {
    aiStore.closePanel()
  }
}

watch(
  () => aiStore.panelOpen,
  async (isOpen) => {
    if (isOpen) {
      window.addEventListener('keydown', onKeydown)
      await loadQuotaAndHistory()
      const intent = aiStore.consumeIntent()
      if (intent.context) currentContext.value = intent.context
      if (intent.conversationId) {
        await openConversation(intent.conversationId)
      } else if (intent.prompt) {
        inputText.value = intent.prompt
      }
      void nextTick(() => {
        inputRef.value?.focus()
        scrollToBottom()
      })
    } else {
      window.removeEventListener('keydown', onKeydown)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  abortCtrl?.abort()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="ai-drawer">
      <div v-if="aiStore.panelOpen" class="ai-overlay" role="presentation" @click.self="aiStore.closePanel()">
        <aside class="ai-drawer" role="dialog" aria-modal="true" aria-label="USTIL AI 助手">
          <!-- 顶栏：标题、模型徽章、操作按钮 -->
          <header class="aid-head">
            <div class="aid-title-wrap">
              <div class="aid-title-row">
                <h2 class="aid-title">AI 助手</h2>
                <span class="badge badge-clay aid-mode-badge">{{ modeBadgeText }}</span>
              </div>
              <div class="aid-controls">
                <label class="aid-rag-toggle">
                  <input v-model="useRag" type="checkbox" :disabled="sending">
                  <span>知识库 RAG</span>
                </label>
                <select v-model="modelModeOverride" class="select-sm aid-mode-select" aria-label="切换模型模式" :disabled="sending">
                  <option value="">默认（{{ quota?.preferredMode === 'personal' ? '个人 BYOK' : '通用模型' }}）</option>
                  <option value="general">通用限额模型（剩 {{ quota ? Math.max(0, quota.dailyCallLimit - quota.dailyCallUsed) : '—' }} 次）</option>
                  <option value="personal" :disabled="!quota?.personalEnabled">个人 BYOK（不扣通用额度）</option>
                </select>
              </div>
            </div>

            <div class="aid-actions">
              <button
                class="btn btn-ghost btn-sm"
                type="button"
                :aria-pressed="showHistory"
                @click="showHistory = !showHistory"
              >
                历史（{{ conversations.length }}）
              </button>
              <button class="btn btn-ghost btn-sm" type="button" @click="startNewConversation">
                新对话
              </button>
              <button class="btn btn-ghost btn-sm" type="button" title="切换为全宽独立页" @click="goFullPage">
                全页
              </button>
              <button class="aid-close" type="button" aria-label="关闭 AI 助手" @click="aiStore.closePanel()">✕</button>
            </div>
          </header>

          <!-- 历史会话抽屉条 -->
          <div v-if="showHistory" class="aid-history">
            <div class="aid-history-head">
              <span>最近会话</span>
              <button v-if="conversations.length > 0" class="btn btn-ghost btn-sm" type="button" @click="clearAllHistory">
                清空全部
              </button>
            </div>
            <p v-if="conversations.length === 0" class="aid-empty-hint">暂无历史对话</p>
            <ul v-else class="aid-conv-list">
              <li v-for="c in conversations" :key="c.id" :class="{ active: activeConversationId === c.id }">
                <button class="aid-conv-btn" type="button" @click="openConversation(c.id)">
                  <span class="aid-conv-title">{{ c.title }}</span>
                  <small>{{ c.messageCount }} 条</small>
                </button>
                <button class="aid-conv-del" type="button" aria-label="删除会话" @click="deleteConversationItem(c.id)">×</button>
              </li>
            </ul>
          </div>

          <!-- 上下文标签条 -->
          <div v-if="currentContext" class="aid-ctx-bar">
            <span>正在基于内容提问：<strong>{{ currentContext.title }}</strong></span>
            <button class="aid-ctx-clear" type="button" @click="currentContext = null">取消关联</button>
          </div>

          <!-- 降级与错误提示 -->
          <div v-if="degradedNotice" class="aid-banner aid-banner--warn">{{ degradedNotice }}</div>
          <div v-if="error" class="aid-banner aid-banner--err">
            <span>{{ error }}</span>
            <button class="btn btn-ghost btn-sm" type="button" @click="goAiSettings">前往 AI 设置</button>
          </div>

          <!-- 对话消息列表 -->
          <div ref="messageListRef" class="aid-messages">
            <div v-if="messages.length === 0" class="aid-welcome">
              <h3>有什么可以帮你？</h3>
              <p>基于 USTIL 站内知识库检索回答，并附可点击的站内引用链接。</p>
              <div class="aid-prompts">
                <button
                  v-for="q in QUICK_PROMPTS"
                  :key="q"
                  class="aid-prompt-chip"
                  type="button"
                  @click="sendMessage(q)"
                >
                  {{ q }}
                </button>
              </div>
              <div v-if="quota && !quota.generalConfigured && !quota.personalEnabled" class="aid-setup-tip">
                <p>站点通用模型尚未配置，建议在设置中填入个人模型 API（BYOK）。</p>
                <button class="btn btn-secondary btn-sm" type="button" @click="goAiSettings">配置个人模型 API</button>
              </div>
            </div>

            <div
              v-for="msg in messages"
              :key="msg.id"
              class="aid-msg"
              :class="`aid-msg--${msg.role}`"
            >
              <div class="aid-msg-role">
                {{ msg.role === 'user' ? '你' : (msg.model ? `AI · ${msg.modelMode === 'personal' ? '个人 BYOK' : '通用'} · ${msg.model}` : 'USTIL AI 助手') }}
              </div>
              <div class="aid-msg-body">
                <template v-if="msg.role === 'user'">
                  <p class="aid-user-text">{{ msg.content }}</p>
                </template>
                <template v-else>
                  <MarkdownBody v-if="msg.content" :content="msg.content" />
                  <span v-else-if="msg.streaming" class="aid-typing">思考并检索中…</span>
                </template>
              </div>

              <!-- 可点击站内引用卡片 -->
              <div v-if="msg.citations.length > 0" class="aid-citations">
                <div class="aid-cite-label">站内引用</div>
                <div class="aid-cite-grid">
                  <RouterLink
                    v-for="c in msg.citations"
                    :key="`${msg.id}-${c.index}`"
                    class="aid-cite-card"
                    :to="c.urlPath"
                    @click="aiStore.closePanel()"
                  >
                    <span class="aid-cite-idx">[{{ c.index }}]</span>
                    <span class="aid-cite-title">{{ c.title }}</span>
                    <small class="aid-cite-type">{{ c.sourceType }}</small>
                  </RouterLink>
                </div>
              </div>
            </div>
          </div>

          <!-- 底部输入区 -->
          <footer class="aid-composer">
            <textarea
              ref="inputRef"
              v-model="inputText"
              rows="2"
              maxlength="4000"
              placeholder="向 USTIL AI 助手提问…（Enter 发送，Shift+Enter 换行）"
              aria-label="输入 AI 问题"
              :disabled="sending"
              @keydown.enter.exact.prevent="sendMessage()"
            />
            <div class="aid-composer-foot">
              <button class="aid-settings-link" type="button" :disabled="quotaLoading" @click="goAiSettings">
                设置与用量 →
              </button>
              <div class="aid-composer-btns">
                <button v-if="sending" class="btn btn-secondary btn-sm" type="button" @click="stopStreaming">
                  停止生成
                </button>
                <button
                  v-else
                  class="btn btn-clay btn-sm"
                  type="button"
                  :disabled="!inputText.trim()"
                  @click="sendMessage()"
                >
                  发送
                </button>
              </div>
            </div>
          </footer>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ai-overlay {
  position: fixed;
  inset: 0;
  z-index: 75;
  background: var(--overlay-dim);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  justify-content: flex-end;
}

.ai-drawer {
  width: min(100%, 34rem);
  height: 100dvh;
  background: var(--modal-bg);
  color: var(--text-primary);
  border-left: var(--bw-sm) solid var(--border);
  box-shadow: var(--shadow-modal);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  display: flex;
  flex-direction: column;
}

:root[data-theme='dark'] .ai-drawer {
  border-left-color: var(--border-strong);
}

.ai-drawer-enter-active,
.ai-drawer-leave-active {
  transition: opacity var(--t-fast) var(--ease);
}

.ai-drawer-enter-from,
.ai-drawer-leave-to {
  opacity: 0;
}

.aid-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.95rem 1.15rem;
  border-bottom: var(--bw-sm) solid var(--border);
  flex: none;
}

.aid-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.aid-title-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.aid-title {
  font-family: var(--font-sans);
  font-size: 1.1rem;
  font-weight: var(--fw-semibold);
}

.aid-mode-badge {
  font-size: 0.72rem;
}

.aid-controls {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.aid-rag-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: var(--fs-small);
  color: var(--ink-muted);
  cursor: pointer;
}

.aid-mode-select {
  font-size: var(--fs-small);
}

.aid-actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex: none;
}

.aid-close {
  width: 1.9rem;
  height: 1.9rem;
  border-radius: var(--br-8);
  color: var(--ink-muted);
}

.aid-close:hover {
  background: var(--bg-sunken);
  color: var(--ink);
}

.aid-history {
  padding: 0.75rem 1.15rem;
  border-bottom: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  max-height: 14rem;
  overflow-y: auto;
  flex: none;
}

.aid-history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--ink-muted);
  margin-bottom: 0.45rem;
}

.aid-empty-hint {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.aid-conv-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.aid-conv-list li {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  border-radius: var(--br-8);
  padding: 0.15rem 0.35rem;
}

.aid-conv-list li.active {
  background: var(--tint-clay-bg);
}

.aid-conv-btn {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0.45rem;
  font-size: var(--fs-small);
  text-align: left;
  color: var(--ink);
}

.aid-conv-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.aid-conv-del {
  color: var(--ink-faint);
  padding: 0.2rem 0.45rem;
  border-radius: var(--br-6);
}

.aid-conv-del:hover {
  color: var(--error);
}

.aid-ctx-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 1.15rem;
  background: var(--tint-sky-bg);
  border-bottom: var(--bw-sm) solid var(--tint-sky-bd);
  font-size: var(--fs-small);
  color: var(--ink);
}

.aid-ctx-clear {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  text-decoration: underline;
  flex: none;
}

.aid-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.6rem 1.15rem;
  font-size: var(--fs-small);
  flex: none;
}

.aid-banner--warn {
  background: var(--tint-clay-bg);
  color: var(--clay-dark);
  border-bottom: var(--bw-sm) solid var(--tint-clay-bd);
}

.aid-banner--err {
  background: var(--tint-error-bg);
  color: var(--error);
  border-bottom: var(--bw-sm) solid var(--tint-error-bd);
}

.aid-messages {
  flex: 1;
  overflow-y: auto;
  padding: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.aid-welcome {
  margin: auto 0;
  text-align: center;
  padding: 1.5rem 0.75rem;
}

.aid-welcome h3 {
  font-size: 1.25rem;
  margin-bottom: 0.45rem;
}

.aid-welcome p {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}

.aid-prompts {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 1.15rem;
}

.aid-prompt-chip {
  padding: 0.6rem 0.9rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  color: var(--ink);
  font-size: var(--fs-meta);
  text-align: left;
}

.aid-prompt-chip:hover {
  border-color: var(--clay);
}

.aid-setup-tip {
  margin-top: 1.25rem;
  padding: 0.85rem 1rem;
  border-radius: var(--br-12);
  background: var(--tint-clay-bg);
  border: var(--bw-sm) solid var(--tint-clay-bd);
}

.aid-setup-tip p {
  margin-bottom: 0.6rem;
  color: var(--ink);
}

.aid-msg {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-width: 100%;
}

.aid-msg--user {
  align-self: flex-end;
  max-width: 88%;
}

.aid-msg--assistant {
  align-self: stretch;
}

.aid-msg-role {
  font-size: 0.72rem;
  color: var(--ink-faint);
}

.aid-msg--user .aid-msg-role {
  text-align: right;
}

.aid-user-text {
  padding: 0.65rem 0.95rem;
  border-radius: var(--br-12);
  background: var(--chat-user-bg);
  color: var(--chat-user-fg);
  border: var(--bw-sm) solid var(--chat-user-bd);
  font-size: var(--fs-meta);
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.aid-msg--assistant .aid-msg-body {
  padding: 0.85rem 1rem;
  border-radius: var(--br-12);
  background: var(--surface-subtle);
  border: var(--bw-sm) solid var(--border);
  color: var(--text-primary);
  font-size: var(--fs-meta);
}

.aid-typing {
  color: var(--ink-faint);
  font-size: var(--fs-small);
}

.aid-citations {
  margin-top: 0.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.aid-cite-label {
  font-size: 0.72rem;
  font-weight: var(--fw-semibold);
  color: var(--ink-faint);
}

.aid-cite-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.aid-cite-card {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.65rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  font-size: var(--fs-small);
  color: var(--ink);
  transition: border-color var(--t-fast) var(--ease);
}

.aid-cite-card:hover {
  border-color: var(--clay);
  color: var(--clay-dark);
}

.aid-cite-idx {
  font-family: var(--font-mono);
  color: var(--clay-dark);
  font-weight: var(--fw-semibold);
}

.aid-cite-type {
  font-size: 0.68rem;
  color: var(--ink-faint);
}

.aid-composer {
  flex: none;
  padding: 0.85rem 1.15rem calc(0.85rem + env(safe-area-inset-bottom, 0px));
  border-top: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.aid-composer textarea {
  width: 100%;
  resize: none;
  padding: 0.65rem 0.85rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--input-border);
  background: var(--input-bg);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--fs-meta);
  line-height: 1.55;
}

.aid-composer textarea:focus {
  outline: none;
  border-color: var(--clay);
  box-shadow: 0 0 0 3px var(--ring-focus);
}

.aid-composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.aid-settings-link {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.aid-settings-link:hover {
  color: var(--clay-dark);
}

@media (max-width: 480px) {
  .ai-drawer {
    width: 100%;
    border-left: 0;
  }

  .aid-composer textarea {
    font-size: 16px;
  }
}
</style>
