<script setup lang="ts">
/* 前台悬浮球导航（取消常驻顶栏，全部导航与操作收进可拖拽贴边悬浮球 + 紧凑浮层面板） */

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useNotificationsStore } from '@/stores/notifications'
import { useAiAssistantStore } from '@/stores/aiAssistant'
import { useToastStore } from '@/stores/toast'
import { useDraggableOrb } from '@/composables/useDraggableOrb'
import { computeNavCapabilities, getMainChannels, resolveActiveChannel, buildOrbAriaLabel } from '@/utils/nav-channels'
import { computePanelRect } from '@/utils/orb-position'
import { KEYWORD_MAX } from '@/utils/limits'
import { roleLabel } from '@/utils/format'
import { cycleTheme, resolvedTheme, themeMode } from '@/utils/theme'
import AppAvatar from '@/components/AppAvatar.vue'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const notifications = useNotificationsStore()
const aiAssistant = useAiAssistantStore()
const toast = useToastStore()

const open = ref(false)
const searchText = ref('')
const orbButtonRef = ref<HTMLButtonElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)

const caps = computed(() =>
  computeNavCapabilities({
    isLoggedIn: auth.isLoggedIn,
    role: auth.role,
  }),
)

const mainChannels = computed(() => getMainChannels(caps.value))
const activeChannel = computed(() => resolveActiveChannel(route.name, caps.value))
const unreadLabel = computed(() =>
  notifications.unreadCount > 99 ? '99+' : String(notifications.unreadCount),
)
const orbAriaLabel = computed(() =>
  buildOrbAriaLabel(open.value, activeChannel.value.label, notifications.unreadCount),
)
const themeLabel = computed(() =>
  themeMode.value === 'system' ? '跟随系统' : themeMode.value === 'dark' ? '深色模式' : '浅色模式',
)
const nickname = computed(() => auth.user?.nickname ?? '')
const avatarUrl = computed(() => auth.user?.avatarUrl ?? '')
const userId = computed(() => auth.user?.id ?? '')
const userUsername = computed(() => auth.user?.username ?? '')

const {
  coords,
  viewport,
  safeInsets,
  metrics,
  isDragging,
  isSnapping,
  isHovered,
  isFocused,
  shouldDimOnScroll,
  handlers,
  syncViewportAndClamp,
} = useDraggableOrb({
  isOpen: () => open.value,
  hasUnread: () => notifications.unreadCount > 0,
  onTap: () => {
    open.value = !open.value
    if (open.value) {
      syncViewportAndClamp()
    }
  },
})

const orbStyle = computed(() => ({
  left: `${coords.value.x}px`,
  top: `${coords.value.y}px`,
  width: `${metrics.value.size}px`,
  height: `${metrics.value.size}px`,
}))

const panelRect = computed(() =>
  computePanelRect(coords.value, viewport.value, safeInsets.value, 460),
)

const panelStyle = computed(() => ({
  left: `${panelRect.value.left}px`,
  top: `${panelRect.value.top}px`,
  width: `${panelRect.value.maxWidth}px`,
  maxHeight: `${panelRect.value.maxHeight}px`,
}))

function closePanel(restoreFocus = false): void {
  if (!open.value) return
  open.value = false
  if (restoreFocus) {
    void nextTick(() => orbButtonRef.value?.focus())
  }
}

function openAndFocusSearch(): void {
  if (!open.value) {
    open.value = true
    syncViewportAndClamp()
  }
  void nextTick(() => {
    searchInputRef.value?.focus()
    searchInputRef.value?.select()
  })
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    closePanel(true)
    return
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    openAndFocusSearch()
  }
}

async function goSearch(): Promise<void> {
  const next = searchText.value.trim()
  if (!next) return
  closePanel(false)
  await router.push({ name: 'search', query: { q: next } })
}

function openAiEntry(): void {
  closePanel(false)
  aiAssistant.openPanel()
}

async function logout(): Promise<void> {
  closePanel(false)
  await auth.logout()
  notifications.reset()
  aiAssistant.clearIntent()
  toast.show('已退出登录')
  await router.push({ name: 'home' })
}

