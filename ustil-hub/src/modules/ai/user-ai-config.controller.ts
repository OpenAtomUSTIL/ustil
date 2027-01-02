import { Body, Controller, Delete, Get, Post, Put, Query } from '@nestjs/common';
import { CurrentAuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role, Roles } from '../../common/decorators/roles.decorator';
import { AiConfigService } from './ai-config.service';
import { AiUsageQueryDto, TestAiConfigDto, UpdateAiConfigDto } from './dto/ai.dto';

/** 个人 AI 助手配置与用量接口（VISITOR 完全禁用，一律 403） */
@Controller('users/me')
@Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)
export class UserAiConfigController {
  constructor(private readonly aiConfigService: AiConfigService) {}

  @Get('ai-config')
  getConfig(@CurrentUser() user: CurrentAuthUser) {
    return this.aiConfigService.getUserConfig(user);
  }

  @Put('ai-config')
  updateConfig(@CurrentUser() user: CurrentAuthUser, @Body() dto: UpdateAiConfigDto) {
    return this.aiConfigService.updateConfig(user, dto);
  }

  @Post('ai-config/test')
  testConnection(@CurrentUser() user: CurrentAuthUser, @Body() dto: TestAiConfigDto) {
    return this.aiConfigService.testConnection(user, dto);
  }

  @Get('ai-usage')
  getUsage(@CurrentUser() user: CurrentAuthUser, @Query() query: AiUsageQueryDto) {
    return this.aiConfigService.getUserUsage(user, query.days);
  }

  @Delete('ai-usage')
  clearUsage(@CurrentUser() user: CurrentAuthUser) {
    return this.aiConfigService.clearHistory(user);
  }
}
