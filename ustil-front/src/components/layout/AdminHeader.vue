<script setup lang="ts">
/* 独立管理后台顶栏：品牌 + 当前路径 + 快捷跳转/搜索 + 返回前台 + 主题切换 + 管理员菜单 */

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useNotificationsStore } from '@/stores/notifications'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { useToastStore } from '@/stores/toast'
import { cycleTheme, resolvedTheme, themeMode } from '@/utils/theme'
import { roleLabel } from '@/utils/format'
import { ADMIN_NAV_ITEMS, findAdminNavItem } from '@/utils/admin-nav'
import AppAvatar from '@/components/AppAvatar.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const quickOpen = ref(false)
const quickQuery = ref('')
const quickInputRef = ref<HTMLInputElement | null>(null)
const quickWrapRef = ref<HTMLElement | null>(null)

const currentNav = computed(() => findAdminNavItem(route.name))
const themeLabel = computed(() =>
  themeMode.value === 'system' ? '跟随系统' : themeMode.value === 'dark' ? '深色模式' : '浅色模式',
)

const filteredItems = computed(() => {
  const q = quickQuery.value.trim().toLowerCase()
  if (!q) return ADMIN_NAV_ITEMS
  return ADMIN_NAV_ITEMS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.group.toLowerCase().includes(q) ||
      item.keywords.some((k) => k.toLowerCase().includes(q)),
  )
})

function toggleQuick(): void {
  quickOpen.value = !quickOpen.value
  if (quickOpen.value) {
    quickQuery.value = ''
    void nextTick(() => quickInputRef.value?.focus())
  }
}

async function jumpTo(routeName: string): Promise<void> {
  quickOpen.value = false
  quickQuery.value = ''
  await router.push({ name: routeName })
}

function onDocClick(e: MouseEvent): void {
  if (quickWrapRef.value && !quickWrapRef.value.contains(e.target as Node)) {
    quickOpen.value = false
  }
}

function onKeydown(e: KeyboardEvent): void {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    quickOpen.value = true
    quickQuery.value = ''
    void nextTick(() => quickInputRef.value?.focus())
  } else if (e.key === 'Escape' && quickOpen.value) {
    quickOpen.value = false
  }
}

async function logout(): Promise<void> {
  await auth.logout()
  useNotificationsStore().reset()
  useAdminSummaryStore().reset()
  toast.show('已退出登录')
  await router.push({ name: 'login' })
}

watch(
  () => route.fullPath,
  () => {
    quickOpen.value = false
  },
)

