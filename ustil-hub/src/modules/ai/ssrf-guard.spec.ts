import { BadRequestException } from '@nestjs/common';
import { assertSafeAiBaseUrl, isBlockedIp } from './ssrf-guard';

describe('ssrf-guard', () => {
  const defaultOpts = { allowHttp: false, allowedHosts: [] as string[] };

  it('拦截全部回环、私网、链路本地与云元数据 IP', () => {
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('10.0.0.5')).toBe(true);
    expect(isBlockedIp('172.16.0.1')).toBe(true);
    expect(isBlockedIp('192.168.1.1')).toBe(true);
    expect(isBlockedIp('169.254.169.254')).toBe(true);
    expect(isBlockedIp('0.0.0.0')).toBe(true);
    expect(isBlockedIp('::1')).toBe(true);
    expect(isBlockedIp('fc00::1')).toBe(true);
    expect(isBlockedIp('fe80::1')).toBe(true);
    expect(isBlockedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIp('8.8.8.8')).toBe(false);
  });

  it('默认拒绝 http://、回环/私网/元数据地址、localhost 与内嵌凭证', async () => {
    const blocked = [
      'http://127.0.0.1:5432',
      'http://169.254.169.254/latest/meta-data/',
      'https://127.0.0.1/v1',
      'https://10.0.0.1/v1',
      'https://172.16.0.5/v1',
      'https://192.168.1.10/v1',
      'https://169.254.169.254/v1',
      'https://[::1]/v1',
      'http://localhost:3000/v1',
      'https://localhost/v1',
      'https://pg.local/v1',
      'https://metadata.google.internal/v1',
      'https://user:pass@example.com/v1',
    ];
    for (const url of blocked) {
      await expect(assertSafeAiBaseUrl(url, defaultOpts)).rejects.toThrow(BadRequestException);
    }
  });

  it('合法公网 https 地址通过并去除尾部斜杠；白名单模式拦截非白名单域名', async () => {
    const ok = await assertSafeAiBaseUrl('https://8.8.8.8/v1///', defaultOpts);
    expect(ok).toBe('https://8.8.8.8/v1');

    // 白名单包含 8.8.8.8 时通过，否则拒绝
    await expect(
      assertSafeAiBaseUrl('https://8.8.8.8/v1', { allowHttp: false, allowedHosts: ['8.8.8.8'] }),
    ).resolves.toBe('https://8.8.8.8/v1');
    await expect(
      assertSafeAiBaseUrl('https://1.1.1.1/v1', { allowHttp: false, allowedHosts: ['8.8.8.8'] }),
    ).rejects.toThrow(BadRequestException);
  });
});
