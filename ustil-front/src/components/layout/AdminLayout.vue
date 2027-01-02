<script setup lang="ts">
/* 独立管理后台壳层：AdminHeader + 5 组业务域侧边栏（含角标与移动端折叠抽屉）+ 子页面出口 */

import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAdminSummaryStore } from '@/stores/adminSummary'
import { ADMIN_NAV_GROUPS, findAdminNavItem } from '@/utils/admin-nav'
import AdminHeader from '@/components/layout/AdminHeader.vue'

const route = useRoute()
const auth = useAuthStore()
const summary = useAdminSummaryStore()

const mobileMenuOpen = ref(false)
const currentNav = computed(() => findAdminNavItem(route.name))

watch(
  () => route.fullPath,
  () => {
    mobileMenuOpen.value = false
  },
)

onMounted(() => {
  void summary.refresh()
})
</script>

<template>
  <div class="admin-shell">
    <AdminHeader />

    <div class="admin-container">
      <!-- 移动端（≤820px）折叠菜单条：不再把 15 个按钮全部平铺压到内容上方 -->
      <div class="admin-mobile-bar">
        <div class="amb-current">
          <span class="amb-group">{{ currentNav.group }}</span>
          <strong>{{ currentNav.label }}</strong>
        </div>
        <button
          class="btn btn-secondary btn-sm"
          type="button"
          :aria-expanded="mobileMenuOpen"
          aria-controls="admin-sidebar-nav"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          {{ mobileMenuOpen ? '收起菜单' : '切换菜单' }}
        </button>
      </div>

      <div class="admin-grid">
        <aside
          id="admin-sidebar-nav"
          class="admin-sidebar"
          :class="{ 'is-mobile-open': mobileMenuOpen }"
        >
          <nav class="admin-nav" aria-label="管理导航">
            <div v-for="group in ADMIN_NAV_GROUPS" :key="group.id" class="nav-group">
              <div class="nav-group-label">{{ group.label }}</div>
              <RouterLink
                v-for="item in group.items"
                :key="item.routeName"
                class="admin-nav-link"
                :to="{ name: item.routeName }"
                @click="mobileMenuOpen = false"
              >
                <span class="nav-ic" aria-hidden="true">{{ item.icon }}</span>
                <span class="nav-text">{{ item.label }}</span>

                <span
                  v-if="item.routeName === 'admin-article-review' && (summary.pendingArticles ?? 0) > 0"
                  class="nav-badge nav-badge--clay"
                >
                  {{ summary.pendingArticles }}
                </span>
                <span
                  v-else-if="item.routeName === 'admin-trash' && (summary.trashTotal ?? 0) > 0"
                  class="nav-badge"
                >
                  {{ summary.trashTotal }}
                </span>
              </RouterLink>
            </div>

            <!-- 第 4 组：知识与 AI -->
            <div class="nav-group">
              <div class="nav-group-label">知识与 AI <span class="nav-stage-tag">v13.0</span></div>
              <RouterLink class="admin-nav-link" :to="{ name: 'admin-rag' }" @click="mobileMenuOpen = false">
                <span class="nav-ic" aria-hidden="true">◎</span>
                <span class="nav-text">RAG 知识库</span>
              </RouterLink>
              <RouterLink class="admin-nav-link" :to="{ name: 'admin-ai' }" @click="mobileMenuOpen = false">
                <span class="nav-ic" aria-hidden="true">✧</span>
                <span class="nav-text">AI 配额与用量</span>
              </RouterLink>
            </div>
          </nav>

          <div class="admin-role-note">
            <span class="badge badge-role" :data-role="auth.role ?? 'WHEEL'">
              {{ auth.role === 'ADMIN' ? '管理员 · 最高权限' : '负责人 · 治理与成员管理' }}
            </span>
            <small v-if="auth.role === 'WHEEL'">角色任免与账号封禁仅限管理员（ADMIN）操作</small>
          </div>
        </aside>

        <div class="admin-main">
          <RouterView />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-shell {
  min-height: 100dvh;
  background: var(--bg-page);
}

