/* 资料库精选资源预填脚本（幂等）
   用法：pnpm seed:resources（先 pnpm build）
   行为：按标题检查现有资料，已存在则跳过，否则以 ADMIN（或 WHEEL/ALUMNI）身份写入已发布资料并同步标签。
        包含 9 大分类的 21 条高质量社区精选资源，以及 1 份内置可下载的 Markdown 社区技术栈路线文档。 */
import { eq, inArray } from 'drizzle-orm';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { randomUUID } from 'crypto';
import { db } from '../db';
import { attachments, resources, users } from '../db/schema';
import { insertWithUniqueSlug } from '../common/utils/identifiers';
import { configuration } from '../config/configuration';
import { FileStorage } from '../modules/storage/storage.types';
import { LocalStorageService } from '../modules/storage/local-storage.service';
import { R2StorageService } from '../modules/storage/r2-storage.service';
import { TagsRepository } from '../modules/tags/tags.repository';
import { TagsService } from '../modules/tags/tags.service';

function loadLocalEnv(): void {
  try {
    const content = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch {
    // 无 .env 时仅使用进程环境变量
  }
}

interface SeedResourceDef {
  title: string;
  category: 'ROADMAP' | 'TUTORIAL' | 'GITHUB' | 'COMPETITION' | 'DOCUMENT' | 'EBOOK' | 'EXAM' | 'TOOL' | 'OTHER';
  url: string | null;
  description: string;
  tags: string[];
  pinned?: boolean;
  embeddedMarkdown?: { fileName: string; content: string };
}

const EMBEDDED_USTIL_ROADMAP = `# USTIL 开源社区技术栈学习路线（v2026）

欢迎加入 **USTIL（中国科学技术大学开源技术社区）**！这份路线图结合社区门户真实开源仓库，整理了从入门到可独立提交 PR 的实战路径。

## 一、工程协作基础（第 1 周）
- 掌握 Git 分支、Rebase、Cherry-pick 与 Pull Request 协作规范
- 熟悉 Conventional Commits 与 Code Review 流程
- 工具准备：Git、Node.js 24 LTS、pnpm、Docker、VS Code

## 二、前端工程栈（第 2–4 周）
- **HTML / CSS / TypeScript**：夯实类型系统与现代布局（Grid / Flex / 响应式）
- **Vue 3 + Vite**：组合式 API（\`<script setup>\`）、Pinia 状态管理、Vue Router 5
- **实战任务**：阅读 \`ustil-front\` 组件体系，尝试完善一处无障碍体验或样式细节

## 三、后端与数据层（第 5–8 周）
- **Node.js + NestJS**：模块、依赖注入、Guard 权限守卫、Interceptor 与全局异常过滤
- **PostgreSQL + Drizzle ORM**：关系建模、索引优化、事务隔离与迁移管理
- **Redis**：缓存、限流与会话白名单设计
- **实战任务**：阅读 \`ustil-hub\` RBAC 架构与 \`AGENTS.md\` 跨端契约，编写单元测试与 e2e 测试

## 四、进阶方向（按需深耕）
- **AI 与 RAG 工程**：向量检索、知识库权限隔离、SSE 流式响应与配额治理
- **安全与 CTF**：Web 安全基础、渗透测试与防御编码实践
- **开源共建**：在社区「讨论」区认领 Issue，发起 PR 参与社区演进！
`;

const SEED_RESOURCES: SeedResourceDef[] = [
  {
    title: 'CSDIY 自学计算机指南',
    category: 'ROADMAP',
    url: 'https://csdiy.wiki/',
    pinned: true,
    tags: ['计算机基础', '自学路线', 'MIT', '系统编程'],
    description:
      '### 推荐理由\n\nCSDIY 汇集了全球顶尖高校（MIT、CMU、Stanford、Berkeley）的高质量公开课与中文学习路径，涵盖编程入门、数据结构与算法、计算机组成、操作系统、计算机网络、编译原理、分布式系统与人工智能。\n\n### 适合人群\n\n- 希望建立扎实计算机科学体系的同学\n- 想补齐底层基础、衔接开源项目开发的社区成员',
  },
  {
    title: 'USTIL 开源社区技术栈学习路线（内置手册）',
    category: 'ROADMAP',
    url: null,
    pinned: true,
    tags: ['USTIL', 'Vue3', 'NestJS', 'PostgreSQL', '开源协作'],
    description:
      '### 社区专属导读\n\n结合 USTIL 社区门户（Vue 3 + NestJS + PostgreSQL + Redis）的真实工程实践，整理了从 Git 协作、前端工程化到后端 RBAC 架构与 RAG/AI 实战的 8 周成长路径。\n\n- 下方可直接下载内置 Markdown 手册，也可在详情页一键唤起 AI 助手提问学习建议。',
    embeddedMarkdown: {
      fileName: 'USTIL-开源社区技术栈学习路线.md',
      content: EMBEDDED_USTIL_ROADMAP,
    },
  },
  {
    title: 'Developer Roadmap 开发者技能图谱',
    category: 'ROADMAP',
    url: 'https://roadmap.sh/',
    tags: ['学习路线', '前端', '后端', 'DevOps'],
    description:
      '交互式开发者成长路线图社区，覆盖 Frontend、Backend、Full Stack、DevOps、PostgreSQL、Software Architect 与 AI Engineer 等方向，每项技能均附精选学习链接。',
  },
  {
    title: 'The Missing Semester of Your CS Education（中文）',
    category: 'TUTORIAL',
    url: 'https://missing-semester-cn.github.io/',
    tags: ['MIT', 'Shell', 'Git', '命令行', '效率工具'],
    description:
      'MIT 经典课程中文译本，讲授高校课堂往往忽略的实用计算能力：Shell 脚本、Vim、命令行环境、数据处理、Git 进阶调试、代码质量与元编程。强烈推荐每位成员通读一遍。',
  },
  {
    title: 'Vue 3 官方文档（中文）',
    category: 'TUTORIAL',
    url: 'https://cn.vuejs.org/',
    tags: ['Vue3', '前端', 'JavaScript', 'TypeScript'],
    description:
      'Vue 3 官方中文文档，系统介绍组合式 API（Composition API）、响应式系统、组件通信、生命周期与最佳实践。USTIL 前端仓库即基于 Vue 3 + TypeScript + Vite 构建。',
  },
  {
    title: 'MDN Web Docs 前端权威手册',
    category: 'TUTORIAL',
    url: 'https://developer.mozilla.org/zh-CN/',
    tags: ['前端', 'HTML', 'CSS', 'WebAPI'],
    description:
      '由 Mozilla 与全球开发者共同维护的 Web 平台权威文档，涵盖 HTML、CSS、JavaScript、DOM、Fetch/SSE 与浏览器兼容性参考。',
  },
  {
    title: 'TypeScript 官方手册',
    category: 'TUTORIAL',
    url: 'https://www.typescriptlang.org/zh/docs/',
    tags: ['TypeScript', '类型系统', '前端', 'Node.js'],
    description:
      'TypeScript 官方文档，覆盖基础类型、泛型、条件类型、装饰器、严格模式配置与工程迁移实践，是参与 USTIL 前后端开发的必备基础。',
  },
  {
    title: 'First Contributions 开源贡献入门实战',
    category: 'GITHUB',
    url: 'https://github.com/firstcontributions/first-contributions',
    tags: ['GitHub', '开源协作', 'Git', 'Pull Request'],
    description:
      '专为第一次参与开源项目的开发者准备的实战教程，手把手带你走完 Fork → Clone → Branch → Commit → Push → Pull Request 全流程。',
  },
  {
    title: 'free-programming-books 全球免费编程学习资源库',
    category: 'GITHUB',
    url: 'https://github.com/EbookFoundation/free-programming-books',
    tags: ['GitHub', '开源', '编程书籍', '中文资源'],
    description:
      'GitHub 明星仓库，收录全球数十万星标的免费编程语言书籍、在线课程、互动教程与播客，内置高质量中文专区。',
  },
  {
    title: 'OpenAtom USTIL 开源组织主页',
    category: 'GITHUB',
    url: 'https://github.com/openatomustil',
    tags: ['USTIL', '开源社区', 'GitHub'],
    description:
      'USTIL 社区开源项目仓库集合，欢迎查阅门户前后端源码、架构文档，在 Issue 区提出想法并提交 PR 共同建设社区。',
  },
  {
    title: 'CTF Wiki 中文安全竞赛权威知识库',
    category: 'COMPETITION',
    url: 'https://ctf.wiki/',
    pinned: true,
    tags: ['CTF', '网络安全', 'Web安全', '逆向', '密码学'],
    description:
      '### 核心方向覆盖\n\nWeb、Pwn、Reverse、Crypto、Misc、Blockchain、AWD 与 AI 安全。每个知识点均配有原理解析、常见题型、工具链与真题案例。\n\n### 使用建议\n\n建议搭配 CTFHub 或 BUUCTF 按专题边学边练，同时可随时向站内 AI 助手检索社区内的安全资料与讨论。',
  },
  {
    title: 'CTFHub 技能树与在线实战靶场',
    category: 'COMPETITION',
    url: 'https://www.ctfhub.com/',
    tags: ['CTF', '靶场', 'Web安全', '渗透测试'],
    description:
      '提供结构化 Web 安全技能树（信息泄露、SQL 注入、XSS、文件上传、RCE、SSRF 等）与在线靶场，非常适合初学者建立系统化安全实战能力。',
  },
  {
    title: 'Codeforces 全球算法与程序设计竞赛平台',
    category: 'COMPETITION',
    url: 'https://codeforces.com/',
    tags: ['算法竞赛', '数据结构', '编程竞赛', '刷题'],
    description:
      '全球活跃度最高的算法竞赛平台之一，定期举办 Div.1 / Div.2 / Div.3 线上赛，题库 rating 分级清晰，适合长期锻炼算法思维与代码实现速度。',
  },
  {
    title: 'NestJS 中文文档',
    category: 'DOCUMENT',
    url: 'https://docs.nestjs.cn/',
    tags: ['NestJS', 'Node.js', '后端', 'TypeScript'],
    description:
      '渐进式 Node.js 服务端框架中文文档，深入讲解模块化架构、依赖注入管道、Guards / Interceptors / Filters 与 RESTful API 设计规范，USTIL 后端基于 NestJS 11 构建。',
  },
  {
    title: 'PostgreSQL 官方文档',
    category: 'DOCUMENT',
    url: 'https://www.postgresql.org/docs/current/',
    tags: ['PostgreSQL', '数据库', 'SQL', '索引优化'],
    description:
      '世界上最先进的开源关系型数据库官方手册，涵盖事务隔离级别、MVCC、B-Tree/GIN 索引调优、JSONB 与窗口函数。',
  },
  {
    title: 'Drizzle ORM 官方文档',
    category: 'DOCUMENT',
    url: 'https://orm.drizzle.team/docs/overview',
    tags: ['Drizzle', 'ORM', 'TypeScript', '数据库迁移'],
    description:
      '零重型运行时依赖、TypeScript 原生推导类型的现代 ORM 文档，详细介绍 Schema 定义、类型安全查询构建器与 drizzle-kit 迁移管理。',
  },
  {
    title: '免费中文编程经典电子书索引（GitHub）',
    category: 'EBOOK',
    url: 'https://github.com/EbookFoundation/free-programming-books/blob/main/books/free-programming-books-zh.md',
    tags: ['电子书', '中文', 'CSAPP', '操作系统', '算法'],
    description:
      '精选开源合法的中文计算机科学经典教材与进阶书籍列表，包含深入理解计算机系统（CSAPP）、操作系统导论（OSTEP）、算法与架构经典译本。',
  },
  {
    title: 'LeetCode 力扣中文题库',
    category: 'EXAM',
    url: 'https://leetcode.cn/',
    tags: ['算法', '机试', '面试题', '数据结构'],
    description:
      '高频算法与数据结构在线评测题库，按标签、企业考察频率与难度系统分类，适合课程备考、竞赛入门与工程面试准备。',
  },
  {
    title: 'Vite 新一代前端构建工具文档',
    category: 'TOOL',
    url: 'https://cn.vite.dev/',
    tags: ['Vite', '前端工程化', '构建工具'],
    description:
      '现代前端开发服务器与打包工具官方中文文档，介绍插件机制、代码分割、环境变量与生产构建优化。',
  },
  {
    title: 'VS Code 官方使用与进阶指南',
    category: 'TOOL',
    url: 'https://code.visualstudio.com/docs',
    tags: ['VSCode', '开发工具', '调试', '远程开发'],
    description:
      'Visual Studio Code 官方文档，涵盖智能补全、断点调试、任务自动化、Dev Containers 与 Remote SSH 远程开发工作流。',
  },
  {
    title: '中国科学技术大学 GitLab 校内代码托管',
    category: 'OTHER',
    url: 'https://gitlab.ustc.edu.cn/',
    tags: ['USTC', 'GitLab', '校内资源', '代码托管'],
    description:
      '中国科学技术大学校内 Git 代码托管与研发协作平台，支持校内统一身份认证登录，便于课程项目、科研课题与社团内部协作。',
  },
];

const tagsService = new TagsService(new TagsRepository());

async function ensureTags(targetId: string, names: string[]): Promise<void> {
  if (names.length === 0) return;
  const normalized = tagsService.normalizeTags(names) ?? [];
  await tagsService.syncTags('RESOURCE', targetId, normalized);
}

async function attachEmbeddedMarkdown(
  creatorId: string,
  embedded: { fileName: string; content: string },
  storage: FileStorage,
): Promise<string | null> {
  try {
    const buffer = Buffer.from(embedded.content, 'utf8');
    const ext = 'md';
    const key = `resource-${randomUUID()}.${ext}`;
    await storage.put(key, buffer, 'text/markdown; charset=utf-8');
    const [inserted] = await db
      .insert(attachments)
      .values({
        key,
        originalName: embedded.fileName,
        size: buffer.length,
        mime: 'text/markdown; charset=utf-8',
        uploaderId: creatorId,
      })
      .returning({ id: attachments.id });
    return inserted?.id ?? null;
  } catch (error) {
    console.warn(
      '[seed-resources] 内置 Markdown 附件写入失败，将以纯链接/正文形式写入：',
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

async function main(): Promise<void> {
  loadLocalEnv();

  const authorCandidates = await db
    .select({ id: users.id, nickname: users.nickname, role: users.role })
    .from(users)
    .where(inArray(users.role, ['ADMIN', 'WHEEL', 'ALUMNI']))
    .orderBy(users.createdAt)
    .limit(1);

  const author = authorCandidates[0];
  if (!author) {
    console.error('[seed-resources] 失败：未找到 ADMIN / WHEEL / ALUMNI 账号，请先执行 pnpm seed:admin');
    process.exit(1);
  }

  const cfg = configuration();
  const storage: FileStorage =
    cfg.storage.driver === 'r2'
      ? new R2StorageService(cfg.storage.r2)
      : new LocalStorageService(cfg.storage.localDir);
  const now = new Date();
  let createdCount = 0;
  let skippedCount = 0;

  for (const def of SEED_RESOURCES) {
    const existing = await db
      .select({ id: resources.id })
      .from(resources)
      .where(eq(resources.title, def.title))
      .limit(1);

    if (existing.length > 0) {
      skippedCount += 1;
      continue;
    }

    const attachmentId = def.embeddedMarkdown
      ? await attachEmbeddedMarkdown(author.id, def.embeddedMarkdown, storage)
      : null;

    const inserted = await insertWithUniqueSlug(
      def.title,
      async (slug) => {
        const rows = await db
          .select({ id: resources.id })
          .from(resources)
          .where(eq(resources.slug, slug))
          .limit(1);
        return rows.length > 0;
      },
      async (slug) => {
        const [row] = await db
          .insert(resources)
          .values({
            title: def.title,
            slug,
            description: def.description,
            url: def.url,
            category: def.category,
            status: 'PUBLISHED',
            pinned: Boolean(def.pinned),
            pinnedAt: def.pinned ? now : null,
            attachmentId,
            creatorId: author.id,
          })
          .returning({ id: resources.id, slug: resources.slug });
        return row;
      },
    );

    if (inserted) {
      await ensureTags(inserted.id, def.tags);
      createdCount += 1;
      console.log(`[seed-resources] 已写入 [${def.category}] ${def.title} (${inserted.slug})`);
    }
  }

  console.log(
    `[seed-resources] 完成：新增 ${createdCount} 条，跳过已存在 ${skippedCount} 条，发布者=${author.nickname}(${author.role})`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error('[seed-resources] 失败：', error instanceof Error ? error.message : error);
    process.exit(1);
  });