onMounted(() => {
  document.addEventListener('click', onDocClick)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <header class="admin-header">
    <div class="admin-header-inner">
      <div class="ah-left">
        <RouterLink class="ah-brand" :to="{ name: 'admin-dashboard' }" aria-label="USTIL 管理后台工作台">
          <svg class="ah-logo" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="3.1" fill="currentColor" />
            <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(28 16 16)" />
            <ellipse cx="16" cy="16" rx="13" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.9" transform="rotate(-28 16 16)" />
            <circle cx="27.2" cy="10.2" r="2.1" fill="currentColor" />
          </svg>
          <span class="ah-title">USTIL 管理后台</span>
        </RouterLink>

        <nav class="ah-crumb" aria-label="当前位置">
          <span class="ah-sep">/</span>
          <span>{{ currentNav.group }}</span>
          <span class="ah-sep">/</span>
          <strong>{{ currentNav.label }}</strong>
        </nav>
      </div>

      <div class="ah-right">
        <!-- 快捷搜索后台功能 -->
        <div ref="quickWrapRef" class="ah-quick-wrap">
          <button
            class="ah-quick-btn"
            type="button"
            :aria-expanded="quickOpen"
            aria-label="快捷跳转后台功能（⌘K）"
            @click.stop="toggleQuick"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.8-3.8" />
            </svg>
            <span class="ah-quick-text">跳转功能</span>
            <kbd>⌘K</kbd>
          </button>

          <div v-if="quickOpen" class="ah-quick-menu" role="dialog" aria-label="后台功能快捷跳转">
            <input
              ref="quickInputRef"
              v-model="quickQuery"
              type="search"
              placeholder="输入页面名称快速跳转…"
              aria-label="搜索后台功能"
              @keydown.enter.prevent="filteredItems[0] && jumpTo(filteredItems[0].routeName)"
            >
            <ul class="ah-quick-list">
              <li v-for="item in filteredItems" :key="item.routeName">
                <button class="ah-quick-item" type="button" @click="jumpTo(item.routeName)">
                  <span>{{ item.label }}</span>
                  <small>{{ item.group }}</small>
                </button>
              </li>
              <li v-if="filteredItems.length === 0" class="ah-quick-empty">没有匹配的后台功能</li>
            </ul>
          </div>
        </div>

        <RouterLink class="ah-link" :to="{ name: 'home' }">← 返回前台</RouterLink>

        <button
          class="ah-icon-btn"
          type="button"
          :aria-label="`${themeLabel}（点击切换）`"
          :title="themeLabel"
          @click="cycleTheme"
        >
          <svg v-if="themeMode === 'system'" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="4.5" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
            <path d="M9.5 20h5M12 16.5V20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
          <svg v-else-if="resolvedTheme === 'dark'" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20.2 14.4A8.6 8.6 0 0 1 9.6 3.8a8.6 8.6 0 1 0 10.6 10.6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
          </svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8" />
            <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M5.2 18.8l1.4-1.4M17.4 6.6l1.4-1.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </button>

        <div v-if="auth.user" class="ah-account">
          <RouterLink class="ah-user" :to="{ name: 'user-profile', params: { id: auth.user.username } }">
            <AppAvatar :nickname="auth.user.nickname" :avatar-url="auth.user.avatarUrl" :user-id="auth.user.id" />
            <span class="ah-user-name">{{ auth.user.nickname }}</span>
            <span v-if="auth.role" class="badge badge-role" :data-role="auth.role">{{ roleLabel(auth.role) }}</span>
          </RouterLink>
          <button class="ah-logout" type="button" @click="logout">退出</button>
        </div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.admin-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: color-mix(in srgb, var(--bg-raised) 92%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: var(--bw-sm) solid var(--border);
}

.admin-header-inner {
  max-width: 96rem;
  margin-inline: auto;
  padding-inline: clamp(1rem, 2.5vw, 1.75rem);
  height: 3.5rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.ah-left {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
}

.ah-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-family: var(--font-serif);
  font-size: 1.05rem;
  font-weight: var(--fw-semibold);
  color: var(--ink);
  white-space: nowrap;
}

.ah-logo {
  width: 1.45rem;
  height: 1.45rem;
  color: var(--clay);
  flex: none;
}

.ah-crumb {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: var(--fs-small);
  color: var(--ink-faint);
  white-space: nowrap;
}

.ah-crumb strong {
  color: var(--ink);
  font-weight: var(--fw-semibold);
}

.ah-sep {
  opacity: 0.55;
}

.ah-right {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.ah-quick-wrap {
  position: relative;
}

.ah-quick-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.7rem;
  border-radius: var(--br-pill);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
  color: var(--ink-muted);
  font-size: var(--fs-small);
}

.ah-quick-btn:hover {
  border-color: var(--clay);
  color: var(--ink);
}

.ah-quick-btn svg {
  width: 0.95rem;
  height: 0.95rem;
}

.ah-quick-btn kbd {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  padding: 0.05rem 0.35rem;
  border-radius: var(--br-4);
  border: var(--bw-sm) solid var(--border-strong);
  background: var(--bg-raised);
  color: var(--ink-faint);
}

.ah-quick-menu {
  position: absolute;
  top: calc(100% + 0.45rem);
  right: 0;
  width: 17.5rem;
  padding: 0.65rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  box-shadow: var(--shadow-lift);
  z-index: 60;
}

.ah-quick-menu input {
  width: 100%;
  padding: 0.45rem 0.7rem;
  border-radius: var(--br-8);
  border: var(--bw-sm) solid var(--border-strong);
  background: var(--bg-sunken);
  color: var(--ink);
  font-size: var(--fs-meta);
  margin-bottom: 0.45rem;
}

.ah-quick-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 18rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.ah-quick-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.45rem 0.6rem;
  border-radius: var(--br-8);
  font-size: var(--fs-meta);
  color: var(--ink);
}

.ah-quick-item:hover {
  background: var(--bg-sunken);
}

.ah-quick-item small {
  font-size: 0.72rem;
  color: var(--ink-faint);
}

.ah-quick-empty {
  padding: 0.65rem;
  text-align: center;
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.ah-link {
  padding: 0.35rem 0.65rem;
  border-radius: var(--br-8);
  font-size: var(--fs-small);
  color: var(--ink-muted);
  white-space: nowrap;
}

.ah-link:hover {
  background: var(--bg-sunken);
  color: var(--ink);
}

.ah-icon-btn {
  width: 2.1rem;
  height: 2.1rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--br-8);
  color: var(--ink-muted);
  border: var(--bw-sm) solid var(--border);
}

.ah-icon-btn:hover {
  background: var(--bg-sunken);
  color: var(--ink);
}

.ah-icon-btn svg {
  width: 1.05rem;
  height: 1.05rem;
}

.ah-account {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding-left: 0.45rem;
  border-left: var(--bw-sm) solid var(--border);
}

.ah-user {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--ink);
  font-size: var(--fs-small);
}

.ah-user-name {
  max-width: 8rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: var(--fw-medium);
}

.ah-logout {
  padding: 0.32rem 0.6rem;
  border-radius: var(--br-8);
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

.ah-logout:hover {
  background: var(--tint-error-bg);
  color: var(--error);
}

@media (max-width: 820px) {
  .ah-crumb,
  .ah-quick-text,
  .ah-user-name,
  .ah-quick-btn kbd {
    display: none;
  }

  .ah-header-inner {
    gap: 0.5rem;
  }

  .ah-right {
    gap: 0.35rem;
  }

  .ah-account {
    padding-left: 0.25rem;
    border-left: 0;
  }
}
</style>
