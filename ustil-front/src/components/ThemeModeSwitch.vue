<script setup lang="ts">
/* 双模式三态主题切换组件：跟随系统 / 浅色 / 深色
   - variant='segmented'：紧凑三选一胶囊（悬浮导航、管理顶栏）
   - variant='cards'：带双套色板预览卡（/settings 外观与主题） */

import { THEME_MODE_OPTIONS, resolvedTheme, setTheme, themeMode, type ThemeMode } from '@/utils/theme'

withDefaults(
  defineProps<{
    variant?: 'segmented' | 'cards'
    compact?: boolean
  }>(),
  { variant: 'segmented', compact: false },
)

function choose(mode: ThemeMode): void {
  setTheme(mode)
}
</script>

<template>
  <!-- 紧凑三选一控件 -->
  <div
    v-if="variant === 'segmented'"
    class="theme-seg"
    role="radiogroup"
    aria-label="界面主题模式"
  >
    <button
      v-for="opt in THEME_MODE_OPTIONS"
      :key="opt.value"
      class="theme-seg-btn"
      :class="{ 'is-active': themeMode === opt.value }"
      type="button"
      role="radio"
      :aria-checked="themeMode === opt.value"
      :aria-label="`${opt.label}${themeMode === opt.value ? '（当前）' : ''}`"
      :title="opt.label"
      @click="choose(opt.value)"
    >
      <svg v-if="opt.value === 'system'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
        <rect x="3" y="4.5" width="18" height="12" rx="2" />
        <path d="M9.5 20h5M12 16.5V20" />
      </svg>
      <svg v-else-if="opt.value === 'light'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M5.2 18.8l1.4-1.4M17.4 6.6l1.4-1.4" />
      </svg>
      <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
        <path d="M20.2 14.4A8.6 8.6 0 0 1 9.6 3.8a8.6 8.6 0 1 0 10.6 10.6Z" />
      </svg>
      <span v-if="!compact">{{ opt.shortLabel }}</span>
    </button>
  </div>

  <!-- 完整外观设置卡片 -->
  <div
    v-else
    class="theme-card-grid"
    role="radiogroup"
    aria-label="界面主题模式"
  >
    <button
      v-for="opt in THEME_MODE_OPTIONS"
      :key="opt.value"
      class="theme-preview-card"
      :class="{ 'is-active': themeMode === opt.value }"
      type="button"
      role="radio"
      :aria-checked="themeMode === opt.value"
      @click="choose(opt.value)"
    >
      <div class="tpc-swatch" :class="`tpc-swatch--${opt.value}`" aria-hidden="true">
        <div class="tpc-mini-bar">
          <span class="tpc-dot" />
          <span class="tpc-dot tpc-dot--dark" />
        </div>
        <div class="tpc-mini-card">
          <template v-if="opt.value === 'system'">
            <span class="tpc-half tpc-half--l" />
            <span class="tpc-half tpc-half--d" />
          </template>
          <template v-else>
            <span class="tpc-dot" />
            <span class="tpc-half" :class="opt.value === 'light' ? 'tpc-half--l' : 'tpc-half--d'" />
          </template>
        </div>
      </div>

      <div class="tpc-title-row">
        <strong>{{ opt.label }}</strong>
        <span v-if="themeMode === opt.value" class="tpc-check">当前生效</span>
      </div>
      <p class="tpc-desc">
        {{ opt.description }}
        <template v-if="opt.value === 'system'">（当前解析为{{ resolvedTheme === 'dark' ? '深色' : '浅色' }}）</template>
      </p>
    </button>
  </div>
</template>
