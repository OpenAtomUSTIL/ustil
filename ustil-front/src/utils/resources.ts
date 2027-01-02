import type { ResourceCategory, ResourceSort, ResourceStatus } from '@/api/types'
import { checkResourceUrl, checkTags, checkTitle, RESOURCE_URL_MAX } from '@/utils/limits'

export interface ResourceCategoryMeta {
  value: ResourceCategory
  label: string
  shortLabel: string
  tone: string
  hint: string
}

export const RESOURCE_CATEGORY_META: readonly ResourceCategoryMeta[] = [
  { value: 'ROADMAP', label: '学习路线', shortLabel: '路线', tone: 'clay', hint: '系统化自学路径、成长图谱与社区导读' },
  { value: 'TUTORIAL', label: '教程课程', shortLabel: '教程', tone: 'sky', hint: '公开课、语言框架教程与实战手册' },
  { value: 'GITHUB', label: '开源仓库', shortLabel: '开源', tone: 'cactus', hint: '优质开源项目、协作指南与源码集合' },
  { value: 'COMPETITION', label: '竞赛与 CTF', shortLabel: '竞赛', tone: 'plum', hint: 'CTF 知识库、安全靶场与算法竞赛平台' },
  { value: 'DOCUMENT', label: '技术文档', shortLabel: '文档', tone: 'sky', hint: '框架、数据库、标准 API 与工具参考文档' },
  { value: 'EBOOK', label: '电子书', shortLabel: '电子书', tone: 'plum', hint: '经典计算机科学教材与开源书籍索引' },
  { value: 'EXAM', label: '考试与题库', shortLabel: '题库', tone: 'clay', hint: '算法刷题、机试备考与课程题库' },
  { value: 'TOOL', label: '开发工具', shortLabel: '工具', tone: 'peach', hint: '编辑器、构建工具、API 与研发效率工具' },
  { value: 'OTHER', label: '其他', shortLabel: '其他', tone: 'peach', hint: '校园资源、社区导航与实用工具链接' },
] as const

export const RESOURCE_CATEGORIES: readonly ResourceCategory[] = RESOURCE_CATEGORY_META.map((c) => c.value)

export const RESOURCE_CATEGORY_MAP: Record<ResourceCategory, ResourceCategoryMeta> = Object.fromEntries(
  RESOURCE_CATEGORY_META.map((meta) => [meta.value, meta]),
) as Record<ResourceCategory, ResourceCategoryMeta>

export const RESOURCE_CATEGORY_LABELS: Record<ResourceCategory, string> = Object.fromEntries(
  RESOURCE_CATEGORY_META.map((meta) => [meta.value, meta.label]),
) as Record<ResourceCategory, string>

export const RESOURCE_CATEGORY_TONES: Record<ResourceCategory, string> = Object.fromEntries(
  RESOURCE_CATEGORY_META.map((meta) => [meta.value, meta.tone]),
) as Record<ResourceCategory, string>

export const RESOURCE_SORT_OPTIONS: ReadonlyArray<{ value: ResourceSort; label: string }> = [
  { value: 'latest', label: '最新收录' },
  { value: 'oldest', label: '最早收录' },
  { value: 'title', label: '按标题排序' },
]

export const RESOURCE_STATUS_LABELS: Record<ResourceStatus, string> = {
  PENDING: '待审核',
  PUBLISHED: '已发布',
  REJECTED: '已驳回',
}

export const RESOURCE_ALLOWED_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx',
  'txt', 'md', 'epub', 'zip', 'tar', 'gz', 'png', 'jpg', 'jpeg',
] as const

export const RESOURCE_DESCRIPTION_MAX = 4000

export function isResourceCategory(value: unknown): value is ResourceCategory {
  return typeof value === 'string' && (RESOURCE_CATEGORIES as readonly string[]).includes(value)
}

export function isResourceSort(value: unknown): value is ResourceSort {
  return value === 'latest' || value === 'oldest' || value === 'title'
}

/** 资源外链选填校验：为空允许；填写时须为合法 http(s) 链接且长度 ≤ 2048 */
export function checkResourceUrlOptional(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  return checkResourceUrl(trimmed)
}

export interface ResourceFormValues {
  title: string
  description: string
  url: string
  hasAttachment: boolean
  tags: string[]
}

/** 资源表单完整校验（纯函数，供组件与单测复用） */
export function validateResourceForm(values: ResourceFormValues): string | null {
  const titleProblem = checkTitle(values.title)
  if (titleProblem) return titleProblem

  const urlProblem = checkResourceUrlOptional(values.url)
  if (urlProblem) return urlProblem

  if (!values.url.trim() && !values.hasAttachment) {
    return '请至少填写外部链接或上传资料文件'
  }

  if (values.description.trim().length > RESOURCE_DESCRIPTION_MAX) {
    return `描述不能超过 ${RESOURCE_DESCRIPTION_MAX} 个字符`
  }

  const tagsProblem = checkTags(values.tags)
  if (tagsProblem) return tagsProblem

  return null
}

/** 友好文件大小展示 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** 资料附件同源下载地址（带 cookie 鉴权） */
export function resourceAttachmentDownloadUrl(attachmentId: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
  return `${base}/api/v1/resources/files/${encodeURIComponent(attachmentId)}`
}

/** 仅取正文前若干字符作为卡片纯文本摘要（剥离常见 Markdown 语法标记） */
export function resourceExcerpt(markdown: string | null, maxLen = 140): string {
  if (!markdown) return ''
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_>~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([，。！？：；、）】》])/g, '$1')
    .trim()
  if (plain.length <= maxLen) return plain
  return `${plain.slice(0, maxLen)}…`
}

export { RESOURCE_URL_MAX }
