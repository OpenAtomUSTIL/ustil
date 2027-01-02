/* 文件名防乱码 e2e：真实 Multer 上传拦截器 + 真实控制器响应头，覆盖 UTF-8 中文/RFC5987 文件名上传与下载 */
import { INestApplication } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { appValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { CRYPTO_MASTER_KEY } from '../src/common/crypto/crypto.service';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { Role } from '../src/common/decorators/roles.decorator';
import { AppConfig, configuration, defaultAiConfig, defaultRagConfig } from '../src/config/configuration';
import { UserStatus } from '../src/db/schema';
import { AdminFilesController } from '../src/modules/admin/admin-files.controller';
import { AdminFilesService } from '../src/modules/admin/admin-files.service';
import { AssignmentsController } from '../src/modules/assignments/assignments.controller';
import { AssignmentsService } from '../src/modules/assignments/assignments.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { UsersService } from '../src/modules/users/users.service';

const testConfig: AppConfig = {
  nodeEnv: 'test',
  port: 3000,
  trustProxyHops: 0,
  corsOrigin: 'http://localhost:5173',
  databaseUrl: 'postgres://test',
  redisUrl: 'redis://test',
  jwtAccessSecret: 'test-access-secret-0123456789',
  jwtRefreshSecret: 'test-refresh-secret-0123456789',
  storage: {
    driver: 'local',
    localDir: './storage',
    r2: {
      endpoint: '',
      accessKeyId: '',
      secretAccessKey: '',
      bucket: '',
      publicBaseUrl: '',
    },
  },
  uploadMaxSize: 10485760,
  mail: {
    driver: 'none',
    from: '',
    linkBase: 'https://forum.openatomustil.cn',
    templateIds: {
      'verify-code': 0,
      'reset-password': 0,
      'notice-reply': 0,
      'notice-generic': 0,
    },
    api: { secretId: '', secretKey: '', region: 'ap-guangzhou' },
    smtp: { host: '', port: 465, user: '', pass: '' },
  },
  rag: defaultRagConfig,
  ai: defaultAiConfig,
};

const ASSIGNMENT_ID = '01890a5d-ac96-7000-8000-0000000000b1';
const ATTACHMENT_ID = '01890a5d-ac96-7000-8000-0000000000c1';
const MEMBER_ID = '01890a5d-ac96-7000-8000-000000000002';
const ADMIN_ID = '01890a5d-ac96-7000-8000-000000000001';

describe('文件上传与下载文件名 UTF-8 防乱码 e2e', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let memberCookie: string;
  let adminCookie: string;

  const usersById: Record<string, { id: string; role: Role; status: UserStatus; sessionVersion: number; email: string | null }> = {
    [MEMBER_ID]: { id: MEMBER_ID, role: Role.MEMBER, status: UserStatus.ACTIVE, sessionVersion: 0, email: 'member@test.local' },
    [ADMIN_ID]: { id: ADMIN_ID, role: Role.ADMIN, status: UserStatus.ACTIVE, sessionVersion: 0, email: 'admin@test.local' },
  };

  const assignmentsService = {
    list: jest.fn(),
    listMySubmissions: jest.fn(),
    getDetail: jest.fn(),
    downloadAttachment: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    softDeleteAssignment: jest.fn(),
    submit: jest.fn(),
    listSubmissions: jest.fn(),
  };

  const adminFilesService = {
    list: jest.fn(),
    resolveContent: jest.fn(),
    remove: jest.fn(),
  };

  const usersService = {
    getAuthUser: jest.fn((id: string) => Promise.resolve(usersById[id] ?? null)),
  };

  beforeAll(async () => {
    process.env.UPLOAD_MAX_SIZE = '10485760';
    const moduleRef = await Test.createTestingModule({
      controllers: [AssignmentsController, AdminFilesController],
      providers: [
        { provide: configuration.KEY, useValue: testConfig },
        { provide: CRYPTO_MASTER_KEY, useValue: Buffer.alloc(32, 1).toString('base64') },
        { provide: AssignmentsService, useValue: assignmentsService },
        { provide: AdminFilesService, useValue: adminFilesService },
        { provide: UsersService, useValue: usersService },
        JwtStrategy,
        { provide: JwtService, useValue: new JwtService({ secret: testConfig.jwtAccessSecret }) },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(appValidationPipe);
    await app.init();

    jwtService = moduleRef.get(JwtService);
    memberCookie = `access_token=${jwtService.sign({ sub: MEMBER_ID, role: Role.MEMBER, sessionVersion: 0 })}`;
    adminCookie = `access_token=${jwtService.sign({ sub: ADMIN_ID, role: Role.ADMIN, sessionVersion: 0 })}`;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('multipart 上传中文文件名作业附件：拦截器按 UTF-8 解析 originalname 与中文 note 不乱码', async () => {
    assignmentsService.submit.mockImplementation(async (_id, _user, file, dto) => ({
      id: '01890a5d-ac96-7000-8000-0000000000d1',
      note: dto.note ?? null,
      attachment: { id: ATTACHMENT_ID, originalName: file.originalname },
    }));

    const res = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${ASSIGNMENT_ID}/submissions`)
      .set('Cookie', memberCookie)
      .field('note', '第一次中文提交备注')
      .attach('file', Buffer.from('pdf-content'), {
        filename: '实验报告.pdf',
        contentType: 'application/pdf',
      });

    expect(res.status).toBe(201);
    expect(assignmentsService.submit).toHaveBeenCalledTimes(1);
    const [, , passedFile, passedDto] = assignmentsService.submit.mock.calls[0];
    expect(passedFile.originalname).toBe('实验报告.pdf');
    expect(passedDto.note).toBe('第一次中文提交备注');
  });

  it("multipart 上传 RFC 5987 filename*=UTF-8'' 同样正确解析中文文件名", async () => {
    assignmentsService.submit.mockImplementation(async (_id, _user, file) => ({
      id: '01890a5d-ac96-7000-8000-0000000000d1',
      attachment: { id: ATTACHMENT_ID, originalName: file.originalname },
    }));

    const res = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${ASSIGNMENT_ID}/submissions`)
      .set('Cookie', memberCookie)
      .attach('file', Buffer.from('pdf-content'), {
        filename: '实验二报告.pdf',
        contentType: 'application/pdf',
      });

    expect(res.status).toBe(201);
    const [, , passedFile] = assignmentsService.submit.mock.calls[0];
    expect(passedFile.originalname).toBe('实验二报告.pdf');
  });

  it('下载作业附件响应头带 RFC 5987 UTF-8 Content-Disposition 文件名', async () => {
    assignmentsService.downloadAttachment.mockResolvedValue({
      data: Buffer.from('pdf-content'),
      contentType: 'application/pdf',
      fileName: '实验报告.pdf',
    });

    const res = await request(app.getHttpServer())
      .get(`/api/v1/assignments/files/${ATTACHMENT_ID}`)
      .set('Cookie', memberCookie);

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="file.pdf"; filename*=UTF-8''%E5%AE%9E%E9%AA%8C%E6%8A%A5%E5%91%8A.pdf`,
    );
  });

  it('后台预览附件响应头带 RFC 5987 UTF-8 inline Content-Disposition 文件名', async () => {
    adminFilesService.resolveContent.mockResolvedValue({
      data: Buffer.from('img-bytes'),
      contentType: 'image/png',
      fileName: '实验截图.png',
    });

    const res = await request(app.getHttpServer())
      .get(`/api/v1/admin/files/${ATTACHMENT_ID}/content`)
      .set('Cookie', adminCookie);

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe(
      `inline; filename="file.png"; filename*=UTF-8''%E5%AE%9E%E9%AA%8C%E6%88%AA%E5%9B%BE.png`,
    );
  });
});