// 未读数同步
watch(
  () => auth.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) void notifications.refresh()
    else notifications.reset()
  },
  { immediate: true },
)

// 路由变化自动收起面板
watch(
  () => route.fullPath,
  () => {
    open.value = false
  },
)

// 位于 /search 页时自动回填 q
watch(
  () => (route.name === 'search' ? route.query.q : null),
  (q) => {
    searchText.value = typeof q === 'string' ? q : ''
  },
  { immediate: true },
)

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<template>
  <Teleport to="body">
    <!-- 外部点击捕获层（z-index: 74，低于面板 76，高于球体 70） -->
    <div
      v-if="open"
      class="fnav-backdrop"
      aria-hidden="true"
      @click="closePanel(false)"
    />

    <!-- 紧凑浮层面板卡片（z-index: 76） -->
    <Transition name="fnav-panel">
      <section
        v-if="open"
        id="floating-nav-panel"
        class="fnav-panel"
        :class="[`fnav-panel--${panelRect.side}`, `fnav-panel--${panelRect.vertical}`]"
        :style="panelStyle"
        role="dialog"
        aria-label="站内导航"
      >
        <!-- 1. 品牌栏与全局搜索 -->
        <header class="fnav-head">
          <div class="fnav-brand-row">
            <RouterLink class="brand fnav-brand" :to="{ name: 'home' }" @click="closePanel(false)">
              <svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
                <circle cx="16" cy="16" r="3.1" fill="currentColor" />
                <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(28 16 16)" />
                <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(-28 16 16)" />
                <circle cx="27.2" cy="10.2" r="2.1" fill="currentColor" />
              </svg>
              <span class="fnav-brand-text">
                <strong>USTIL 开放论坛</strong>
                <small>{{ activeChannel.label }}</small>
              </span>
            </RouterLink>
            <button
              class="fnav-kbd-hint"
              type="button"
              title="聚焦站内搜索（⌘K / Ctrl+K）"
              @click="openAndFocusSearch"
            >
              ⌘K
            </button>
          </div>

          <form v-if="caps.isLoggedIn" class="fnav-search" role="search" @submit.prevent="goSearch">
            <svg class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.8-3.8" />
            </svg>
            <input
              ref="searchInputRef"
              v-model="searchText"
              type="search"
              :maxlength="KEYWORD_MAX"
              placeholder="搜索站内内容…"
              aria-label="搜索站内内容"
            >
          </form>
        </header>

        <!-- 2. 已登录态：主频道宫格 + 创作动作 + 账号区 -->
        <template v-if="caps.isLoggedIn">
          <div class="fnav-section">
            <div class="fnav-section-label">频道导航</div>
            <nav class="fnav-grid" aria-label="主频道">
              <RouterLink
                v-for="item in mainChannels"
                :key="item.key"
                class="fnav-channel"
                :class="{ 'is-active': route.name === item.routeName }"
                :to="{ name: item.routeName }"
                :aria-current="route.name === item.routeName ? 'page' : undefined"
                @click="closePanel(false)"
              >
                <svg v-if="item.key === 'home'" class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3.5 10.5 12 3.5l8.5 7V20a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 20Z" />
                </svg>
                <svg v-else-if="item.key === 'articles'" class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z" />
                  <path d="M8.5 9h7M8.5 13h7" />
                </svg>
                <svg v-else-if="item.key === 'issues'" class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V16A2.5 2.5 0 0 1 4 13.5Z" />
                </svg>
                <svg v-else-if="item.key === 'assignments'" class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="5" y="4" width="14" height="16" rx="2" />
                  <path d="M9 9h6M9 13h6M9 17h3" />
                </svg>
                <svg v-else-if="item.key === 'announcements'" class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 10v4a1.5 1.5 0 0 0 1.5 1.5H8l6 4.5v-16L8 8.5H5.5A1.5 1.5 0 0 0 4 10Z" />
                  <path d="M17.5 9.5a4 4 0 0 1 0 5" />
                </svg>
                <svg v-else class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 6.5A2 2 0 0 1 6 4.5h4l2 2.5h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
                </svg>
                <span class="fnav-ch-label">{{ item.label }}</span>
                <span v-if="route.name === item.routeName" class="fnav-ch-dot" aria-hidden="true" />
              </RouterLink>
            </nav>

            <!-- 扩展能力入口（AI 助手仅 MEMBER+ 可见，VISITOR 完全隐藏；API 文档仅 MEMBER+ 可见） -->
            <div v-if="caps.canUseAi || caps.canSeeDocs" class="fnav-ext-row">
              <button
                v-if="caps.canUseAi"
                class="fnav-ext-btn fnav-ext-ai"
                type="button"
                @click="openAiEntry"
              >
                <svg class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18l-1.8-5.4L4.5 10.8 10.2 9 12 3.5Z" />
                </svg>
                <span>AI 助手</span>
              </button>
              <a
                v-if="caps.canSeeDocs"
                class="fnav-ext-btn"
                href="https://docs.openatomustil.cn/"
                target="_blank"
                rel="noopener noreferrer"
                @click="closePanel(false)"
              >
                <svg class="fnav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M7 4.5h10A1.5 1.5 0 0 1 18.5 6v12A1.5 1.5 0 0 1 17 19.5H7A1.5 1.5 0 0 1 5.5 18V6A1.5 1.5 0 0 1 7 4.5Z" />
                  <path d="M9 9h6M9 13h4" />
                </svg>
                <span>API 文档 ↗</span>
              </a>
            </div>
          </div>

          <!-- 3. 创作动作区（仅 MEMBER+ 显示，VISITOR 隐藏） -->
          <div v-if="caps.canCreateIssue" class="fnav-section">
            <div class="fnav-section-label">快速发布</div>
            <div class="fnav-compose-grid">
              <RouterLink class="fnav-compose-btn" :to="{ name: 'issue-new' }" @click="closePanel(false)">
                + 发起讨论
              </RouterLink>
              <RouterLink
                v-if="caps.canPublishArticle"
                class="fnav-compose-btn"
                :to="{ name: 'article-new' }"
                @click="closePanel(false)"
              >
                + 发布文章
              </RouterLink>
              <RouterLink
                v-if="caps.canManageContent"
                class="fnav-compose-btn"
                :to="{ name: 'assignment-new' }"
                @click="closePanel(false)"
              >
                + 发布作业
              </RouterLink>
              <RouterLink
                v-if="caps.canAccessAdmin"
                class="fnav-compose-btn"
                :to="{ name: 'resource-new' }"
                @click="closePanel(false)"
              >
                + 上传资料
              </RouterLink>
            </div>
          </div>

          <!-- 4. 账号、通知与快捷入口 -->
          <div class="fnav-section fnav-account">
            <RouterLink
              class="fnav-user-row"
              :to="{ name: 'user-profile', params: { id: userUsername } }"
              @click="closePanel(false)"
            >
              <AppAvatar :nickname="nickname" :avatar-url="avatarUrl" :user-id="userId" />
              <span class="fnav-user-meta">
                <strong>{{ nickname }}</strong>
                <small>@{{ userUsername }}</small>
              </span>
              <span v-if="auth.role" class="badge badge-role" :data-role="auth.role">
                {{ roleLabel(auth.role) }}
              </span>
            </RouterLink>

            <nav class="fnav-quick-list" aria-label="账号与工具">
              <RouterLink class="fnav-quick-item" :to="{ name: 'my-articles' }" @click="closePanel(false)">
                <span>我的文章</span>
              </RouterLink>
              <RouterLink
                v-if="caps.canViewAssignments"
                class="fnav-quick-item"
                :to="{ name: 'my-submissions' }"
                @click="closePanel(false)"
              >
                <span>我的作业提交</span>
              </RouterLink>
              <RouterLink
                class="fnav-quick-item"
                :class="{ 'is-active': route.name === 'notifications' }"
                :to="{ name: 'notifications' }"
                @click="closePanel(false)"
              >
                <span>通知中心</span>
                <em v-if="notifications.unreadCount > 0" class="fnav-unread-pill">{{ unreadLabel }}</em>
              </RouterLink>
              <RouterLink
                class="fnav-quick-item"
                :class="{ 'is-active': route.name === 'settings' }"
                :to="{ name: 'settings' }"
                @click="closePanel(false)"
              >
                <span>账号与设置</span>
              </RouterLink>
              <RouterLink
                v-if="caps.canAccessAdmin"
                class="fnav-quick-item"
                :to="{ name: 'admin-dashboard' }"
                @click="closePanel(false)"
              >
                <span>管理后台</span>
                <span class="fnav-role-hint">{{ auth.role === 'ADMIN' ? 'ADMIN' : 'WHEEL' }}</span>
              </RouterLink>
            </nav>

            <button class="fnav-logout-btn" type="button" @click="logout">
              退出登录
            </button>
          </div>
        </template>

        <!-- 未登录态（游客模式：适配登录/注册/找回密码/403/404 等公开页） -->
        <div v-else class="fnav-section">
          <div class="fnav-section-label">社区访问</div>
          <nav class="fnav-guest-nav" aria-label="游客导航">
            <RouterLink class="fnav-channel" :class="{ 'is-active': route.name === 'home' }" :to="{ name: 'home' }" @click="closePanel(false)">
              <span>首页</span>
            </RouterLink>
            <RouterLink class="fnav-channel" :class="{ 'is-active': route.name === 'login' }" :to="{ name: 'login' }" @click="closePanel(false)">
              <span>登录</span>
            </RouterLink>
            <RouterLink class="fnav-channel" :class="{ 'is-active': route.name === 'register' }" :to="{ name: 'register' }" @click="closePanel(false)">
              <span>注册</span>
            </RouterLink>
          </nav>
          <p class="fnav-guest-note">登录后可浏览文章、参与讨论与协作。</p>
        </div>

        <!-- 底部工具条：主题三态切换 + ICP 备案 -->
        <footer class="fnav-footer">
          <button
            class="fnav-theme-btn"
            type="button"
            :aria-label="`当前主题：${themeLabel}，点击切换`"
            @click="cycleTheme"
          >
            <svg v-if="themeMode === 'system'" class="fnav-ic" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4.5" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
              <path d="M9.5 20h5M12 16.5V20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            </svg>
            <svg v-else-if="resolvedTheme === 'dark'" class="fnav-ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20.2 14.4A8.6 8.6 0 0 1 9.6 3.8a8.6 8.6 0 1 0 10.6 10.6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
            </svg>
            <svg v-else class="fnav-ic" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8" />
              <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M5.2 18.8l1.4-1.4M17.4 6.6l1.4-1.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            </svg>
            <span>{{ themeLabel }}</span>
          </button>

          <a class="fnav-icp" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">
            辽ICP备2026004720号
          </a>
        </footer>
      </section>
    </Transition>

    <!-- 悬浮球本体（z-index: 70） -->
    <button
      ref="orbButtonRef"
      class="fnav-orb"
      :class="{
        'is-open': open,
        'is-dragging': isDragging,
        'is-snapping': isSnapping,
        'is-channel': activeChannel.isPrimaryChannel && !open,
        'is-dimmed': shouldDimOnScroll,
        'has-unread': notifications.unreadCount > 0,
      }"
      :style="orbStyle"
      type="button"
      :aria-label="orbAriaLabel"
      :aria-expanded="open"
      aria-controls="floating-nav-panel"
      @pointerdown="handlers.onPointerDown"
      @pointermove="handlers.onPointerMove"
      @pointerup="handlers.onPointerUp"
      @pointercancel="handlers.onPointerCancel"
      @click="handlers.onClick"
      @mouseenter="isHovered = true"
      @mouseleave="isHovered = false"
      @focus="isFocused = true"
      @blur="isFocused = false"
    >
      <!-- 展开态：✕ -->
      <svg v-if="open" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>

      <!-- 未登录或兜底：USTIL 原子 Logo -->
      <svg v-else-if="activeChannel.icon === 'logo'" class="fnav-orb-ic fnav-orb-logo" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="3.1" fill="currentColor" />
        <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(28 16 16)" />
        <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(-28 16 16)" />
        <circle cx="27.2" cy="10.2" r="2.1" fill="currentColor" />
      </svg>

      <!-- 当前页面/频道图标 -->
      <svg v-else-if="activeChannel.icon === 'home'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true">
        <path d="M3.5 10.5 12 3.5l8.5 7V20a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 20Z" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'articles'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z" />
        <path d="M8.5 9h7M8.5 13h7" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'issues'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V16A2.5 2.5 0 0 1 4 13.5Z" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'assignments'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="5" y="4" width="14" height="16" rx="2" />
        <path d="M9 9h6M9 13h6M9 17h3" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'announcements'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 10v4a1.5 1.5 0 0 0 1.5 1.5H8l6 4.5v-16L8 8.5H5.5A1.5 1.5 0 0 0 4 10Z" />
        <path d="M17.5 9.5a4 4 0 0 1 0 5" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'resources'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 6.5A2 2 0 0 1 6 4.5h4l2 2.5h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'notifications'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 3a6 6 0 0 0-6 6v3.6l-1.5 2.9a.8.8 0 0 0 .7 1.2h13.6a.8.8 0 0 0 .7-1.2L18 12.6V9a6 6 0 0 0-6-6Z" />
        <path d="M9.8 19a2.3 2.3 0 0 0 4.4 0" stroke-linecap="round" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'profile'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'settings'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3.2" />
        <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'admin'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M9 4v16" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'search'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.8-3.8" />
      </svg>
      <svg v-else-if="activeChannel.icon === 'ai'" class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18l-1.8-5.4L4.5 10.8 10.2 9 12 3.5Z" />
      </svg>
      <svg v-else class="fnav-orb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
      </svg>

      <!-- 主频道激活状态点 -->
      <span v-if="activeChannel.isPrimaryChannel && !open" class="fnav-channel-dot" aria-hidden="true" />
      <!-- 未读通知角标 -->
      <span v-if="notifications.unreadCount > 0" class="fnav-orb-badge" aria-hidden="true">{{ unreadLabel }}</span>
    </button>
  </Teleport>
