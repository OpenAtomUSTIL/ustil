import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { TagsField } from '../../../common/dto/tags-field';
import { ResourceCategory } from '../../../db/schema';
import { RESOURCE_CATEGORIES } from './resources-query.dto';

const BOOL_TRANSFORM = ({ value }: { value: unknown }): unknown => {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
};

const OPTIONAL_STRING_TRANSFORM = ({ value }: { value: unknown }): unknown => {
  if (value === '' || value === null) return undefined;
  return typeof value === 'string' ? value.trim() : value;
};

/** multipart 表单中的 tags 支持逗号分隔或 JSON 数组字符串，在 ValidationPipe 校验前解析为 string[] */
const TAGS_MULTIPART_TRANSFORM = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const raw = value.trim();
  if (!raw) return undefined;
  if (raw.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((t) => String(t));
    } catch {
      // 按逗号分割兜底
    }
  }
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
};

export class CreateResourceDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '标题必须是字符串' })
  @IsNotEmpty({ message: '标题不能为空' })
  @MaxLength(200, { message: '标题不能超过 200 个字符' })
  title!: string;

  @IsOptional()
  @Transform(OPTIONAL_STRING_TRANSFORM)
  @IsString({ message: '描述必须是字符串' })
  @MaxLength(4000, { message: '描述不能超过 4000 个字符' })
  description?: string;

  @IsOptional()
  @Transform(OPTIONAL_STRING_TRANSFORM)
  @IsString({ message: 'url 必须是字符串' })
  @MaxLength(2048, { message: 'url 不能超过 2048 个字符' })
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true, require_valid_protocol: true, require_tld: false },
    { message: 'url 必须是合法的 HTTP 或 HTTPS 链接' },
  )
  url?: string;

  @IsIn(RESOURCE_CATEGORIES, { message: 'category 取值非法' })
  category!: ResourceCategory;

  @Transform(TAGS_MULTIPART_TRANSFORM)
  @TagsField()
  tags?: string[];

  @IsOptional()
  @Transform(BOOL_TRANSFORM)
  @IsBoolean({ message: 'pinned 必须是布尔值' })
  pinned?: boolean;
}

export class UpdateResourceDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '标题必须是字符串' })
  @IsNotEmpty({ message: '标题不能为空' })
  @MaxLength(200, { message: '标题不能超过 200 个字符' })
  title?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString({ message: '描述必须是字符串' })
  @MaxLength(4000, { message: '描述不能超过 4000 个字符' })
  description?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null && value !== '')
  @Transform(({ value }: { value: unknown }) => {
    if (value === null) return '';
    return typeof value === 'string' ? value.trim() : value;
  })
  @IsString({ message: 'url 必须是字符串' })
  @MaxLength(2048, { message: 'url 不能超过 2048 个字符' })
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true, require_valid_protocol: true, require_tld: false },
    { message: 'url 必须是合法的 HTTP 或 HTTPS 链接' },
  )
  url?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(RESOURCE_CATEGORIES, { message: 'category 取值非法' })
  category?: ResourceCategory;

  @Transform(TAGS_MULTIPART_TRANSFORM)
  @TagsField()
  tags?: string[];

  @IsOptional()
  @Transform(BOOL_TRANSFORM)
  @IsBoolean({ message: 'pinned 必须是布尔值' })
  pinned?: boolean;

  @IsOptional()
  @Transform(BOOL_TRANSFORM)
  @IsBoolean({ message: 'removeAttachment 必须是布尔值' })
  removeAttachment?: boolean;
}

export class PinResourceDto {
  @Transform(BOOL_TRANSFORM)
  @IsBoolean({ message: 'pinned 必须是布尔值' })
  pinned!: boolean;
}

export class ReviewResourceDto {
  @IsIn(['approve', 'reject', 'unpublish'], { message: '审核动作必须为 approve / reject / unpublish' })
  action!: 'approve' | 'reject' | 'unpublish';

  @IsOptional()
  @Transform(OPTIONAL_STRING_TRANSFORM)
  @IsString({ message: '审核意见必须是字符串' })
  @MaxLength(500, { message: '审核意见不能超过 500 个字符' })
  note?: string;
}

export class ResourcePendingQueryDto extends PaginationQueryDto {}
