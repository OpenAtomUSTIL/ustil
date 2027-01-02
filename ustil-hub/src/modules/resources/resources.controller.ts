import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentAuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role, Roles } from '../../common/decorators/roles.decorator';
import { fileUploadInterceptor } from '../../common/interceptors/file-upload.interceptor';
import { uuidParamPipe } from '../../common/pipes/uuid-param.pipe';
import { buildContentDisposition } from '../storage/file-name';
import { UploadedFileInput } from '../storage/uploads.service';
import {
  CreateResourceDto,
  PinResourceDto,
  ResourcePendingQueryDto,
  ReviewResourceDto,
  UpdateResourceDto,
} from './dto/resources.dto';
import { ResourcesQueryDto } from './dto/resources-query.dto';
import { ResourcesService } from './resources.service';

@Controller('resources')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Get()
  list(@Query() query: ResourcesQueryDto, @CurrentUser() user: CurrentAuthUser) {
    return this.resourcesService.list(query, user);
  }

  @Get('categories')
  categories() {
    return this.resourcesService.getCategoryCounts();
  }

  @Get('mine')
  @Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)
  listMine(@Query() query: ResourcePendingQueryDto, @CurrentUser() user: CurrentAuthUser) {
    return this.resourcesService.listMine(user, query.page, query.pageSize);
  }

  @Get('pending')
  @Roles(Role.WHEEL, Role.ADMIN)
  listPending(@Query() query: ResourcePendingQueryDto, @CurrentUser() user: CurrentAuthUser) {
    return this.resourcesService.listPending(user, query.page, query.pageSize);
  }

  @Get('files/:attachmentId')
  async downloadAttachment(
    @Param('attachmentId', uuidParamPipe) attachmentId: string,
    @CurrentUser() user: CurrentAuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { data, contentType, fileName } = await this.resourcesService.downloadAttachment(attachmentId, user);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', buildContentDisposition('attachment', fileName));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(data);
  }

  @Get(':id')
  detail(@Param('id') id: string, @CurrentUser() user: CurrentAuthUser) {
    return this.resourcesService.getDetail(id, user);
  }

  @Post()
  @Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)
  @UseInterceptors(fileUploadInterceptor('file'))
  create(
    @CurrentUser() user: CurrentAuthUser,
    @Body() dto: CreateResourceDto,
    @UploadedFile() file?: UploadedFileInput,
  ) {
    return this.resourcesService.create(user, dto, file);
  }

  @Patch(':id')
  @Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)
  @UseInterceptors(fileUploadInterceptor('file'))
  update(
    @Param('id', uuidParamPipe) id: string,
    @CurrentUser() user: CurrentAuthUser,
    @Body() dto: UpdateResourceDto,
    @UploadedFile() file?: UploadedFileInput,
  ) {
    return this.resourcesService.update(id, user, dto, file);
  }

  @Post(':id/pin')
  @Roles(Role.WHEEL, Role.ADMIN)
  @HttpCode(200)
  setPinned(
    @Param('id', uuidParamPipe) id: string,
    @CurrentUser() user: CurrentAuthUser,
    @Body() dto: PinResourceDto,
  ) {
    return this.resourcesService.setPinned(id, user, dto.pinned);
  }

  @Post(':id/review')
  @Roles(Role.WHEEL, Role.ADMIN)
  @HttpCode(200)
  review(
    @Param('id', uuidParamPipe) id: string,
    @CurrentUser() user: CurrentAuthUser,
    @Body() dto: ReviewResourceDto,
  ) {
    return this.resourcesService.review(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)
  async remove(
    @Param('id', uuidParamPipe) id: string,
    @CurrentUser() user: CurrentAuthUser,
  ): Promise<void> {
    await this.resourcesService.remove(id, user);
  }
}