</template>

<style scoped>
/* ============ 悬浮球本体（z-index: 70） ============ */
.fnav-orb {
  position: fixed;
  z-index: 70;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--br-pill);
  background: color-mix(in srgb, var(--bg-raised) 86%, transparent);
  color: var(--ink);
  border: var(--bw-sm) solid var(--border-strong);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: var(--shadow-lift);
  touch-action: none;
  user-select: none;
  cursor: grab;
  opacity: 1;
  transition:
    opacity var(--t-med) var(--ease),
    box-shadow var(--t-fast) var(--ease),
    background var(--t-fast) var(--ease),
    border-color var(--t-fast) var(--ease),
    transform var(--t-fast) var(--ease);
}

.fnav-orb.is-snapping {
  transition:
    left 220ms var(--ease),
    top 220ms var(--ease),
    opacity var(--t-med) var(--ease),
    box-shadow var(--t-fast) var(--ease),
    background var(--t-fast) var(--ease);
}

.fnav-orb:hover,
.fnav-orb:focus-visible {
  opacity: 1;
  border-color: var(--clay);
  transform: translateY(-1px);
}

.fnav-orb.is-channel {
  border-color: var(--tint-clay-bd);
  box-shadow: 0 0 0 3px var(--tint-clay-bg), var(--shadow-lift);
}

