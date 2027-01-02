import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ConfigurableAiRole } from '../ai.types';

export class AiSourceContextDto {
  @IsIn(['ARTICLE', 'ISSUE', 'ASSIGNMENT', 'ANNOUNCEMENT', 'RESOURCE'])
  type!: 'ARTICLE' | 'ISSUE' | 'ASSIGNMENT' | 'ANNOUNCEMENT' | 'RESOURCE';

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string;
}

export class AiChatDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  message!: string;

  @IsUUID()
  @IsOptional()
  conversationId?: string;

  @IsBoolean()
  @IsOptional()
  useRag?: boolean;

  @IsIn(['general', 'personal'])
  @IsOptional()
  modelMode?: 'general' | 'personal';

  @IsBoolean()
  @IsOptional()
  stream?: boolean;

  @IsOptional()
  sourceContext?: AiSourceContextDto;
}

export class AiConversationsQueryDto {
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
}

export class UpdateAiConfigDto {
  @IsIn(['general', 'personal'])
  @IsOptional()
  mode?: 'general' | 'personal';

  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  @IsString()
  @MaxLength(64)
  @IsOptional()
  provider?: string;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  baseUrl?: string;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  apiKey?: string;

  @IsBoolean()
  @IsOptional()
  clearApiKey?: boolean;

  @IsString()
  @MaxLength(128)
  @IsOptional()
  model?: string;

  @IsNumber()
  @Min(0)
  @Max(2)
  @IsOptional()
  temperature?: number;

  @IsInt()
  @Min(64)
  @Max(8192)
  @IsOptional()
  maxTokens?: number;
}

export class TestAiConfigDto {
  @IsString()
  @MaxLength(64)
  @IsOptional()
  provider?: string;

  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  @IsOptional()
  baseUrl?: string;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  apiKey?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  model!: string;
}

export class AiUsageQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  @IsOptional()
  days = 30;
}

export class RoleQuotaItemDto {
  @IsIn(['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN'])
  role!: ConfigurableAiRole;

  @IsInt()
  @Min(1)
  @Max(100000)
  dailyCallLimit!: number;

  @IsInt()
  @Min(1000)
  @Max(100_000_000)
  dailyTokenLimit!: number;
}

export class UpdateAdminAiQuotasDto {
  @IsOptional()
  roles?: RoleQuotaItemDto[];

  @IsInt()
  @Min(1)
  @Max(1000000)
  @IsOptional()
  globalDailyCallLimit?: number;

  @IsInt()
  @Min(1000)
  @Max(1_000_000_000)
  @IsOptional()
  globalDailyTokenLimit?: number;
}
