import { INestApplication } from '@nestjs/common';
import { APP_GUARD, HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { CRYPTO_MASTER_KEY, CryptoService } from '../src/common/crypto/crypto.service';
import { appValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { AppConfig, configuration, defaultAiConfig, defaultRagConfig } from '../src/config/configuration';
import { UserStatus } from '../src/db/schema';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { AdminRagController } from '../src/modules/rag/admin-rag.controller';
import { RagService } from '../src/modules/rag/rag.service';
import { RagSyncService } from '../src/modules/rag/rag-sync.service';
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
    r2: { endpoint: '', accessKeyId: '', secretAccessKey: '', bucket: '', publicBaseUrl: '' },
  },
  uploadMaxSize: 10485760,
  mail: {
    driver: 'none',
    from: '',
    linkBase: 'https://forum.openatomustil.cn',
    templateIds: { 'verify-code': 0, 'reset-password': 0, 'notice-reply': 0, 'notice-generic': 0 },
    api: { secretId: '', secretKey: '', region: 'ap-guangzhou' },
    smtp: { host: '', port: 465, user: '', pass: '' },
  },
  rag: defaultRagConfig,
  ai: defaultAiConfig,
};

describe('AdminRagController（e2e 权限守卫与契约）', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const usersById: Record<string, { id: string; role: 'VISITOR' | 'MEMBER' | 'ALUMNI' | 'WHEEL' | 'ADMIN'; status: UserStatus; sessionVersion: number }> = {
    'u-visitor': { id: 'u-visitor', role: 'VISITOR', status: UserStatus.ACTIVE, sessionVersion: 0 },
    'u-member': { id: 'u-member', role: 'MEMBER', status: UserStatus.ACTIVE, sessionVersion: 0 },
    'u-alumni': { id: 'u-alumni', role: 'ALUMNI', status: UserStatus.ACTIVE, sessionVersion: 0 },
    'u-wheel': { id: 'u-wheel', role: 'WHEEL', status: UserStatus.ACTIVE, sessionVersion: 0 },
    'u-admin': { id: 'u-admin', role: 'ADMIN', status: UserStatus.ACTIVE, sessionVersion: 0 },
  };

  const usersService = {
    getAuthUser: jest.fn((id: string) => Promise.resolve(usersById[id] ?? null)),
    getSelf: jest.fn(),
    getPublic: jest.fn(),
    getPublicByIds: jest.fn(),
  };

  const ragSyncService = {
    getStatus: jest.fn().mockResolvedValue({
      driver: 'none',
      health: { driver: 'none', ok: true, detail: '未启用', checkedAt: new Date().toISOString() },
      counts: { PENDING: 0, SYNCED: 0, FAILED: 0, DELETED: 0 },
      pendingTasks: 0,
      bySourceType: { ARTICLE: 0, ANNOUNCEMENT: 0, ISSUE: 0, ISSUE_REPLY: 0, RESOURCE: 0, ASSIGNMENT: 0 },
      rebuilding: false,
    }),
    listRecords: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 }),
    retryRecord: jest.fn().mockResolvedValue({ id: '01890a5d-ac96-7000-8000-000000000001', syncStatus: 'PENDING' }),
    rebuild: jest.fn().mockResolvedValue({ enqueued: 3, sourceTypes: ['ARTICLE'] }),
  };

  const ragService = {
    search: jest.fn().mockResolvedValue({
      hits: [
        {
          docKey: 'ARTICLE:1',
          sourceType: 'ARTICLE',
          sourceId: '01890a5d-ac96-7000-8000-000000000001',
          slug: 'hello',
          title: '测试文章',
          excerpt: '摘要',
          score: 0.9,
          visibility: 'PUBLIC_ALL',
        },
      ],
      degraded: true,
      degradedReason: 'driver_none',
      message: '语义检索暂未启用，已启用站内关键词检索',
    }),
  };

  const tokenFor = (userId: string): string =>
    jwtService.sign(
      { sub: userId, role: usersById[userId].role, sessionVersion: 0 },
      { secret: testConfig.jwtAccessSecret, expiresIn: 60 },
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AdminRagController],
      providers: [
        JwtStrategy,
        { provide: UsersService, useValue: usersService },
        { provide: RagSyncService, useValue: ragSyncService },
        { provide: RagService, useValue: ragService },
        { provide: CRYPTO_MASTER_KEY, useValue: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' },
        CryptoService,
        { provide: configuration.KEY, useValue: testConfig },
        { provide: JwtService, useValue: new JwtService({ secret: testConfig.jwtAccessSecret }) },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(appValidationPipe);
    app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('未登录访问 /admin/rag/status 返回 401', async () => {
    await request(app.getHttpServer()).get('/admin/rag/status').expect(401);
  });

  it('VISITOR / MEMBER / ALUMNI 访问 /admin/rag/* 均返回 403', async () => {
    for (const uid of ['u-visitor', 'u-member', 'u-alumni']) {
      await request(app.getHttpServer())
        .get('/admin/rag/status')
        .set('Cookie', [`access_token=${tokenFor(uid)}`])
        .expect(403);
    }
  });

  it('WHEEL 与 ADMIN 可读取状态、同步明细、触发重试/重建与角色模拟测试检索', async () => {
    const adminCookie = `access_token=${tokenFor('u-admin')}`;
    const wheelCookie = `access_token=${tokenFor('u-wheel')}`;

    const statusRes = await request(app.getHttpServer())
      .get('/admin/rag/status')
      .set('Cookie', [wheelCookie])
      .expect(200);
    expect(statusRes.body.driver).toBe('none');

    await request(app.getHttpServer())
      .get('/admin/rag/records?page=1&pageSize=200')
      .set('Cookie', [adminCookie])
      .expect(400);

    const recordsRes = await request(app.getHttpServer())
      .get('/admin/rag/records?page=1&pageSize=20')
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(recordsRes.body.items).toEqual([]);

    const testRes = await request(app.getHttpServer())
      .post('/admin/rag/test-search')
      .set('Cookie', [adminCookie])
      .send({ query: '作业', role: 'VISITOR', topK: 5 })
      .expect(200);
    expect(testRes.body.role).toBe('VISITOR');
    expect(testRes.body.hits[0].urlPath).toBe('/articles/hello');
    expect(ragService.search).toHaveBeenCalledWith('作业', { role: 'VISITOR', topK: 5, sourceTypes: undefined });

    // 非法未声明字段被全局白名单拒绝（400）
    await request(app.getHttpServer())
      .post('/admin/rag/rebuild')
      .set('Cookie', [adminCookie])
      .send({ unexpectedField: 1 })
      .expect(400);

    await request(app.getHttpServer())
      .post('/admin/rag/rebuild')
      .set('Cookie', [adminCookie])
      .send({ sourceType: 'ARTICLE' })
      .expect(200);
  });
});
