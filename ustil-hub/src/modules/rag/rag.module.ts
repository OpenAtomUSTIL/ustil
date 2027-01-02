import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../config/configuration';
import { AnnouncementsModule } from '../announcements/announcements.module';
import { ArticlesModule } from '../articles/articles.module';
import { AssignmentsModule } from '../assignments/assignments.module';
import { AuditModule } from '../audit/audit.module';
import { IssuesModule } from '../issues/issues.module';
import { ResourcesModule } from '../resources/resources.module';
import { AdminRagController } from './admin-rag.controller';
import { RagSourceLoaderService } from './rag-source-loader.service';
import { RagService } from './rag.service';
import { RagSyncService } from './rag-sync.service';
import { BailianRagStore } from './stores/bailian-rag.store';
import { NoopRagStore } from './stores/noop-rag.store';
import { RAG_STORE, RagStore } from './rag.types';

@Module({
  imports: [
    ArticlesModule,
    AnnouncementsModule,
    IssuesModule,
    ResourcesModule,
    AssignmentsModule,
    AuditModule,
  ],
  controllers: [AdminRagController],
  providers: [
    RagSourceLoaderService,
    RagSyncService,
    RagService,
    BailianRagStore,
    NoopRagStore,
    {
      provide: RAG_STORE,
      useFactory: (
        configService: ConfigService,
        bailianStore: BailianRagStore,
        noopStore: NoopRagStore,
      ): RagStore => {
        const driver = configService.get<AppConfig['rag']>('app.rag')?.driver ?? 'none';
        return driver === 'bailian' ? bailianStore : noopStore;
      },
      inject: [ConfigService, BailianRagStore, NoopRagStore],
    },
  ],
  exports: [RagService, RagSyncService],
})
export class RagModule {}
