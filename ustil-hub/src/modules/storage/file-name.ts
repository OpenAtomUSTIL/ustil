/**
 * 上传/下载文件名规范化工具：
 * 1. 修复历史或代理层导致的 Latin-1 误解码 UTF-8 乱码（如 "å®žéªŒæŠ¥å‘Š.pdf" → "实验报告.pdf"），
 *    严格校验无损 UTF-8 往返，绝不误伤合法 ASCII / 法德等 Latin-1 文件名。
 * 2. 清洗路径段、控制字符、空文件名与超长文件名（保留原扩展名）。
 * 3. 生成符合 RFC 6266 / RFC 5987 的 Content-Disposition 响应头，保障中文文件名下载不乱码。
 */

const MAX_FILENAME_CHARS = 200;
const MAX_EXT_CHARS = 12;
const REPLACEMENT_CHAR = String.fromCharCode(0xfffd);
// 控制字符（C0/DEL）与双向文本控制符（防响应头注入与欺骗扩展名）
const CONTROL_CHARS_RE = new RegExp('[\\x00-\\x1f\\x7f\\u200e\\u200f\\u202a-\\u202e]', 'g');

function decodeLatin1AsUtf8IfValid(input: string): string | null {
  if (!input) return null;
  let hasHighByte = false;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code > 0xff) return null;
    if (code >= 0x80) hasHighByte = true;
  }
  if (!hasHighByte) return null;

  const rawBytes = Buffer.from(input, 'latin1');
  const decoded = rawBytes.toString('utf8');
  // 含替换符或无法无损往返说明原始字节并非合法 UTF-8，保持原样不误修
  if (decoded.includes(REPLACEMENT_CHAR)) return null;
  if (!Buffer.from(decoded, 'utf8').equals(rawBytes)) return null;
  if (decoded.length >= input.length) return null;
  return decoded;
}

function hasNonLatin1Char(input: string): boolean {
  for (let i = 0; i < input.length; i++) {
    if (input.charCodeAt(i) > 0xff) return true;
  }
  return false;
}

/** 修复 Latin-1 误解码 UTF-8 导致的文件名乱码（最多尝试两层，兼容双重编码） */
export function repairMojibakeFileName(raw: string): string {
  const original = raw ?? '';
  let current = original;
  for (let pass = 0; pass < 2; pass++) {
    const next = decodeLatin1AsUtf8IfValid(current);
    if (!next || next === current) break;
    current = next;
  }
  // 仅在最终结果确实还原出非 Latin-1 的 Unicode 字符（中文/日文/韩文/Emoji 等）时才替换，绝不误伤合法 Latin-1 名称
  return current !== original && hasNonLatin1Char(current) ? current : original;
}

/** 清洗并规范化原始文件名（修复乱码 + 剥离路径/控制字符 + 兜底 + 限长保扩展名） */
export function sanitizeOriginalFileName(rawName: string, fallbackExt = ''): string {
  let name = repairMojibakeFileName(rawName ?? '');
  // 剥离路径段（防目录穿越，同时兼容 Unix / 与 Windows \）
  const segments = name.split(/[\\/]+/);
  name = (segments[segments.length - 1] ?? '').trim();
  // 去除控制字符与双向文本控制符（防响应头注入与欺骗扩展名）
  name = name.replace(CONTROL_CHARS_RE, '').trim();
  // 去除首尾点号
  name = name.replace(/^\.+|\.+$/g, '').trim();

  const cleanExt = fallbackExt.replace(/^\.+/, '').toLowerCase();
  if (!name) {
    return cleanExt ? `file.${cleanExt}` : 'file';
  }

  // 按 Unicode 码点限长，保留原扩展名且避免拆散代理对（如 emoji）
  const chars = Array.from(name);
  if (chars.length > MAX_FILENAME_CHARS) {
    const dotIdx = name.lastIndexOf('.');
    const extPart =
      dotIdx > 0 && name.length - dotIdx <= MAX_EXT_CHARS + 1 ? name.slice(dotIdx) : '';
    const stemPart = extPart ? name.slice(0, dotIdx) : name;
    const extChars = Array.from(extPart);
    const stemChars = Array.from(stemPart);
    const keepStem = Math.max(1, MAX_FILENAME_CHARS - extChars.length);
    name = stemChars.slice(0, keepStem).join('').trim() + extPart;
  }

  return name || (cleanExt ? `file.${cleanExt}` : 'file');
}

/** RFC 5987 attr-char 编码 */
function encodeRfc5987ValueChars(value: string): string {
  return encodeURIComponent(value).replace(/['()*]/g, (c) =>
    '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}

/** 生成纯 ASCII 安全回退文件名（兼容严格 HTTP 客户端与旧浏览器） */
function toAsciiFallbackFileName(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  const ext =
    dotIdx > 0 && /^\.[A-Za-z0-9]{1,10}$/.test(fileName.slice(dotIdx))
      ? fileName.slice(dotIdx)
      : '';
  const stem = ext ? fileName.slice(0, dotIdx) : fileName;
  const asciiStem = stem
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\\]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${asciiStem || 'file'}${ext}`;
}

/** 构造标准 Content-Disposition（同时提供 ASCII 回退与 UTF-8 filename*，兼容中文文件名） */
export function buildContentDisposition(
  disposition: 'attachment' | 'inline',
  rawFileName: string,
  fallbackExt = '',
): string {
  const safeName = sanitizeOriginalFileName(rawFileName, fallbackExt);
  const asciiName = toAsciiFallbackFileName(safeName);
  const encodedName = encodeRfc5987ValueChars(safeName);
  return `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`;
}
