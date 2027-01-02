/* RAG 存量回填脚本（v13.0 阶段二，幂等）
   用法：
     pnpm backfill:rag                        # 全量扫描并入队增量同步（未变更 contentHash 自动跳过）
     pnpm backfill:rag -- --dry-run           # 仅统计待同步与跳过条数，不写库
     pnpm backfill:rag -- --type=ARTICLE      # 仅回填指定类型（ARTICLE|ANNOUNCEMENT|ISSUE|ISSUE_REPLY|RESOURCE|ASSIGNMENT）
   说明：
     遵守 AGENTS.md §8，不在应用启动时自动执行迁移；本脚本仅将有效可见内容写入 rag_sync_tasks 出站表，
     实际外部百炼调用由 SchedulerService 分批消费，支持断点续传与失败重试。 */

import { readFileSync } from 'fs';
import { resolve } from 'path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { RagSyncService } from '../modules/rag/rag-sync.service';
import { RagSourceType } from '../db/schema';
import { ALL_RAG_SOURCE_TYPES } from '../modules/rag/rag.types';

function loadLocalEnv(): void {
  try {
    const content = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = eqIndex > 0 ? trimmed.slice(eqIndex + 1).trim() : '';
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    // 无本地 .env 时依赖运行环境真实环境变量
  }
}

function parseArgs(argv: string[]): { dryRun: boolean; sourceType?: RagSourceType } {
  let dryRun = false;
  let sourceType: RagSourceType | undefined;
  for (const arg of argv) {
    if (arg === '--' || !arg) continue;
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--type=')) {
      const raw = arg.slice('--type='.length).trim().toUpperCase() as RagSourceType;
      if (!ALL_RAG_SOURCE_TYPES.includes(raw)) {
        throw new Error(`不支持的 --type 值：${raw}（可选：${ALL_RAG_SOURCE_TYPES.join('|')}）`);
      }
      sourceType = raw;
    }
  }
  return { dryRun, sourceType };
}

async function main(): Promise<void> {
  loadLocalEnv();
  const { dryRun, sourceType } = parseArgs(process.argv.slice(2));
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const ragSyncService = app.get(RagSyncService);
    const result = await ragSyncService.backfill({ dryRun, sourceType });
    process.stdout.write(
      JSON.stringify(
        {
          dryRun: result.dryRun,
          enqueued: result.enqueued,
          skippedUnchanged: result.skippedUnchanged,
          totalScanned: result.totalScanned,
          byType: result.byType,
        },
        null,
        2,
      ) + '\n',
    );
  } finally {
    await app.close();
  }
  // @nestjs/schedule 的定时器与 BullMQ 连接可能仍持有句柄，脚本完成后显式退出
  process.exit(0);
}

main().catch((err) => {
  process.stderr.write(`backfill-rag failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
