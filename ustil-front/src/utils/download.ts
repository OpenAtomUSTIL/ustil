import { assignmentsApi } from '@/api/request'

const MAX_FILENAME_CHARS = 200
const MAX_EXT_CHARS = 12
const REPLACEMENT_CHAR = String.fromCharCode(0xfffd)

function stripControlChars(input: string): string {
  let out = ''
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    // 跳过 C0 控制符（0x00-0x1f）、DEL（0x7f）及双向文本控制符
    if (code <= 0x1f || code === 0x7f || code === 0x200e || code === 0x200f || (code >= 0x202a && code <= 0x202e)) {
      continue
    }
    out += input[i]
  }
  return out
}

function decodeLatin1AsUtf8IfValid(input: string): string | null {
  if (!input) return null
  let hasHighByte = false
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    if (code > 0xff) return null
    if (code >= 0x80) hasHighByte = true
  }
  if (!hasHighByte) return null

  // 将 Latin-1 逐字符还原为原始字节并按 UTF-8 解码
  const bytes = new Uint8Array(input.length)
  for (let i = 0; i < input.length; i++) {
    bytes[i] = input.charCodeAt(i)
  }
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (decoded.includes(REPLACEMENT_CHAR)) return null
  if (decoded.length >= input.length) return null
  return decoded
}

function hasNonLatin1Char(input: string): boolean {
  for (let i = 0; i < input.length; i++) {
    if (input.charCodeAt(i) > 0xff) return true
  }
  return false
}

/** 修复历史/代理层导致的 Latin-1 误解码 UTF-8 乱码文件名（如 "å®žéªŒæŠ¥å‘Š.pdf" → "实验报告.pdf"） */
export function repairMojibakeFileName(raw: string): string {
  const original = raw ?? ''
  let current = original
  for (let pass = 0; pass < 2; pass++) {
    try {
      const next = decodeLatin1AsUtf8IfValid(current)
      if (!next || next === current) break
      current = next
    } catch {
      // fatal 解码失败说明并非合法 UTF-8 字节序列，保留原值不误伤
      break
    }
  }
  return current !== original && hasNonLatin1Char(current) ? current : original
}

/** 清洗下载文件名：修复乱码、剥离路径与控制符、替换跨平台非法字符、限长保扩展名 */
export function sanitizeDownloadFileName(rawName: string, fallback = 'attachment'): string {
  let name = repairMojibakeFileName(rawName ?? '')
  const segments = name.split(/[\\/]+/)
  name = (segments[segments.length - 1] ?? '').trim()
  name = stripControlChars(name)
  // 替换 Windows / macOS 文件系统非法字符，保留点号（扩展名）
  name = name.replace(/[:*?"<>|]/g, '_').replace(/^\.+|\.+$/g, '').trim()

  if (!name) return fallback

  const chars = Array.from(name)
  if (chars.length > MAX_FILENAME_CHARS) {
    const dotIdx = name.lastIndexOf('.')
    const extPart =
      dotIdx > 0 && name.length - dotIdx <= MAX_EXT_CHARS + 1 ? name.slice(dotIdx) : ''
    const stemPart = extPart ? name.slice(0, dotIdx) : name
    const extChars = Array.from(extPart)
    const stemChars = Array.from(stemPart)
    const keepStem = Math.max(1, MAX_FILENAME_CHARS - extChars.length)
    name = stemChars.slice(0, keepStem).join('').trim() + extPart
  }

  return name || fallback
}

/** 从 Content-Disposition 响应头解析文件名（优先 RFC 5987 filename*=UTF-8''，回退 filename="..."） */
export function parseContentDispositionFileName(header: string | null): string | null {
  if (!header) return null

  const utf8Match = /filename\*\s*=\s*UTF-8''([^;\s]+)/i.exec(header)
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim())
      if (decoded) return decoded
    } catch {
      // 解码失败继续回退普通 filename
    }
  }

  const quotedMatch = /filename\s*=\s*"((?:\\.|[^"])*)"/i.exec(header)
  if (quotedMatch?.[1]) {
    const unescaped = quotedMatch[1].replace(/\\(.)/g, '$1').trim()
    if (unescaped) return repairMojibakeFileName(unescaped)
  }

  const plainMatch = /filename\s*=\s*([^;\s]+)/i.exec(header)
  if (plainMatch?.[1]) {
    const plain = plainMatch[1].trim()
    if (plain) return repairMojibakeFileName(plain)
  }

  return null
}

/** 附件下载：走 request.ts 下载通道（续期/错误统一），Blob → a[download] */
export async function downloadAttachmentFile(id: string, fileName: string): Promise<void> {
  const { blob, contentDisposition } = await assignmentsApi.downloadAttachment(id)
  const headerName = parseContentDispositionFileName(contentDisposition)
  const resolvedName = fileName?.trim()
    ? sanitizeDownloadFileName(fileName)
    : sanitizeDownloadFileName(headerName ?? '', 'attachment')

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = resolvedName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
