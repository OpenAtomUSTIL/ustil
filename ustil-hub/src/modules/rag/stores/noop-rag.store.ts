import { Injectable } from '@nestjs/common';
import { RagDocumentInput, RagHealthView, RagSearchHit, RagStore, RagSourceType, RagVisibility } from '../rag.types';

/** 空驱动（RAG_DRIVER=none）：开发/测试/未配置阿里云百炼时安全跳过外部调用，检索由 RagService 自动降级至站内关键词 */
@Injectable()
export class NoopRagStore implements RagStore {
  readonly driver = 'none' as const;

  async upsertDocument(_input: RagDocumentInput): Promise<{ externalDocId: string; chunkCount: number }> {
    return { externalDocId: '', chunkCount: 0 };
  }

  async removeDocument(_docKey: string): Promise<void> {
    return;
  }

  async search(
    _query: string,
    _opts: { visibility: RagVisibility[]; topK: number; sourceTypes?: RagSourceType[] },
  ): Promise<RagSearchHit[]> {
    return [];
  }

  async health(): Promise<RagHealthView> {
    return {
      driver: 'none',
      ok: true,
      detail: 'RAG 驱动未启用（RAG_DRIVER=none），检索自动使用站内关键词模式',
      checkedAt: new Date().toISOString(),
    };
  }
}