.fnav-orb.is-open {
  background: var(--clay);
  color: var(--gray-000);
  border-color: var(--clay);
  box-shadow: 0 0 0 4px var(--tint-clay-bg), var(--shadow-lg);
}

.fnav-orb.is-dragging {
  cursor: grabbing;
  opacity: 1;
  transform: scale(1.06);
  transition: none;
}

.fnav-orb.is-dimmed {
  opacity: 0.82;
  box-shadow: var(--shadow-md);
}

.fnav-orb-ic {
  width: 1.35rem;
  height: 1.35rem;
  display: block;
}

.fnav-orb-logo {
  width: 1.55rem;
  height: 1.55rem;
  color: var(--clay);
}

.fnav-channel-dot {
  position: absolute;
  bottom: 0.32rem;
  width: 0.32rem;
  height: 0.32rem;
  border-radius: 50%;
  background: var(--clay);
}

.fnav-orb-badge {
  position: absolute;
  top: -0.2rem;
  right: -0.25rem;
  min-width: 1.2rem;
  height: 1.2rem;
  padding: 0 0.3rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--br-pill);
  background: var(--clay);
  color: var(--gray-000);
  border: 2px solid var(--bg-page);
  font-size: 0.65rem;
  font-weight: var(--fw-semibold);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

/* ============ 外部捕获层（z-index: 74） ============ */
.fnav-backdrop {
  position: fixed;
  inset: 0;
  z-index: 74;
  background: transparent;
}

