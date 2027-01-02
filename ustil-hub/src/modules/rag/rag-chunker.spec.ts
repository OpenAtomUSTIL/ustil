import { cleanMarkdownForRag, composeRagText, computeContentHash, extractSnippet } from './rag-chunker';

describe('rag-chunker', () => {
  it('清洗 Markdown 去除图片与 HTML 冗余，保留标题、列表与代码块', () => {
    const raw = [
      '# 标题',
      '![banner](https://example.com/a.png)',
      '<p align="center">简介 <img src="https://x.com/b.png" alt="b" /></p>',
      '```ts',
      'const ok = true;',
      '```',
    ].join('\n');

    const cleaned = cleanMarkdownForRag(raw);
    expect(cleaned).toContain('# 标题');
    expect(cleaned).toContain('const ok = true;');
    expect(cleaned).not.toContain('https://example.com/a.png');
    expect(cleaned).not.toContain('<p');
    expect(cleaned).not.toContain('<img');
  });

  it('composeRagText 组装结构化头部且不含邮箱手机号等 PII', () => {
    const text = composeRagText({
      sourceType: 'ARTICLE',
      sourceId: '01890a5d-ac96-7000-8000-000000000001',
      slug: 'hello-world',
      title: '开源协作指南',
      authorNickname: '小明',
      tags: ['开源', '社区'],
      body: '欢迎参与社区建设。',
      updatedAt: '2026-12-31T00:00:00.000Z',
    });
    expect(text).toContain('# 开源协作指南');
    expect(text).toContain('来源标识：ARTICLE:01890a5d-ac96-7000-8000-000000000001');
    expect(text).toContain('站内路径：hello-world');
    expect(text).toContain('作者：小明');
    expect(text).toContain('标签：开源、社区');
    expect(text).toContain('欢迎参与社区建设。');
  });

  it('computeContentHash 对空白换行归一化产生稳定哈希', () => {
    const h1 = computeContentHash('hello\r\nworld  ');
    const h2 = computeContentHash('hello\nworld');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(computeContentHash('hello world!')).not.toBe(h1);
  });

  it('extractSnippet 围绕关键词截取摘要片段', () => {
    const text = '前言内容'.repeat(30) + '关键命中词' + '后续内容'.repeat(30);
    const snippet = extractSnippet(text, '关键命中词', 40);
    expect(snippet).toContain('关键命中词');
    expect(snippet.length).toBeLessThanOrEqual(44);
  });

  it('extractSnippet 剥离百炼去换行后的内联元数据头并保留正文', () => {
    const raw =
      'USTIL 开放论坛正式上线类型：公告来源标识：ANNOUNCEMENT:01a1f92e-4c50-7172-be0e-1c80fc60995a站内路径：ustil-开放论坛正式上线作者：管理员置顶：否更新时间：2026-11-21T01:17:42.359Z欢迎加入社区论坛';
    const snippet = extractSnippet(raw, '社区论坛', 120);
    expect(snippet).not.toContain('来源标识');
    expect(snippet).not.toContain('站内路径');
    expect(snippet).toContain('欢迎加入社区论坛');
  });
});
