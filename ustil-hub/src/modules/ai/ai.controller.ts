import { Body, Controller, Delete, Get, HttpCode, HttpException, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentAuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role, Roles } from '../../common/decorators/roles.decorator';
import { AiChatService } from './ai-chat.service';
import { AiConfigService } from './ai-config.service';
import { AiQuotaService } from './ai-quota.service';
import { AiConversationsQueryDto, AiChatDto } from './dto/ai.dto';

function extractErrorMessage(err: unknown): string {
  if (err instanceof HttpException) {
    const resp = err.getResponse();
    if (typeof resp === 'string') return resp;
    if (resp && typeof resp === 'object' && 'message' in resp) {
      const msg = (resp as { message?: unknown }).message;
      if (typeof msg === 'string') return msg;
      if (Array.isArray(msg)) return msg.join('；');
    }
    return err.message;
  }
  return err instanceof Error ? err.message : '对话生成失败';
}

@Controller('ai')
@Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)
export class AiController {
  constructor(
    private readonly aiChatService: AiChatService,
    private readonly aiConfigService: AiConfigService,
    private readonly aiQuotaService: AiQuotaService,
  ) {}

  @Post('chat')
  async chat(
    @CurrentUser() user: CurrentAuthUser,
    @Body() dto: AiChatDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (dto.stream) {
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const sendEvent = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        await this.aiChatService.chat(user, dto, {
          meta: (payload) => sendEvent('meta', payload),
          delta: (text) => sendEvent('delta', { text }),
          done: (payload) => sendEvent('done', payload),
        });
      } catch (err) {
        sendEvent('error', { message: extractErrorMessage(err) });
      } finally {
        res.end();
      }
      return;
    }

    return this.aiChatService.chat(user, dto);
  }

  @Get('conversations')
  listConversations(@CurrentUser() user: CurrentAuthUser, @Query() query: AiConversationsQueryDto) {
    return this.aiChatService.listConversations(user, query.page, query.pageSize);
  }

  @Get('conversations/:id')
  getConversation(@CurrentUser() user: CurrentAuthUser, @Param('id') id: string) {
    return this.aiChatService.getConversation(user, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async deleteConversation(@CurrentUser() user: CurrentAuthUser, @Param('id') id: string): Promise<void> {
    await this.aiChatService.deleteConversation(user, id);
  }

  @Delete('conversations')
  clearConversations(@CurrentUser() user: CurrentAuthUser) {
    return this.aiChatService.clearConversations(user);
  }

  @Get('quota')
  quota(@CurrentUser() user: CurrentAuthUser) {
    this.aiQuotaService.assertNotVisitor(user);
    return this.aiConfigService.getQuotaSnapshot(user);
  }
}