/* ============ 紧凑浮层面板（z-index: 76） ============ */
.fnav-panel {
  position: fixed;
  z-index: 76;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1rem 1.1rem;
  background: var(--bg-raised);
  color: var(--ink);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  box-shadow: var(--shadow-lift);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}

.fnav-panel-enter-active,
.fnav-panel-leave-active {
  transition: opacity var(--t-fast) var(--ease), transform var(--t-fast) var(--ease);
}

.fnav-panel-enter-from,
.fnav-panel-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}

/* —— 头部与搜索 —— */
.fnav-head {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding-bottom: 0.75rem;
  border-bottom: var(--bw-sm) solid var(--border);
}

.fnav-brand-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.fnav-brand {
  min-width: 0;
}

.fnav-brand .logo-mark {
  width: 1.55rem;
  height: 1.55rem;
}

.fnav-brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.2;
}

.fnav-brand-text strong {
  font-family: var(--font-serif);
  font-size: 1.05rem;
  font-weight: var(--fw-semibold);
  white-space: nowrap;
}

.fnav-brand-text small {
  font-family: var(--font-sans);
  font-size: 0.72rem;
  color: var(--ink-faint);
  margin-top: 0.15rem;
}

.fnav-kbd-hint {
  flex: none;
  padding: 0.2rem 0.5rem;
  border-radius: var(--br-6);
  border: var(--bw-sm) solid var(--border-strong);
  background: var(--bg-sunken);
  color: var(--ink-faint);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  cursor: pointer;
}

