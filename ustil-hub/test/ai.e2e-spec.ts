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
import { AiController } from '../src/modules/ai/ai.controller';
import { UserAiConfigController } from '../src/modules/ai/user-ai-config.controller';
import { AdminAiController } from '../src/modules/ai/admin-ai.controller';
import { AiChatService } from '../src/modules/ai/ai-chat.service';
import { AiConfigService } from '../src/modules/ai/ai-config.service';
import { AiQuotaService } from '../src/modules/ai/ai-quota.service';
import { AiAdminService } from '../src/modules/ai/ai-admin.service';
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

describe('AI Assistant & Admin AI Governance（e2e）', () => {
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

  const aiQuotaService = {
    assertNotVisitor: jest.fn((u: { role: string }) => {
      if (u.role === 'VISITOR') {
        throw new ForbiddenException('临时访客无权使用 AI 助手');
      }
    }),
  };

  const aiConfigService = {
    getUserConfig: jest.fn().mockResolvedValue({
      mode: 'general',
      enabled: false,
      configured: false,
      apiKeyMasked: null,
      provider: 'openai_compat',
      baseUrl: '',
      model: '',
      temperature: 0.7,
      maxTokens: 1024,
      presets: [],
      updatedAt: null,
    }),
    updateConfig: jest.fn().mockResolvedValue({ configured: true, apiKeyMasked: 'sk-****1234' }),
    testConnection: jest.fn().mockResolvedValue({ ok: true, model: 'qwen-plus', latencyMs: 120, replyPreview: 'OK' }),
    getUserUsage: jest.fn().mockResolvedValue({ days: 30, totalCalls: 2, totalTokens: 300, generalCalls: 2, personalCalls: 0, byDay: [] }),
    clearHistory: jest.fn().mockResolvedValue({ deletedConversations: 1 }),
    getQuotaSnapshot: jest.fn().mockResolvedValue({
      role: 'MEMBER',
      preferredMode: 'general',
      personalConfigured: false,
      personalEnabled: false,
      personalModel: null,
      generalConfigured: true,
      generalModel: 'qwen-plus',
      dailyCallUsed: 1,
      dailyCallLimit: 15,
      dailyTokenUsed: 120,
      dailyTokenLimit: 30000,
      globalCircuitOpen: false,
      globalCallUsed: 5,
      globalCallLimit: 500,
      globalTokenUsed: 600,
      globalTokenLimit: 300000,
    }),
  };

  const aiChatService = {
    chat: jest.fn().mockResolvedValue({
      conversationId: '01890a5d-ac96-7000-8000-000000000001',
      messageId: '01890a5d-ac96-7000-8000-000000000002',
      reply: '你好，我是 USTIL AI 助手。',
      citations: [],
      model: 'qwen-plus',
      modelMode: 'general',
      usage: { promptTokens: 10, completionTokens: 12, totalTokens: 22 },
      degradedRag: false,
      degradedRagMessage: null,
    }),
    listConversations: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 }),
    getConversation: jest.fn().mockResolvedValue({ id: 'c1', title: '对话', messages: [] }),
    deleteConversation: jest.fn().mockResolvedValue(undefined),
    clearConversations: jest.fn().mockResolvedValue({ deletedConversations: 0 }),
  };

  const aiAdminService = {
    getQuotas: jest.fn().mockResolvedValue({
      roles: {
        MEMBER: { dailyCallLimit: 15, dailyTokenLimit: 30000 },
        ALUMNI: { dailyCallLimit: 30, dailyTokenLimit: 60000 },
        WHEEL: { dailyCallLimit: 100, dailyTokenLimit: 200000 },
        ADMIN: { dailyCallLimit: 200, dailyTokenLimit: 500000 },
        GLOBAL: { dailyCallLimit: 500, dailyTokenLimit: 300000 },
      },
      usedTodayByRole: { MEMBER: { calls: 1, tokens: 20 }, ALUMNI: { calls: 0, tokens: 0 }, WHEEL: { calls: 0, tokens: 0 }, ADMIN: { calls: 0, tokens: 0 } },
      globalToday: { calls: 1, tokens: 20, circuitOpen: false },
      visitorDisabled: true,
    }),
    updateQuotas: jest.fn().mockResolvedValue({ visitorDisabled: true }),
    getStats: jest.fn().mockResolvedValue({ generalConfigured: true, visitorDisabled: true }),
  };

  const tokenFor = (userId: string): string =>
    jwtService.sign(
      { sub: userId, role: usersById[userId].role, sessionVersion: 0 },
      { secret: testConfig.jwtAccessSecret, expiresIn: 60 },
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AiController, UserAiConfigController, AdminAiController],
      providers: [
        JwtStrategy,
        { provide: UsersService, useValue: usersService },
        { provide: AiQuotaService, useValue: aiQuotaService },
        { provide: AiConfigService, useValue: aiConfigService },
        { provide: AiChatService, useValue: aiChatService },
        { provide: AiAdminService, useValue: aiAdminService },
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

  it('未登录访问 /ai/quota、/users/me/ai-config、/admin/ai/quotas 均返回 401', async () => {
    await request(app.getHttpServer()).get('/ai/quota').expect(401);
    await request(app.getHttpServer()).get('/users/me/ai-config').expect(401);
    await request(app.getHttpServer()).get('/admin/ai/quotas').expect(401);
  });

  it('VISITOR 调用全部 /ai/* 与 /users/me/ai-config* 均返回 403', async () => {
    const cookie = `access_token=${tokenFor('u-visitor')}`;
    await request(app.getHttpServer()).post('/ai/chat').set('Cookie', [cookie]).send({ message: '你好' }).expect(403);
    await request(app.getHttpServer()).get('/ai/quota').set('Cookie', [cookie]).expect(403);
    await request(app.getHttpServer()).get('/ai/conversations').set('Cookie', [cookie]).expect(403);
    await request(app.getHttpServer()).get('/users/me/ai-config').set('Cookie', [cookie]).expect(403);
    await request(app.getHttpServer()).put('/users/me/ai-config').set('Cookie', [cookie]).send({ model: 'qwen' }).expect(403);
    await request(app.getHttpServer()).get('/users/me/ai-usage').set('Cookie', [cookie]).expect(403);
    await request(app.getHttpServer()).get('/admin/ai/quotas').set('Cookie', [cookie]).expect(403);
  });

  it('MEMBER 可正常使用对话、配额与个人 AI 配置；访问 /admin/ai/* 返回 403', async () => {
    const cookie = `access_token=${tokenFor('u-member')}`;
    const chatRes = await request(app.getHttpServer())
      .post('/ai/chat')
      .set('Cookie', [cookie])
      .send({ message: '你好' })
      .expect(201);
    expect(chatRes.body.reply).toContain('USTIL AI 助手');

    const quotaRes = await request(app.getHttpServer()).get('/ai/quota').set('Cookie', [cookie]).expect(200);
    expect(quotaRes.body.dailyCallLimit).toBe(15);

    const cfgRes = await request(app.getHttpServer()).get('/users/me/ai-config').set('Cookie', [cookie]).expect(200);
    expect(cfgRes.body.configured).toBe(false);

    // 夹带未声明字段被全局白名单 400 拒绝
    await request(app.getHttpServer())
      .post('/ai/chat')
      .set('Cookie', [cookie])
      .send({ message: '你好', evilField: true })
      .expect(400);

    // MEMBER / ALUMNI 访问后台 AI 治理 403
    await request(app.getHttpServer()).get('/admin/ai/quotas').set('Cookie', [cookie]).expect(403);
    await request(app.getHttpServer()).get('/admin/ai/stats').set('Cookie', [`access_token=${tokenFor('u-alumni')}`]).expect(403);
  });

  it('WHEEL / ADMIN 可访问 /admin/ai/quotas 与 /admin/ai/stats', async () => {
    const wheelCookie = `access_token=${tokenFor('u-wheel')}`;
    const adminCookie = `access_token=${tokenFor('u-admin')}`;
    await request(app.getHttpServer()).get('/admin/ai/quotas').set('Cookie', [wheelCookie]).expect(200);
    await request(app.getHttpServer()).get('/admin/ai/stats').set('Cookie', [adminCookie]).expect(200);
  });
});
