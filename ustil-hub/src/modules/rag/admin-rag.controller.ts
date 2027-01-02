import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentAuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role, Roles } from '../../common/decorators/roles.decorator';
import { urlPathForSource } from './rag.types';
import { RagService } from './rag.service';
import { RagSyncService } from './rag-sync.service';
import { RagRebuildDto, RagRecordIdParamDto, RagRecordsQueryDto, RagTestSearchDto } from './dto/rag.dto';

@Controller('admin/rag')
@Roles(Role.WHEEL, Role.ADMIN)
export class AdminRagController {
  constructor(
    private readonly ragSyncService: RagSyncService,
    private readonly ragService: RagService,
  ) {}

  @Get('status')
  status() {
    return this.ragSyncService.getStatus();
  }

  @Get('records')
  records(@Query() query: RagRecordsQueryDto) {
    return this.ragSyncService.listRecords(query);
  }

  @Post('records/:id/retry')
  async retry(@Param() params: RagRecordIdParamDto, @CurrentUser() user: CurrentAuthUser) {
    return this.ragSyncService.retryRecord(params.id, user);
  }

  @Post('rebuild')
  @HttpCode(200)
  rebuild(@Body() dto: RagRebuildDto, @CurrentUser() user: CurrentAuthUser) {
    return this.ragSyncService.rebuild(dto.sourceType, user);
  }

  @Post('test-search')
  @HttpCode(200)
  async testSearch(@Body() dto: RagTestSearchDto) {
    const result = await this.ragService.search(dto.query, {
      role: dto.role,
      topK: dto.topK,
      sourceTypes: dto.sourceTypes,
    });
    return {
      role: dto.role,
      query: dto.query,
      degraded: result.degraded,
      degradedReason: result.degradedReason,
      message: result.message,
      hits: result.hits.map((hit) => ({
        ...hit,
        urlPath: urlPathForSource(hit.sourceType, hit.slug),
      })),
    };
  }
}
