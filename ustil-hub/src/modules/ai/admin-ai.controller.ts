import { Body, Controller, Get, Put } from '@nestjs/common';
import { CurrentAuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role, Roles } from '../../common/decorators/roles.decorator';
import { AiAdminService } from './ai-admin.service';
import { UpdateAdminAiQuotasDto } from './dto/ai.dto';

/** 管理后台 AI 治理接口（WHEEL / ADMIN 可访问；VISITOR / MEMBER / ALUMNI 403） */
@Controller('admin/ai')
@Roles(Role.WHEEL, Role.ADMIN)
export class AdminAiController {
  constructor(private readonly aiAdminService: AiAdminService) {}

  @Get('quotas')
  getQuotas() {
    return this.aiAdminService.getQuotas();
  }

  @Put('quotas')
  updateQuotas(@CurrentUser() user: CurrentAuthUser, @Body() dto: UpdateAdminAiQuotasDto) {
    return this.aiAdminService.updateQuotas(user, dto);
  }

  @Get('stats')
  getStats() {
    return this.aiAdminService.getStats();
  }
}
