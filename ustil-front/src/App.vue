<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppFooter from '@/components/AppFooter.vue'
import FloatingNav from '@/components/FloatingNav.vue'
import ToastHost from '@/components/ToastHost.vue'

const AiAssistantPanel = defineAsyncComponent(() => import('@/components/AiAssistantPanel.vue'))

const route = useRoute()
const auth = useAuthStore()
const isAdminLayout = computed(() => route.meta.layout === 'admin')
</script>

<template>
  <main id="main" :class="isAdminLayout ? 'app-main app-main--admin' : 'app-main app-main--site'">
    <RouterView />
  </main>
  <AppFooter v-if="!isAdminLayout" />
  <FloatingNav v-if="!isAdminLayout" />
  <AiAssistantPanel v-if="!isAdminLayout && auth.canUseAi" />
  <ToastHost />
</template>
