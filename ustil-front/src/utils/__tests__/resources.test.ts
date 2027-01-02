import { describe, expect, it } from 'vitest'
import {
  RESOURCE_ALLOWED_EXTENSIONS,
  RESOURCE_CATEGORIES,
  RESOURCE_CATEGORY_LABELS,
  RESOURCE_DESCRIPTION_MAX,
  formatFileSize,
  isResourceCategory,
  isResourceSort,
  resourceExcerpt,
  validateResourceForm,
} from '../resources'

describe('resources utils', () => {
  it('覆盖 9 大分类并具备完整中文标签', () => {
    expect(RESOURCE_CATEGORIES).toHaveLength(9)
    expect(RESOURCE_CATEGORIES).toContain('ROADMAP')
    expect(RESOURCE_CATEGORIES).toContain('TUTORIAL')
    expect(RESOURCE_CATEGORIES).toContain('COMPETITION')
    expect(RESOURCE_CATEGORIES).toContain('TOOL')
    expect(RESOURCE_CATEGORY_LABELS.ROADMAP).toBe('学习路线')
    expect(isResourceCategory('ROADMAP')).toBe(true)
    expect(isResourceCategory('INVALID')).toBe(false)
    expect(isResourceSort('latest')).toBe(true)
    expect(isResourceSort('title')).toBe(true)
    expect(isResourceSort('hot')).toBe(false)
    expect(RESOURCE_ALLOWED_EXTENSIONS).toContain('pdf')
    expect(RESOURCE_ALLOWED_EXTENSIONS).toContain('md')
    expect(RESOURCE_ALLOWED_EXTENSIONS).toContain('epub')
  })

  it('validateResourceForm 校验标题、外链格式、外链/附件至少其一及描述上限', () => {
    expect(
      validateResourceForm({
        title: 'CSDIY 自学指南',
        description: '优质路线',
        url: 'https://csdiy.wiki/',
        hasAttachment: false,
        tags: ['路线'],
      }),
    ).toBeNull()

    expect(
      validateResourceForm({
        title: '仅文件资料',
        description: '',
        url: '',
        hasAttachment: true,
        tags: [],
      }),
    ).toBeNull()

    expect(
      validateResourceForm({
        title: '空资料',
        description: '',
        url: '',
        hasAttachment: false,
        tags: [],
      }),
    ).toContain('至少填写外部链接或上传资料文件')

    expect(
      validateResourceForm({
        title: '坏链接',
        description: '',
        url: 'javascript:alert(1)',
        hasAttachment: false,
        tags: [],
      }),
    ).toContain('http:// 或 https://')

    expect(
      validateResourceForm({
        title: '超长介绍',
        description: 'a'.repeat(RESOURCE_DESCRIPTION_MAX + 1),
        url: 'https://example.com',
        hasAttachment: false,
        tags: [],
      }),
    ).toContain('不能超过')
  })

  it('formatFileSize 与 resourceExcerpt 输出友好文本', () => {
    expect(formatFileSize(512)).toBe('512 B')
    expect(formatFileSize(2048)).toBe('2.0 KB')
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB')
    expect(resourceExcerpt('### 标题\n**简介**：`Vue 3` [文档](https://cn.vuejs.org/)')).toBe('标题 简介：Vue 3 文档')
  })
})
