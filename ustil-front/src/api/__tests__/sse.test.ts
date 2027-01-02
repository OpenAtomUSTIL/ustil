import { describe, expect, it } from 'vitest'
import { parseSseChunk } from '../request'

describe('parseSseChunk', () => {
  it('解析完整 SSE 事件块并保留未完成的尾部缓冲', () => {
    const raw = 'event: meta\ndata: {"conversationId":"c1"}\n\nevent: delta\ndata: {"text":"你好"}\n\nevent: delta\ndata: {"tex'
    const { events, rest } = parseSseChunk(raw)
    expect(events).toEqual([
      { event: 'meta', data: '{"conversationId":"c1"}' },
      { event: 'delta', data: '{"text":"你好"}' },
    ])
    expect(rest).toBe('event: delta\ndata: {"tex')
  })

  it('兼容 CRLF 换行格式', () => {
    const raw = 'event: done\r\ndata: {"messageId":"m1"}\r\n\r\n'
    const { events, rest } = parseSseChunk(raw)
    expect(events).toEqual([{ event: 'done', data: '{"messageId":"m1"}' }])
    expect(rest).toBe('')
  })
})
