/* 管理后台共享轻量计数状态：供侧边栏角标与概览工作台复用，失败静默不阻塞页面 */

import { defineStore } from 'pinia'
import { ref } from 'vue'
import { adminApi } from '@/api/request'

export const useAdminSummaryStore = defineStore('adminSummary', () => {
  const pendingArticles = ref<number | null>(null)
  const trashTotal = ref<number | null>(null)
  const onlineTotal = ref<number | null>(null)
  const loading = ref(false)

  let lastFetchedAt = 0
  let inflight: Promise<void> | null = null

  async function refresh(force = false): Promise<void> {
    if (!force && Date.now() - lastFetchedAt < 30_000 && pendingArticles.value !== null) {
      return
    }
    if (inflight && !force) return inflight

    loading.value = true
    const task = (async () => {
      const [pendingRes, trashRes, onlineRes] = await Promise.allSettled([
        adminApi.listPendingArticles({ page: 1, pageSize: 1 }),
        adminApi.listTrash({ page: 1, pageSize: 1 }),
        adminApi.getOnlineUsers(15),
      ])
      if (pendingRes.status === 'fulfilled') pendingArticles.value = pendingRes.value.total
      if (trashRes.status === 'fulfilled') trashTotal.value = trashRes.value.total
      if (onlineRes.status === 'fulfilled') onlineTotal.value = onlineRes.value.total
      lastFetchedAt = Date.now()
    })().finally(() => {
      loading.value = false
      inflight = null
    })

    inflight = task
    return task
  }

  function setPendingArticles(count: number): void {
    pendingArticles.value = Math.max(0, count)
  }

  function setTrashTotal(count: number): void {
    trashTotal.value = Math.max(0, count)
  }

  function setOnlineTotal(count: number): void {
    onlineTotal.value = Math.max(0, count)
  }

  function reset(): void {
    pendingArticles.value = null
    trashTotal.value = null
    onlineTotal.value = null
    lastFetchedAt = 0
  }

  return {
    pendingArticles,
    trashTotal,
    onlineTotal,
    loading,
    refresh,
    setPendingArticles,
    setTrashTotal,
    setOnlineTotal,
    reset,
  }
})