.fnav-kbd-hint:hover {
  color: var(--ink);
  border-color: var(--clay);
}

.fnav-search {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.75rem;
  border: var(--bw-sm) solid var(--border-strong);
  border-radius: var(--br-pill);
  background: var(--bg-sunken);
  transition: border-color var(--t-fast) var(--ease), box-shadow var(--t-fast) var(--ease);
}

.fnav-search:focus-within {
  border-color: var(--clay);
  box-shadow: 0 0 0 3px var(--ring-focus);
}

.fnav-search input {
  width: 100%;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-size: var(--fs-meta);
}

.fnav-search input::placeholder {
  color: var(--ink-faint);
}

.fnav-ic {
  width: 1.05rem;
  height: 1.05rem;
  flex: none;
}

/* —— 分节标题 —— */
.fnav-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.fnav-section-label {
  font-size: 0.72rem;
  font-weight: var(--fw-semibold);
  letter-spacing: 0.08em;
  color: var(--ink-faint);
}

/* —— 主频道宫格（2×3） —— */
.fnav-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.45rem;
}

.fnav-channel {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  padding: 0.6rem 0.35rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  color: var(--ink-muted);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  transition: background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.fnav-channel:hover {
  border-color: var(--border-strong);
  color: var(--ink);
}

.fnav-channel.is-active {
  background: var(--tint-clay-bg);
  border-color: var(--tint-clay-bd);
  color: var(--clay-dark);
  font-weight: var(--fw-semibold);
}

.fnav-ch-dot {
  position: absolute;
  top: 0.35rem;
  right: 0.4rem;
  width: 0.34rem;
  height: 0.34rem;
  border-radius: 50%;
  background: var(--clay);
}

/* —— 扩展入口（AI 助手 / API 文档） —— */
.fnav-ext-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
  margin-top: 0.2rem;
}

