// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import AiQuickCard from '../AiQuickCard.vue'
import { useAuthStore } from '@/stores/auth'
import { useAiAssistantStore } from '@/stores/aiAssistant'

describe('AiQuickCard', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('未登录或 VISITOR 角色完全不渲染 AI 快捷卡', () => {
    const pinia1 = createPinia()
    setActivePinia(pinia1)
    const c1 = document.createElement('div')
    document.body.appendChild(c1)
    const app1 = createApp(AiQuickCard)
    app1.use(pinia1)
    app1.mount(c1)
    expect(c1.querySelector('.ai-quick-card')).toBeNull()
    app1.unmount()
    c1.remove()

    const pinia2 = createPinia()
    setActivePinia(pinia2)
    const auth2 = useAuthStore(pinia2)
    auth2.setUser({
      id: 'v1',
      username: 'v',
      nickname: '访客',
      avatarUrl: '',
      role: 'VISITOR',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    const c2 = document.createElement('div')
    document.body.appendChild(c2)
    const app2 = createApp(AiQuickCard)
    app2.use(pinia2)
    app2.mount(c2)
    expect(c2.querySelector('.ai-quick-card')).toBeNull()
    app2.unmount()
    c2.remove()
  })

  it('MEMBER+ 渲染快捷卡，点击建议问题唤起 AI 助手抽屉并写入上下文意图', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore(pinia)
    auth.setUser({
      id: 'm1',
      username: 'member',
      nickname: '成员',
      avatarUrl: '',
      role: 'MEMBER',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })

    const ai = useAiAssistantStore(pinia)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createApp(AiQuickCard, {
      suggestions: ['总结本文'],
      sourceContext: { type: 'ARTICLE', id: 'a1', title: '测试文章' },
    })
    app.use(pinia)
    app.mount(container)
    await nextTick()

    expect(container.textContent).toContain('AI 站内助手')
    const chip = container.querySelector('.ai-qc-chip') as HTMLButtonElement
    expect(chip).toBeTruthy()
    chip.click()
    await nextTick()

    expect(ai.panelOpen).toBe(true)
    expect(ai.draftPrompt).toBe('总结本文')
    expect(ai.sourceContext).toEqual({ type: 'ARTICLE', id: 'a1', title: '测试文章' })

    app.unmount()
    container.remove()
  })
})
