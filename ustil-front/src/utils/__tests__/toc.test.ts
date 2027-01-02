// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '../markdown'
import { extractMarkdownHeadings } from '../toc'

describe('extractMarkdownHeadings & renderMarkdown heading anchors', () => {
  it('提取 h2/h3 标题并跳过代码块内的 # 注释', () => {
    const md = [
      '# 一级标题（不进 TOC）',
      '',
      '## 背景与目标',
      '正文内容',
      '```bash',
      '# 这是 shell 注释，不应入目录',
      '## 代码块内二级标题，不应入目录',
      '```',
      '### 详细**实现**与[文档](https://example.com)',
      '## 总结',
    ].join('\n')

    const headings = extractMarkdownHeadings(md)
    expect(headings).toEqual([
      { id: 'md-heading-0', level: 2, text: '背景与目标' },
      { id: 'md-heading-1', level: 3, text: '详细实现与文档' },
      { id: 'md-heading-2', level: 2, text: '总结' },
    ])
  })

  it('renderMarkdown 非预览模式生成的 h2/h3 id 与 extractMarkdownHeadings 一致', () => {
    const md = '## 第一节\n\n### 小节 A\n\n正文'
    const html = renderMarkdown(md)
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
    const renderedIds = Array.from(doc.querySelectorAll('h2, h3')).map((el) => el.id)
    expect(renderedIds).toEqual(extractMarkdownHeadings(md).map((h) => h.id))
  })
})
