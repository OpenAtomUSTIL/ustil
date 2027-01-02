import { Injectable, Logger } from '@nestjs/common';
import { RagSourceType, RagVisibility } from '../../db/schema';
import { docKeyOf, visibilityForSourceType } from './rag.types';
import { EnqueueTaskInput, RagRepository } from './rag.repository';

/**
 * 轻量全局 RAG 出站入队服务（零业务模块依赖，避免模块循环引用）。
 * 所有方法内部捕获异常并记告警，绝不阻塞主业务写请求。
 */
@Injectable()
export class RagOutboxService {
  private readonly logger = new Logger(RagOutboxService.name);

  constructor(private readonly ragRepository: RagRepository) {}

  async enqueueUpsert(sourceType: RagSourceType, sourceId: string): Promise<void> {
    await this.safeEnqueue([
      {
        docKey: docKeyOf(sourceType, sourceId),
        sourceType,
        sourceId,
        action: 'UPSERT',
        visibility: visibilityForSourceType(sourceType),
      },
    ]);
  }

  async enqueueDelete(
    sourceType: RagSourceType,
    sourceId: string,
    visibility?: RagVisibility,
  ): Promise<void> {
    await this.safeEnqueue([
      {
        docKey: docKeyOf(sourceType, sourceId),
        sourceType,
        sourceId,
        action: 'DELETE',
        visibility: visibility ?? visibilityForSourceType(sourceType),
      },
    ]);
  }

  async enqueueBulk(items: Array<{ sourceType: RagSourceType; sourceId: string; action: 'UPSERT' | 'DELETE' }>): Promise<void> {
    if (items.length === 0) return;
    const tasks: EnqueueTaskInput[] = items.map((item) => ({
      docKey: docKeyOf(item.sourceType, item.sourceId),
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      action: item.action,
      visibility: visibilityForSourceType(item.sourceType),
    }));
    await this.safeEnqueue(tasks);
  }

  private async safeEnqueue(tasks: EnqueueTaskInput[]): Promise<void> {
    try {
      await this.ragRepository.enqueueTasks(tasks);
    } catch (err) {
      this.logger.warn(
        `rag outbox enqueue failed (non-blocking): ${err instanceof Error ? err.message : 'unknown'}`,
      );
    }
  }
}
