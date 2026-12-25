import { NestInterceptor, Type } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DEFAULT_UPLOAD_MAX_SIZE } from '../../config/configuration';

// 统一的内存存储上传拦截器；fileSize 上限由 UPLOAD_MAX_SIZE 控制（兜底，业务层仍会强校验）
// defParamCharset: 'utf8' 覆盖 multer/busboy 默认的 latin1，防止中文等 UTF-8 原始文件名被按 Latin-1 误解码乱码
export function fileUploadInterceptor(fieldName: string): Type<NestInterceptor> {
  const maxSize = parseInt(process.env.UPLOAD_MAX_SIZE ?? String(DEFAULT_UPLOAD_MAX_SIZE), 10);
  return FileInterceptor(fieldName, {
    limits: { fileSize: maxSize },
    defParamCharset: 'utf8',
  });
}
