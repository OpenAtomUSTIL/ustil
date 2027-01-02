import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Role } from '../../../common/decorators/roles.decorator';
import { RagSourceType, RagSyncStatus } from '../../../db/schema';

export class RagRecordsQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  pageSize = 20;

  @IsIn(['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT'])
  @IsOptional()
  sourceType?: RagSourceType;

  @IsIn(['PENDING', 'SYNCED', 'FAILED', 'DELETED'])
  @IsOptional()
  syncStatus?: RagSyncStatus;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  @IsOptional()
  keyword?: string;
}

export class RagRecordIdParamDto {
  @IsUUID()
  id!: string;
}

export class RagRebuildDto {
  @IsIn(['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT'])
  @IsOptional()
  sourceType?: RagSourceType;
}

export class RagTestSearchDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  query!: string;

  @IsEnum(Role)
  role!: Role;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  @IsOptional()
  topK = 5;

  @IsIn(['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT'], { each: true })
  @IsOptional()
  sourceTypes?: RagSourceType[];
}
