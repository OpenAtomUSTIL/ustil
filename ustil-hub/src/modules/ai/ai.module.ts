import { Module, OnModuleInit } from '@nestjs/common';
import { redisProvider } from '../../db/redis';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { AnnouncementsModule } from '../announcements/announcements.module';
import { ArticlesModule } from '../articles/articles.module';
import { AssignmentsModule } from '../assignments/assignments.module';
import { AuditModule } from '../audit/audit.module';
import { IssuesModule } from '../issues/issues.module';
import { RagModule } from '../rag/rag.module';
import { ResourcesModule } from '../resources/resources.module';
import { AiAdminService } from './ai-admin.service';
import { AiChatService } from './ai-chat.service';
import { AiConfigService } from './ai-config.service';
import { AiController } from './ai.controller';
import { AiQuotaService } from './ai-quota.service';
import { AiRepository } from './ai.repository';
import { AdminAiController } from './admin-ai.controller';
import { OpenAiCompatProvider } from './providers/openai-compat.provider';
import { LLM_PROVIDER } from './ai.types';
import { UserAiConfigController } from './user-ai-config.controller';
import { UsersService } from '../users/users.service';

@Module({
  imports: [
    CryptoModule,
    AuditModule,
    RagModule,
    ArticlesModule,
    IssuesModule,
    AnnouncementsModule,
    AssignmentsModule,
    ResourcesModule,
  ],
  controllers: [AiController, UserAiConfigController, AdminAiController],
  providers: [
    redisProvider,
    AiRepository,
    AiQuotaService,
    AiConfigService,
    AiChatService,
    AiAdminService,
    OpenAiCompatProvider,
    { provide: LLM_PROVIDER, useExisting: OpenAiCompatProvider },
  ],
  exports: [AiChatService, AiConfigService, AiQuotaService],
})
export class AiModule implements OnModuleInit {
  constructor(
    private readonly aiConfigService: AiConfigService,
    private readonly usersService: UsersService,
  ) {}

  onModuleInit(): void {
    this.aiConfigService.setCryptoIdResolver((userId) => this.usersService.getCryptoId(userId));
  }
}
