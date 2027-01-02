<script setup lang="ts">
/* AI 助手快捷卡（仅 MEMBER+ 显示，VISITOR 完全隐藏；v13.0 阶段一挂载点，阶段三接入问答抽屉） */

import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useAiAssistantStore, type AiSourceContext } from '@/stores/aiAssistant'

const props = withDefaults(
  defineProps<{
    /** 卡片标题（默认「AI 助手」） */
    title?: string
    /** 提示文案 */
    description?: string
    /** 快捷建议问题列表 */
    suggestions?: string[]
    /** 详情页传入的当前内容上下文 */
    sourceContext?: AiSourceContext | null
  }>(),
  {
    title: 'AI 站内助手',
    description: '基于社区知识库快速答疑、总结长文与梳理作业要点。',
    suggestions: () => ['社区里有哪些热门技术文章？', '最近有什么开放中的作业？'],
    sourceContext: null,
  },
)

const auth = useAuthStore()
const aiAssistant = useAiAssistantStore()

const visible = computed(() => auth.canUseAi)

function trigger(prompt: string): void {
  if (!visible.value) return
  aiAssistant.openPanel({ prompt, context: props.sourceContext })
}
</script>

<template>
  <section v-if="visible" class="ai-quick-card" aria-label="AI 助手">
    <header class="ai-qc-head">
      <span class="ai-qc-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18l-1.8-5.4L4.5 10.8 10.2 9 12 3.5Z" />
        </svg>
      </span>
      <div class="ai-qc-title-wrap">
        <h2 class="ai-qc-title">{{ title }}</h2>
        <span class="badge badge-soon ai-qc-stage">知识库联动</span>
      </div>
    </header>

    <p class="ai-qc-desc">{{ description }}</p>

    <div v-if="suggestions.length > 0" class="ai-qc-chips">
      <button
        v-for="(prompt, idx) in suggestions"
        :key="idx"
        class="ai-qc-chip"
        type="button"
        @click="trigger(prompt)"
      >
        {{ prompt }}
      </button>
    </div>

    <button
      v-if="sourceContext"
      class="btn btn-secondary btn-sm ai-qc-btn"
      type="button"
      @click="trigger(`请总结这篇《${sourceContext.title}》的核心要点`)"
    >
      AI 总结本文
    </button>
  </section>
</template>

<style scoped>
.ai-quick-card {
  background: var(--surface);
  border: var(--bw-sm) solid var(--accent-soft-border);
  border-radius: var(--br-16);
  padding: 1.1rem 1.15rem;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 0.72rem;
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease);
}

.ai-qc-head {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.ai-qc-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.9rem;
  height: 1.9rem;
  border-radius: var(--br-8);
  background: var(--accent-soft);
  color: var(--accent-strong);
  border: var(--bw-sm) solid var(--accent-soft-border);
  flex: none;
}

.ai-qc-badge svg {
  width: 1.05rem;
  height: 1.05rem;
}

.ai-qc-title-wrap {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  flex-wrap: wrap;
}

.ai-qc-title {
  font-family: var(--font-sans);
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
}

.ai-qc-stage {
  font-size: 0.68rem;
  padding: 0.08rem 0.45rem;
}

.ai-qc-desc {
  font-size: var(--fs-small);
  color: var(--text-muted);
  line-height: 1.6;
}

.ai-qc-chips {
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.ai-qc-chip {
  text-align: left;
  padding: 0.5rem 0.72rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: var(--input-bg);
  color: var(--text-primary);
  font-size: var(--fs-small);
  line-height: 1.45;
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease), color var(--t-theme) var(--ease);
}

.ai-qc-chip:hover {
  background: var(--surface-hover);
  border-color: var(--accent);
  color: var(--accent-strong);
}

.ai-qc-btn {
  align-self: flex-start;
}
</style>
