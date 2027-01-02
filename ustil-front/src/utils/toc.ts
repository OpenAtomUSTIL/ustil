/* Markdown 目录提取（纯函数，提取 h2 / h3 标题并跳过代码块，与 MarkdownBody 渲染的 md-heading-N 锚点一一对应） */

export interface TocHeading {
  id: string
  level: 2 | 3
  text: string
}

function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+#+\s*$/, '')
    .trim()
}

export function extractMarkdownHeadings(source: string): TocHeading[] {
  if (!source) return []
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const headings: TocHeading[] = []
  let inFence = false
  let fenceChar = ''
  let fenceLen = 0
  let seq = 0

  for (const line of lines) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fenceMatch) {
      const marker = fenceMatch[1]
      if (!inFence) {
        inFence = true
        fenceChar = marker[0]
        fenceLen = marker.length
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false
        fenceChar = ''
        fenceLen = 0
      }
      continue
    }
    if (inFence) continue

    const headingMatch = /^\s{0,3}(#{2,3})\s+(.+?)\s*$/.exec(line)
    if (!headingMatch) continue
    const level = headingMatch[1].length as 2 | 3
    const text = stripInlineMarkdown(headingMatch[2])
    if (!text) continue
    headings.push({ id: `md-heading-${seq}`, level, text })
    seq += 1
  }

  return headings
}
