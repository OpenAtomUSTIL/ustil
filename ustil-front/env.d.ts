/// <reference types="vite/client" />

export {}

declare global {
  interface ImportMetaEnv {
    /** 后端 API 根地址（不含 /api/v1） */
    readonly VITE_API_BASE_URL: string
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }
}

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    guestOnly?: boolean
    requiresRole?: string[]
    layout?: 'site' | 'admin'
  }
}
