import { ForbiddenException, INestApplication } from '@nestjs/common';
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
import { ResourcesController } from '../src/modules/resources/resources.controller';
import { ResourcesService } from '../src/modules/resources/resources.service';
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

describe('Resources Library（e2e）', () => {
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
  };

  const sampleResource = {
    id: '01890a5d-ac96-7000-8000-000000000001',
    slug: 'csdiy',
    title: 'CSDIY',
    description: '自学指南',
    url: 'https://csdiy.wiki/',
    category: 'ROADMAP',
    status: 'PUBLISHED',
    reviewNote: null,
    reviewedAt: null,
    pinned: true,
    pinnedAt: '2026-01-01T00:00:00.000Z',
    tags: ['路线'],
    creatorId: 'u-admin',
    creatorName: '管理员',
    creatorUsername: 'admin',
    attachment: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const resourcesService = {
    list: jest.fn().mockResolvedValue({ items: [sampleResource], total: 1, page: 1, pageSize: 20 }),
    getCategoryCounts: jest.fn().mockResolvedValue({ ROADMAP: 2, TUTORIAL: 4, GITHUB: 3, COMPETITION: 3, DOCUMENT: 3, EBOOK: 2, EXAM: 1, TOOL: 2, OTHER: 1 }),
    listMine: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 }),
    listPending: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 }),
    getDetail: jest.fn().mockResolvedValue(sampleResource),
    create: jest.fn((user: { id: string; role: string }, dto: { title: string; category: string; url?: string }) => {
      if (user.role === 'VISITOR') throw new ForbiddenException('无权访问该资源');
      return Promise.resolve({ ...sampleResource, title: dto.title, category: dto.category, status: user.role === 'MEMBER' ? 'PENDING' : 'PUBLISHED' });
    }),
    update: jest.fn().mockResolvedValue(sampleResource),
    setPinned: jest.fn().mockResolvedValue({ ...sampleResource, pinned: true }),
    review: jest.fn().mockResolvedValue({ ...sampleResource, status: 'PUBLISHED' }),
    remove: jest.fn().mockResolvedValue(undefined),
    downloadAttachment: jest.fn().mockResolvedValue({ data: Buffer.from('ok'), contentType: 'text/plain', fileName: 'test.txt' }),
  };

  const tokenFor = (userId: string): string =>
    jwtService.sign(
      { sub: userId, role: usersById[userId].role, sessionVersion: 0 },
      { secret: testConfig.jwtAccessSecret, expiresIn: 60 },
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ResourcesController],
      providers: [
        JwtStrategy,
        { provide: UsersService, useValue: usersService },
        { provide: ResourcesService, useValue: resourcesService },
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

  it('未登录访问资料库列表与分类计数返回 401', async () => {
    await request(app.getHttpServer()).get('/resources').expect(401);
    await request(app.getHttpServer()).get('/resources/categories').expect(401);
  });

  it('全角色可浏览资料列表、分类计数与详情；VISITOR 不可投稿资料返回 403', async () => {
    const visitorCookie = `access_token=${tokenFor('u-visitor')}`;
    const memberCookie = `access_token=${tokenFor('u-member')}`;

    const listRes = await request(app.getHttpServer()).get('/resources?sort=title').set('Cookie', [visitorCookie]).expect(200);
    expect(listRes.body.items).toHaveLength(1);

    const catRes = await request(app.getHttpServer()).get('/resources/categories').set('Cookie', [visitorCookie]).expect(200);
    expect(catRes.body.ROADMAP).toBe(2);

    await request(app.getHttpServer()).get('/resources/csdiy').set('Cookie', [visitorCookie]).expect(200);

    await request(app.getHttpServer())
      .post('/resources')
      .set('Cookie', [visitorCookie])
      .send({ title: '访客投稿', category: 'ROADMAP', url: 'https://example.com' })
      .expect(403);

    // MEMBER 可投稿进入 PENDING，可查我的投稿；但访问待审队列 / 置顶 / 审核均 403
    const createRes = await request(app.getHttpServer())
      .post('/resources')
      .set('Cookie', [memberCookie])
      .send({ title: '成员投稿', category: 'ROADMAP', url: 'https://example.com' })
      .expect(201);
    expect(createRes.body.status).toBe('PENDING');

    await request(app.getHttpServer()).get('/resources/mine').set('Cookie', [memberCookie]).expect(200);
    await request(app.getHttpServer()).get('/resources/pending').set('Cookie', [memberCookie]).expect(403);
    await request(app.getHttpServer())
      .post('/resources/01890a5d-ac96-7000-8000-000000000001/pin')
      .set('Cookie', [memberCookie])
      .send({ pinned: true })
      .expect(403);
    await request(app.getHttpServer())
      .post('/resources/01890a5d-ac96-7000-8000-000000000001/review')
      .set('Cookie', [memberCookie])
      .send({ action: 'approve' })
      .expect(403);
  });

  it('WHEEL / ADMIN 可访问待审队列、置顶与审核接口，并支持 multipart 表单创建资料', async () => {
    const wheelCookie = `access_token=${tokenFor('u-wheel')}`;
    const adminCookie = `access_token=${tokenFor('u-admin')}`;

    await request(app.getHttpServer()).get('/resources/pending').set('Cookie', [wheelCookie]).expect(200);
    await request(app.getHttpServer())
      .post('/resources/01890a5d-ac96-7000-8000-000000000001/pin')
      .set('Cookie', [wheelCookie])
      .send({ pinned: true })
      .expect(200);
    await request(app.getHttpServer())
      .post('/resources/01890a5d-ac96-7000-8000-000000000001/review')
      .set('Cookie', [adminCookie])
      .send({ action: 'approve' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/resources')
      .set('Cookie', [adminCookie])
      .field('title', '离线电子书手册')
      .field('category', 'EBOOK')
      .field('tags', '["电子书","手册"]')
      .attach('file', Buffer.from('# hello'), 'guide.md')
      .expect(201);
  });
});
