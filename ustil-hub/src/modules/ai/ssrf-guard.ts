import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { BadRequestException } from '@nestjs/common';

export interface SsrfGuardOptions {
  allowHttp: boolean;
  allowedHosts: string[];
}

/** 判断 IPv4 是否属于回环/私网/链路本地/云元数据/未指定/保留网段 */
export function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata 169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (a >= 224) return true; // multicast & reserved
  return false;
}

/** 判断 IPv6 是否属于回环/未指定/ULA/链路本地/IPv4 映射私网 */
export function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === '::1' || normalized === '::') return true;
  // IPv4-mapped IPv6 ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (normalized.startsWith('::ffff:')) {
    const tail = normalized.slice('::ffff:'.length);
    if (isIP(tail) === 4) return isBlockedIpv4(tail);
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIpv4(ipv4);
      }
    }
    return true;
  }
  const firstGroup = normalized.split(':')[0];
  if (firstGroup) {
    const val = parseInt(firstGroup, 16);
    if (!Number.isFinite(val)) return true;
    if ((val & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
    if ((val & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
    if ((val & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return isBlockedIpv4(ip);
  if (family === 6) return isBlockedIpv6(ip);
  return true;
}

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.tencentyun.com',
  'instance-data',
]);

/**
 * 自定义模型 baseUrl 的 SSRF 防护校验（v13.0 安全红线）：
 * 1. 仅允许 https://（仅 AI_ALLOW_HTTP_BASE_URL=true 时放行 http://）；
 * 2. 禁止内嵌账号密码、禁止本地/内网/云元数据域名；
 * 3. 若配置 AI_ALLOWED_BASE_HOSTS 则校验域名白名单；
 * 4. DNS 解析全部 IPv4/IPv6 地址，任一命中回环/私网/链路本地/云元数据网段即拒绝 400；
 * 5. 返回规范化去除尾部斜杠的 baseUrl；实际请求强制 redirect: 'error' 禁止跟随重定向。
 */
export async function assertSafeAiBaseUrl(
  rawUrl: string,
  options: SsrfGuardOptions,
): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new BadRequestException('请填写模型服务 Base URL');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException('Base URL 格式不正确');
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException('Base URL 不允许携带用户名或密码');
  }

  if (parsed.protocol === 'https:') {
    // allowed
  } else if (parsed.protocol === 'http:' && options.allowHttp) {
    // explicitly allowed in dev
  } else {
    throw new BadRequestException('Base URL 必须以 https:// 开头');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    BLOCKED_HOSTS.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home.arpa')
  ) {
    throw new BadRequestException('Base URL 不允许指向本地或内网地址');
  }

  if (options.allowedHosts.length > 0) {
    const matched = options.allowedHosts.some(
      (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`),
    );
    if (!matched) {
      throw new BadRequestException('Base URL 域名不在站点允许的白名单内');
    }
  }

  const ipFamily = isIP(hostname);
  if (ipFamily !== 0) {
    if (isBlockedIp(hostname)) {
      throw new BadRequestException('Base URL 不允许指向回环、私网或云元数据地址');
    }
  } else {
    let resolved: Array<{ address: string }>;
    try {
      resolved = await lookup(hostname, { all: true });
    } catch {
      throw new BadRequestException('无法解析 Base URL 对应的域名');
    }
    if (resolved.length === 0 || resolved.some((r) => isBlockedIp(r.address))) {
      throw new BadRequestException('Base URL 解析结果指向受限制的内网或元数据地址');
    }
  }

  // 保留路径部分（如 /v1），去掉尾部斜杠
  const normalized = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  return normalized;
}
