import { Global, Module } from '@nestjs/common';
import { RagOutboxService } from './rag-outbox.service';
import { RagRepository } from './rag.repository';

/** 全局轻量出站模块：供各内容/用户服务非阻塞入队 RAG 同步任务，打破业务模块与 RagModule 的依赖环 */
@Global()
@Module({
  providers: [RagRepository, RagOutboxService],
  exports: [RagRepository, RagOutboxService],
})
export class RagOutboxModule {}