.fnav-ext-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.45rem 0.6rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border);
  background: transparent;
  color: var(--ink-muted);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  transition: background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.fnav-ext-btn:hover {
  background: var(--bg-sunken);
  color: var(--ink);
  border-color: var(--border-strong);
}

.fnav-ext-ai {
  color: var(--clay-dark);
  border-color: var(--tint-clay-bd);
  background: var(--tint-clay-bg);
}

.fnav-ext-ai:hover {
  background: color-mix(in srgb, var(--clay) 18%, transparent);
  border-color: var(--clay);
  color: var(--clay-dark);
}

.fnav-mini-tag {
  font-size: 0.65rem;
  padding: 0.08rem 0.4rem;
}

/* —— 创作动作区 —— */
.fnav-compose-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.fnav-compose-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.45rem 0.55rem;
  border-radius: var(--br-8);
  background: var(--bg-sunken);
  border: var(--bw-sm) solid var(--border);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--ink);
  transition: background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
}

.fnav-compose-btn:hover {
  border-color: var(--clay);
  color: var(--clay-dark);
}

/* —— 账号区 —— */
.fnav-account {
  padding-top: 0.7rem;
  border-top: var(--bw-sm) solid var(--border);
}

.fnav-user-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.5rem 0.6rem;
  border-radius: var(--br-12);
  background: var(--bg-sunken);
  border: var(--bw-sm) solid var(--border);
  transition: border-color var(--t-fast) var(--ease);
}

.fnav-user-row:hover {
  border-color: var(--clay);
}

.fnav-user-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  line-height: 1.3;
}

.fnav-user-meta strong {
  font-size: var(--fs-meta);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fnav-user-meta small {
  font-size: 0.74rem;
  color: var(--ink-faint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fnav-quick-list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin-top: 0.15rem;
}

.fnav-quick-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.45rem 0.65rem;
  border-radius: var(--br-8);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  transition: background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.fnav-quick-item:hover,
.fnav-quick-item.is-active {
  background: var(--bg-sunken);
  color: var(--ink);
}

.fnav-unread-pill {
  font-style: normal;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.35rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--br-pill);
  background: var(--clay);
  color: var(--gray-000);
  font-size: 0.68rem;
  font-weight: var(--fw-semibold);
  font-variant-numeric: tabular-nums;
}

.fnav-role-hint {
  font-size: 0.68rem;
  color: var(--ink-faint);
  font-family: var(--font-mono);
}

.fnav-logout-btn {
  align-self: flex-start;
  margin-top: 0.2rem;
  padding: 0.4rem 0.65rem;
  border-radius: var(--br-8);
  font-size: var(--fs-small);
  color: var(--ink-faint);
  transition: background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.fnav-logout-btn:hover {
  background: var(--tint-error-bg);
  color: var(--error);
}

/* —— 游客模式 —— */
.fnav-guest-nav {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.45rem;
}

.fnav-guest-note {
  font-size: var(--fs-small);
  color: var(--ink-faint);
  line-height: 1.55;
}

/* —— 底部工具条 —— */
.fnav-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.75rem;
  border-top: var(--bw-sm) solid var(--border);
}

.fnav-theme-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.65rem;
  border-radius: var(--br-pill);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  color: var(--ink-muted);
  font-size: var(--fs-small);
  transition: border-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.fnav-theme-btn:hover {
  border-color: var(--clay);
  color: var(--ink);
}

.fnav-icp {
  font-size: 0.72rem;
  color: var(--ink-faint);
}

.fnav-icp:hover {
  color: var(--clay-dark);
  text-decoration: underline;
  text-underline-offset: 2px;
}

@media (max-width: 820px) {
  .fnav-search input {
    font-size: 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fnav-orb,
  .fnav-panel-enter-active,
  .fnav-panel-leave-active {
    transition: none;
  }
}
</style>
