/* AI 助手全局挂载点状态（v13.0 阶段三：控制右侧滑出抽屉开关、待带入问题与内容上下文） */

import { defineStore } from 'pinia'
import { ref } from 'vue'

export type AiSourceContext = {
  type: 'ARTICLE' | 'ISSUE' | 'ASSIGNMENT' | 'ANNOUNCEMENT' | 'RESOURCE'
  id: string
  title: string
}

export const useAiAssistantStore = defineStore('aiAssistant', () => {
  /** 抽屉开关：由悬浮导航面板「AI 助手」入口、详情页 AI 快捷卡、首页 AI 快捷框唤起 */
  const panelOpen = ref(false)
  /** 待带入的快捷提问或当前内容上下文 */
  const draftPrompt = ref('')
  const sourceContext = ref<AiSourceContext | null>(null)
  /** 待加载的历史会话 ID */
  const targetConversationId = ref<string | null>(null)

  function setIntent(prompt: string, context: AiSourceContext | null = null): void {
    draftPrompt.value = prompt
    sourceContext.value = context
  }

  function openPanel(options: {
    prompt?: string
    context?: AiSourceContext | null
    conversationId?: string | null
  } = {}): void {
    if (options.prompt !== undefined) draftPrompt.value = options.prompt
    if (options.context !== undefined) sourceContext.value = options.context
    if (options.conversationId !== undefined) targetConversationId.value = options.conversationId
    panelOpen.value = true
  }

  function closePanel(): void {
    panelOpen.value = false
  }

  function consumeIntent(): { prompt: string; context: AiSourceContext | null; conversationId: string | null } {
    const snapshot = {
      prompt: draftPrompt.value,
      context: sourceContext.value,
      conversationId: targetConversationId.value,
    }
    draftPrompt.value = ''
    sourceContext.value = null
    targetConversationId.value = null
    return snapshot
  }

  function clearIntent(): void {
    draftPrompt.value = ''
    sourceContext.value = null
    targetConversationId.value = null
    panelOpen.value = false
  }

  return {
    panelOpen,
    draftPrompt,
    sourceContext,
    targetConversationId,
    setIntent,
    openPanel,
    closePanel,
    consumeIntent,
    clearIntent,
  }
})
