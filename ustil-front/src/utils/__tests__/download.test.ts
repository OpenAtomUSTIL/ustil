import { describe, expect, it } from 'vitest'
import {
  parseContentDispositionFileName,
  repairMojibakeFileName,
  sanitizeDownloadFileName,
} from '../download'
import { fileExtension } from '../upload'

describe('download 与 upload 文件名防乱码处理', () => {
  it('repairMojibakeFileName 修复 Latin-1 误解码 UTF-8 中文乱码，且不误伤正常名称', () => {
    const garbled = Array.from(new TextEncoder().encode('实验报告.pdf'))
      .map((b) => String.fromCharCode(b))
      .join('')
    expect(repairMojibakeFileName(garbled)).toBe('实验报告.pdf')
    expect(repairMojibakeFileName('实验报告.pdf')).toBe('实验报告.pdf')
    expect(repairMojibakeFileName('work-01.pdf')).toBe('work-01.pdf')
    expect(repairMojibakeFileName('résumé.pdf')).toBe('résumé.pdf')
  })

  it('sanitizeDownloadFileName 清理路径、控制符与跨平台非法字符', () => {
    expect(sanitizeDownloadFileName('../../目录/实验报告:1?.pdf')).toBe('实验报告_1_.pdf')
    expect(sanitizeDownloadFileName('C:\\Users\\a\\中文作业.docx')).toBe('中文作业.docx')
    expect(sanitizeDownloadFileName('   ')).toBe('attachment')
    const longName = '报告'.repeat(120) + '.pdf'
    const sanitized = sanitizeDownloadFileName(longName)
    expect(Array.from(sanitized).length).toBeLessThanOrEqual(200)
    expect(sanitized.endsWith('.pdf')).toBe(true)
  })

  it('parseContentDispositionFileName 优先解析 RFC 5987 UTF-8 filename*', () => {
    expect(
      parseContentDispositionFileName(
        'attachment; filename="file.pdf"; filename*=UTF-8\'\'%E5%AE%9E%E9%AA%8C%E6%8A%A5%E5%91%8A.pdf',
      ),
    ).toBe('实验报告.pdf')
    expect(parseContentDispositionFileName('attachment; filename="work.pdf"')).toBe('work.pdf')
    expect(parseContentDispositionFileName(null)).toBeNull()
  })

  it('fileExtension 自动忽略首尾空白', () => {
    expect(fileExtension('  实验报告.PDF  ')).toBe('pdf')
    expect(fileExtension('README')).toBe('')
  })
})