.admin-container {
  max-width: 96rem;
  margin-inline: auto;
  padding: 1.5rem clamp(1rem, 2.5vw, 1.75rem) 3.5rem;
}

.admin-mobile-bar {
  display: none;
}

.admin-grid {
  display: grid;
  grid-template-columns: 13.5rem minmax(0, 1fr);
  gap: 1.75rem;
  align-items: start;
}

.admin-main {
  min-width: 0;
  container-type: inline-size;
}

.admin-sidebar {
  position: sticky;
  top: 5rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-height: calc(100dvh - 6rem);
  overflow-y: auto;
  padding: 1rem 0.75rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
}

.admin-nav {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.nav-group {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
}

.nav-group-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding: 0.15rem 0.6rem;
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  color: var(--ink-faint);
  font-weight: var(--fw-semibold);
}

.nav-stage-tag {
  font-size: 0.66rem;
  padding: 0.06rem 0.4rem;
  border-radius: var(--br-pill);
  background: var(--badge-soon-bg);
  color: var(--badge-soon-fg);
  border: 1px solid var(--badge-soon-bd);
}

.admin-nav-link {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.48rem 0.6rem;
  border-radius: var(--br-8);
  color: var(--text-muted);
  font-size: var(--fs-meta);
  font-weight: var(--fw-medium);
  border: var(--bw-sm) solid transparent;
  text-align: left;
  transition: background-color var(--t-theme) var(--ease), color var(--t-theme) var(--ease),
    border-color var(--t-theme) var(--ease);
}

.admin-nav-link .nav-ic {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.3rem;
  height: 1.3rem;
  flex: none;
  border-radius: var(--br-6);
  background: var(--surface-subtle);
  color: var(--text-muted);
  font-size: 0.76rem;
  line-height: 1;
}

.nav-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-nav-link:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.admin-nav-link.router-link-active {
  background: var(--accent-soft);
  color: var(--accent-strong);
  border-color: var(--accent);
  font-weight: var(--fw-semibold);
}

.admin-nav-link.router-link-active .nav-ic {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  color: var(--accent-strong);
}

.admin-nav-link.is-placeholder {
  opacity: 0.72;
}

.admin-nav-link.is-placeholder:hover {
  opacity: 1;
  background: var(--surface-hover);
}

.nav-stage-hint {
  font-size: 0.68rem;
  color: var(--text-faint);
}

.nav-badge {
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.35rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--br-pill);
  background: var(--surface-hover);
  color: var(--text-muted);
  font-size: 0.68rem;
  font-weight: var(--fw-semibold);
  font-variant-numeric: tabular-nums;
}

.nav-badge--clay {
  background: var(--accent);
  color: var(--on-accent);
}

.admin-role-note {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.4rem;
  padding-top: 0.75rem;
  border-top: var(--bw-sm) solid var(--border);
}

.admin-role-note small {
  font-size: 0.72rem;
  color: var(--ink-faint);
  line-height: 1.45;
}

@media (max-width: 820px) {
  .admin-mobile-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    background: var(--bg-raised);
    border: var(--bw-sm) solid var(--border);
    border-radius: var(--br-12);
    margin-bottom: 1rem;
  }

  .amb-current {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    min-width: 0;
  }

  .amb-group {
    font-size: var(--fs-small);
    color: var(--ink-faint);
  }

  .amb-current strong {
    font-size: var(--fs-meta);
    color: var(--ink);
  }

  .admin-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
  }

  .admin-sidebar {
    display: none;
    position: static;
    max-height: none;
  }

  .admin-sidebar.is-mobile-open {
    display: flex;
  }

  .admin-main :deep(.btn-sm) {
    min-height: 2.5rem;
  }

  .admin-main :deep(.role-select),
  .admin-main :deep(.select-sm) {
    min-height: 2.5rem;
  }
}
</style>
