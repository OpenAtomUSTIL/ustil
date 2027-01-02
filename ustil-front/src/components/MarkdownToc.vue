<script setup lang="ts">
/* 详情页自动目录 TOC（基于 h2/h3，滚动高亮当前章节，点击平滑定位） */

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { TocHeading } from '@/utils/toc'

const props = defineProps<{
  headings: TocHeading[]
}>()

const activeId = ref('')

function scrollToHeading(id: string): void {
  const target = document.getElementById(id)
  if (!target) return
  activeId.value = id
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

function updateActiveHeading(): void {
  if (props.headings.length === 0) return
  const offset = 110
  let current = props.headings[0].id
  for (const item of props.headings) {
    const el = document.getElementById(item.id)
    if (!el) continue
    if (el.getBoundingClientRect().top <= offset) {
      current = item.id
    } else {
      break
    }
  }
  activeId.value = current
}

onMounted(() => {
  updateActiveHeading()
  window.addEventListener('scroll', updateActiveHeading, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', updateActiveHeading)
})

watch(
  () => props.headings,
  (next) => {
    activeId.value = next[0]?.id ?? ''
  },
  { immediate: true },
)
</script>

<template>
  <nav v-if="headings.length > 0" class="md-toc" aria-label="文章目录">
    <ol class="toc-list">
      <li v-for="item in headings" :key="item.id" :class="`toc-lv${item.level}`">
        <button
          class="toc-link"
          :class="{ active: activeId === item.id }"
          type="button"
          @click="scrollToHeading(item.id)"
        >
          {{ item.text }}
        </button>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.toc-lv3 {
  padding-left: 0.85rem;
}

.toc-link {
  display: block;
  width: 100%;
  text-align: left;
  padding: 0.3rem 0.55rem;
  border-left: 2px solid transparent;
  border-radius: 0 var(--br-6) var(--br-6) 0;
  font-size: var(--fs-small);
  color: var(--ink-muted);
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color var(--t-fast) var(--ease), background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
}

.toc-link:hover {
  color: var(--ink);
  background: var(--bg-sunken);
}

.toc-link.active {
  color: var(--clay-dark);
  font-weight: var(--fw-semibold);
  border-left-color: var(--clay);
  background: var(--tint-clay-bg);
}
</style>
