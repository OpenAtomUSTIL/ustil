/* 附件原始文件名乱码修复脚本（幂等）
   用法：pnpm repair:filenames（先 pnpm build；可传 -- --dry-run 仅预览不落库）
   行为：扫描 attachments.original_name，将历史保存的 Latin-1 误解码 UTF-8 乱码或
        含控制字符/路径段的文件名规范化后回写数据库。 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { eq } from 'drizzle-orm';
import { db, type Database } from '../db';
import { attachments } from '../db/schema';
import { sanitizeOriginalFileName } from '../modules/storage/file-name';

function loadLocalEnv(): void {
  try {
    const content = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    // 无 .env 时依赖真实环境变量
  }
}

export async function repairAttachmentFileNames(
  database: Database,
  options: { dryRun?: boolean } = {},
): Promise<{ scanned: number; repaired: number }> {
  const dryRun = options.dryRun ?? false;
  const rows = await database
    .select({ id: attachments.id, key: attachments.key, originalName: attachments.originalName })
    .from(attachments);

  let repaired = 0;
  for (const row of rows) {
    const ext = row.key.split('.').pop()?.toLowerCase() ?? '';
    const normalized = sanitizeOriginalFileName(row.originalName, ext);
    if (normalized === row.originalName) continue;
    repaired += 1;
    if (!dryRun) {
      await database
        .update(attachments)
        .set({ originalName: normalized })
        .where(eq(attachments.id, row.id));
    }
  }
  console.log(
    `[repair:filenames] ${dryRun ? '[预览模式] ' : ''}完成：扫描 ${rows.length} 行，${dryRun ? '待修复' : '已修复'} ${repaired} 行`,
  );
  return { scanned: rows.length, repaired };
}

if (require.main === module) {
  loadLocalEnv();
  const dryRun = process.argv.includes('--dry-run');
  repairAttachmentFileNames(db, { dryRun }).catch(() => {
    console.error('[repair:filenames] 修复失败，请检查数据库连接与权限');
    process.exit(1);
  });
}
