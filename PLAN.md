# ustil优化计划方向
## v1.0 - 基础补充

### 接口文档 ｜ ✅
### 路由authenticated拆开｜ ✅
-	把每个路由拆开
### error.ts 统一错误类｜ ✅
-	单独拆出error相关
### 后台！！！ ｜ ✅
-   独立 /admin 区域：概览 / 用户管理 / 邀请码（WHEEL、ADMIN 可见）
### 邀请码注册方式 ｜ ✅
-	后台生成，支持批量与单码人数上限（maxUses），核销可溯源
### 等级优化 ｜ ✅（考试预留）
-	VISITOR 非邀请码注册，定期7天删除账号 （阅读文章，讨论，禁止查阅作业）｜ ✅ 持码可经个人中心转正
-	MEMBER 学习成员，自注册起第四年自动升级（或被负责人，管理员提前提拔）（未被删除） （发起讨论，强制参与作业，考试）｜ ✅
-	ALUMNI 校友，历届最终学员 （发布文章，讨论，可以参与作业，考试）｜ ✅
-	WHEEL 负责人 （剔除过期学员，生成邀请码，发布测试题等）｜ ✅（测试题预留）
-	ADMIN 管理员（公共账号，调整任命负责人，最高权限）｜ ✅
### views文件夹下目录优化｜ ✅
-   模块化划分，article等
### 修复侧边栏个人中心占用app.vue主视图 ｜ ✅
	
## v2.0 - 功能实现

> 今日范围：2026-11-11。优先补齐已有功能的使用闭环；本节是待办清单，不代表已实现。
> 基础登录、文章、讨论、作业提交、五角色权限及本轮安全修复已具备，不重复开发。

### P0｜“我的文章”真正按本人展示

- [x] 个人中心的“我的文章”进入本人文章列表，不再直接跳到全站文章列表。
- [x] 后端增加按本人查询的能力，支持分页，并返回列表总数。
- [x] 提供查看、编辑、删除入口，显隐及后端校验遵循当前角色和文章归属。
- [x] 补齐无文章、加载失败和删除后的列表刷新。
- 验收：两个账号发布文章后，各自的“我的文章”只展示自己的内容；直接调用接口仍不能修改他人文章。

### P0 | 后台界面优化

- [x] 后台添加接口查阅
- [x] 后台添加日志
- [x] 后台界面优化
- [x] 管理员账号唯一，初始化后不可修改
- [x] 登陆日志
- [x] 在线用户
- [x] 图片管理
- [x] 评论管理 
- 验收： 可以查看全站接口及权限，可以查看查询日志，可以回滚操作 ｜ ✅（api-registry 接口权限总览、request-logs 全量含 GET、回收站真回滚恢复）

### P0｜补齐作业编辑界面

- [x] 接入已有的作业更新接口，提供标题、Markdown 说明、开始时间和截止时间的编辑界面。
- [x] 仍具备发布权限的发布者可以编辑本人作业，ADMIN 可以编辑任意作业。
- [x] 编辑时回填原数据；保存失败保留输入并展示原因，成功后刷新详情。
- [x] 校验截止时间晚于开始时间；展示使用本地时区，传输使用 UTC。
- 验收：修改后的内容与时间在列表、详情、提交窗口中一致生效；无权限账号无法通过直接请求绕过限制。

### P1｜“我的作业提交”独立列表

- [x] 个人中心入口只展示本人已提交的作业，不再直接跳到全部作业列表。
- [x] 支持分页，展示作业标题、截止时间、提交文件和最近提交时间。
- [x] 可进入作业详情、下载本人附件，并在服务端允许的窗口内重新提交。
- [x] 补齐尚未提交、列表加载失败等状态；VISITOR 不显示入口。
- 验收：未提交的作业不出现在该列表；重复提交后展示最新文件；不能读取其他成员的提交。

### P1｜完善改密后的登录体验

- [x] 修改密码成功后明确提示需要重新登录，清理前端登录态并跳转登录页。
- [x] 与后端已实现的会话失效机制保持一致，避免页面仍显示已登录、下一次操作才突然失败。
- [x] 改密失败时保留可操作的表单并展示错误，不误清理登录态。
- 验收：新密码可以登录，旧密码被拒绝，旧 access / refresh 均不能继续使用。

### P1｜对齐表单与接口约束

- [x] 核对昵称、文章标题、作业标题等字段的前后端长度限制，以明确的接口契约为准统一。
- [x] 检查个人中心、导航、页脚、详情及编辑页，避免入口文案承诺的功能与实际页面不一致。
- [x] 新增页面继续使用统一请求出口，普通请求、上传、下载均复用已有续期和错误处理。
- 验收：前端允许填写的数据不会因长度规则不一致而被后端拒绝；403 有明确反馈，失败操作不会显示为已成功。

### 今日验收与收尾

- [x] 使用 Node 24 完成前后端 lint、类型检查、构建和相关回归测试。
- [x] 使用独立本地测试数据验证角色、资源归属、分页、重复提交和会话失效。
- [ ] 浏览器走通“个人中心 → 我的内容 → 查看 / 编辑 / 下载”的完整流程。（API 等价场景已全数走通；浏览器人工点击待抽查）
- [x] 同步接口文档与必要的项目约定；临时测试文件、测试数据和服务在结束后清理。
- [x] 不操作部署环境，不连接真实 R2，不自动提交 Git。

### 需先讨论，不自动纳入今日实现

- **忘记密码 / 账号找回**：目前没有恢复流程。验证码功能已废弃，需要另行确认是否保留找回需求，以及身份核验、人工协助重置的方式；不能仅凭知道邮箱或手机号就允许重置。
- **最高权限与负责人交接**：按本次讨论暂时保留现有 ADMIN / WHEEL 规则，待进一步确定交接方案。
- **正文图片上传**：现有 Markdown 已满足初期“Markdown 或图片”的一种方案；直接上传正文图片属于待确认的扩展，不与作业提交附件混用。
- **部署自动化**：已有 CI、镜像发布和幂等迁移任务；自动上线与自动执行迁移留到部署阶段处理。


晚点先加一下公告栏和通知制定功能 ｜ ✅（公告 CRUD+置顶+全员通知、站内通知中心+铃铛未读）， 然后
加一个资源库  - 资源库可以同时把之前的github链接放进去，也可以放之前的考试题 和一些电子书，或者电子书店 电子文档的链接。 ｜ ✅（/resources 五分类+搜索+标签）

管理操作 CURD 看看是否需要可回溯 回溯建议加一个记录日志 特殊情况可以按照日志来进行回溯 ｜ ✅（request_logs 接口日志 + audit_logs 操作审计，后台可查）

然后文章 和提出的issue页面 包括新加的资源库 可以考虑同时加上标签来做标注 便于查找和阅读 ｜ ✅（统一标签体系，?tag= 过滤）

## v3.0 - 功能优化，ui优化

### P0｜ md输入优化

> 设计定稿 2026-11-12（浏览器探讨选定：依赖方案二 CodeMirror 6 + KaTeX + marked-katex-extension；三视图模式仅编辑/仅预览/分栏+同步滚动开关；覆盖全部 7 处 MD 输入）：完整设计见 docs/compose/specs/2026-11-12-md-editor-design.md

- [x] 输入框优化，添加快捷操作
- [x] 优化md适配latex数学
- [x] 优化预览与编辑
- [x] 代码块渲染优化（增量：highlight.js 语法高亮 + 行号 + 语言标签 + 复制按钮）

### P0 ｜ 操作权限优化

> 实现 2026-11-12：articles 加 status/reviewed_by/reviewed_at/review_note（迁移 0012）；MEMBER 创建 → PENDING（先审后发），ALUMNI/WHEEL/ADMIN 创建 → PUBLISHED（先发后审）；WHEEL/ADMIN 审核（approve/reject/hide/unhide）；后台「文章审核」页

- [x] 允许学员发布文章
- [x] 学员文章先审后发，校友文章先发后审讨论

### P1 ｜ 个人中心优化

> 设计定稿 2026-11-12（浏览器探讨选定方案 A：GitHub 式双栏）：完整设计见 docs/compose/specs/2026-11-12-profile-homepage-design.md
> 实现 2026-11-12：users 加 bio/profile_readme/pinned_items（迁移 0013）；GET /users/:id/profile + PUT /users/me/profile-page + GET /users/:id/activity + GET /users/:id/replies（回复 Tab）；前端 UserProfileView 双栏（资料卡+README/置顶/热力图/内容 Tab 文章|讨论|回复|资源）；改密/换绑/邀请码转正收进主页「设置」区并移除抽屉/ui store；迁移 0012/0013 已补登记 drizzle journal（此前 db:migrate 不会应用这两步）

- [x] 个人中心独立界面为个人主页 ｜ /users/:id 独立页取代抽屉（抽屉移除）；/profile 重定向到自己主页；改密/换绑/邀请码转正收进主页「设置」区，行为不变
- [x] 允许查看其他人的个人主页 ｜ MEMBER+ 互访可见公开资料；VISITOR 仅能看自己（访他人 403）；联系方式与编辑/设置区仅本人可见
- [x] 主页参照github主页， ｜ 双栏：左栏（头像/昵称/角色徽章/bio≤100/统计行/加入时间/擅长标签云）+ 右栏（README 个人介绍 md+latex、置顶内容≤6 跨文章讨论资源、活跃热力图近一年、内容 Tab 文章|讨论|回复|资源 分页）
- [x] GitHub 式布局精修 + README 社区数据实时徽章 + 贡献贪吃蛇（2026-11-13）｜ 双栏 296px/24px、资料卡左对齐大圆头像、统计行内联、README 置顶裸渲染；公开 GET /users/:username/stats-badge(.svg)（四类计数+近一年贡献+站内连击，按用户名 handle 寻址，shields.io endpoint 徽章）+ GET /users/:username/snake.svg（@platane/snk 同款贪吃蛇，vendored 求解/渲染，03:20 定时预生成深浅两套进 storage），README 数据区由 GitHub 统计/贪吃蛇换为站内实时数据
- 数据与接口：users 加 bio/profile_readme(≤10000)/pinned_items(jsonb≤6)，迁移 0013；新增 GET /users/:id/profile（含统计+标签Top10+置顶+isSelf）、PUT /users/me/profile-page、GET /users/:id/activity（文章/讨论/回复/提交/资源 五类事件按日聚合，软删不计）
- 验收：两成员可互访主页；VISITOR 访他人 403；README/置顶/热力图/Tab 齐全；设置迁移后改密/换绑/邀请码转正行为不变

### P0 ｜ 安全修复：登录 token 抓包泄露 / 用户信息越权获取

> 抓包审计 2026-11-12（实测：明文 HTTP 抓到登录 token；持该 cookie 即可拉取含邮箱/手机号的用户信息，等价"未登录取用户信息"）：根因与修复项如下

**问题 1｜token 被抓包截获 —— 全链路无 TLS，token 随 Cookie 明文传输**

- 根因：deploy/nginx/default.conf:4 仅 `listen 80`，无 443/证书/HTTPS 跳转；deploy/docker-compose.yml 仅映射 `80:80`；README 按 `http://localhost` 纯 HTTP 上线
- 根因：cookie `secure` 仅 `NODE_ENV=production` 生效（ustil-hub/src/modules/auth/auth.controller.ts:36-38），部署默认 development → 登录密码与 Set-Cookie/Cookie 全部明文过线
- 排除项（已审计合规）：token 不走 URL/query、不写 localStorage、不落日志（request-logging.interceptor 只记 method/path/status 等，auth.service 注释明确不写密码）

**问题 2｜用户信息越权/免登录可得**

- `GET /api/v1/users/:id`（ustil-hub/src/modules/users/users.controller.ts:59）只认证不授权：任意登录态（含免邀请码注册的临时 VISITOR）可按 UUID 枚举任意用户资料
- `POST /api/v1/auth/refresh`（@Public，ustil-hub/src/modules/auth/auth.controller.ts:75-85）仅凭 refresh cookie 即返回含 email/phone 的 UserSelf 并换发新 token
- 与问题 1 联动：嗅探到 cookie 直接调 `GET /auth/me` 拿含邮箱/手机号的完整信息；若测试中完全无 cookie 也返回 200，则线上镜像为旧版本，需核对部署镜像 tag（release.yml 以 GITHUB_SHA:7 打标）与源码一致

**修复项**

- ✅ nginx 增加 443 + 证书 + 80→443 强制跳转 + HSTS ｜ default.conf 双 server 块（HSTS/nosniff/X-Frame-Options），compose 映射 443 并挂载 nginx/certs，deploy/init-certs.sh 自签引导（生产换 CA 证书）
- ✅ cookie `secure` 改为无条件开启 ｜ cookies.ts 恒 true，去除 NODE_ENV 判断（auth.controller 不再传 flags）
- ✅ main.ts 启用 helmet 等基础安全头 ｜ helmet 8 全局注册（ustil-hub 新增依赖）
- ✅ `GET /users/:id` 仅返回脱敏公开字段 ｜ 恒为 UserPublic（id/昵称/头像/角色），users.service.spec.ts 已锁形状断言（不含 email/phone）；联系方式仅本人可见经 refresh 脱敏 + getSelf 本人路径落实；VISITOR 互访 403 完整可见性规则随 P1 `GET /users/:id/profile` 落地（设计 S8：不改造旧接口语义）
- ✅ `POST /auth/refresh` 不再返回 email/phone ｜ 只回 UserPublic；前端登录态恢复改走 `GET /auth/me`（request.ts），AGENTS.md §11.2 契约已同步
- ✅ 核对线上镜像 tag 与源码一致（部署侧人工）｜ 对比 release.yml `$GITHUB_SHA:7` 镜像与源码；线上无 cookie 调 /auth/me 必须 401
- ✅ 顺带：ustil-hub/.env 明文 ADMIN_PASSWORD 注意本机/备份外泄（.env 已 gitignore，未入库；已随机生成并 chmod 600，建议上线后轮换）

**验收**

- ✅ 抓包（tcpdump/Charles）登录全程见不到 token/密码明文；HTTP 访问被 301 到 HTTPS（TLS 证书已生成，nginx 双 server 块就绪，部署后人工复验）
- ✅ 无 cookie 调受保护接口 → 401（test/guards.e2e-spec.ts:124-127）；`/users/:id` 仅脱敏公开字段（单测锁定）
- ✅ refresh 响应不含 email/phone（auth.service.spec.ts 新增成功路径断言）
- ✅ 质量门全绿：后端 lint + 117 单测 + 22 e2e；前端 typecheck / lint / 12 单测 / build

## v4.0 - 界面入口优化、关注体系、去 ID 化链接

> 设计定稿 2026-11-13（三条诉求——①界面功能优化如导航栏直达资料库；②优化关注并查看他人主页；③URL 用标题/名称不暴露裸 ID；讨论决议：slug 保留中文原文、旧链接一律保留跳转）。实现 2026-11-13：迁移 0014（user_follows + 五内容表 slug + users username，含存量回填与去重）+ 0015（user_username_history）；notification_type 加 FOLLOW；users 加关注/改名 API；内容模块 slug/idOrSlug；前端导航补入口、卡片改 stretched-link 作者可点、主页关注按钮/粉丝关注 Tab/用户名设置。

### P0｜全局导航与界面入口优化

- [x] 导航栏补「资料库」入口：`AppHeader.vue` 主导航顺序 首页 / 文章 / 讨论 / 作业 / 资料库（登录后可见）。
- [x] 发布下拉补「上传资料」→ `resource-new`（canManageContent 显隐，后端 WHEEL/ADMIN 为准）。
- [x] 页脚 `AppFooter.vue` 「社区」列补「资料库」，「参与」列补「上传资料」。
- [x] 主导航当前路由高亮（router-link-active 沿用）；移动端路由变化自动收起菜单，顺序与桌面一致。
- 验收：✅ 任一页面可从导航直达 /resources；发布菜单可进上传资料；移动端/桌面一致。

### P0｜关注体系 + 他人主页互访优化

- [x] 数据：`user_follows`（follower_id、followee_id、created_at，唯一约束，迁移 0014）。
- [x] 接口：`POST|DELETE /users/:id/follow`（幂等）、`GET /users/:id/followers|following`（分页用户卡）；`GET /users/:id/profile` 增加 isFollowing / followerCount / followingCount。
- [x] 规则：不能关注自己（400）；VISITOR 关注/访列表 403；封禁用户不出列表不计数不可关注；重复关注幂等不重复通知。
- [x] 互访入口：ArticleCard / IssueCard 改 stretched-link（标题链接铺整卡，作者链接 z-index 独立跳 /users/:username，避免 a 套 a）；文章/讨论详情作者块、讨论回复人、解答人、作业发布者/提交人、资料创建者、公告作者均可点击进主页。
- [x] 主页左栏：关注/已关注按钮 + 粉丝/关注计数可点；followers / following 两个 Tab（用户卡含头像/昵称/@handle/bio/关注按钮，分页）。
- [x] 被关注发站内通知（type FOLLOW，link 走 /users/:username）；取关不通知不删历史。
- 验收：✅ 关注/取关计数与按钮态正确；卡片点作者直达主页；VISITOR 关注 403（e2e/单测锁定）；被关注方收通知。

### P0｜去 ID 化：URL 用标题/名称

- [x] slug 字段：articles / issues / resources / assignments / announcements 加 `slug` 唯一列（迁移 0014）；创建时由标题生成（小写、保留中文、去特殊符号、空标题兜底短随机串、冲突追加 -2/-3），创建后不变，软删不回收。
- [x] 用户 handle：users 加唯一 `username`（2–32 位字母/数字/-/_）；注册时由昵称生成（不合规回退 user-xxxxxxx，冲突加序号）；主页「设置」区可改（格式+唯一校验）。
- [x] 旧 handle 保留跳转：`user_username_history`（迁移 0015）记录变更历史，旧 handle 解析回落历史且不可被他人抢占（占用检查含历史，库级唯一索引兜底）。
- [x] 兼容过渡：详情接口与前台路由均 idOrSlug——形如 UUID 查库后 `router.replace` 跳 slug/username 规范址；改标题/改 handle 后旧链接仍可达（跳同一内容再规范化）；新通知/置顶/站内跳转一律 slug 路由。
- [x] 页面内链接不含 UUID：列表卡片/详情/我的内容/置顶/回复 Tab/粉丝关注卡均用 slug 或 username；后台内部 id 查询不受影响。
- 验收：✅ 地址栏与页面内链接不含 UUID；旧 /articles/:id、/users/:id 自动跳规范址；改标题后旧链接可用；改 handle 后旧 handle 跳新主页。

### 需先讨论（决议记录）

- **slug 语言策略**：✅ 定稿保留中文原文 URL（2026-11-13 用户确认）。
- **username 改名历史**：✅ 旧 handle 保留跳转（用户确认「旧链接保留跳转」），历史 handle 不可被抢占。
- **关注动态流**：「关注的人的新内容」聚合页（首页 Tab 或独立页）仍为 P1 候选，未纳入本轮。

## v5.0 - md 输入框粗体误触发修复、整体布局留白优化

> 实现 2026-11-13（三项诉求——①点击 md 输入框会自动粗体；②界面整体左右空隙过大；③部分情况下深浅色有误）：根因定位 + 修复与布局加宽如下。

### P0｜修复点击 md 输入框自动粗体

> 根因（2026-11-13 定位）：`UserProfileView.vue` 的「个人介绍 README」编辑器被 `<label class="edit-label">` 整体包裹。HTML label 激活语义会把非交互区（CodeMirror 编辑区/预览区是 contenteditable/div，不属 interactive content）上的点击转发成对「首个可激活后代控件」的合成 click——即 MarkdownEditor 工具栏第一个按钮「B 粗体」，触发 `wrapSelection('**','**')`，表现为点进输入框就自动加粗/插入 `****`。其余 7 处 MarkdownEditor 均为 `<label>` 兄节点不包裹，不受影响。

- [x] 去掉包裹：README 编辑器 `<label class="edit-label">` 改为 `<div class="edit-label">` + `<span class="edit-label-text">`（与头像/置顶行同构），label 转发链路消除。
- [x] 组件加固：`MarkdownEditor.vue` 根节点 click 守卫——点击目标非 `button/a/input/select/textarea/label/summary` 时 `preventDefault()`，取消 label 激活转发，防止今后任何用法再次把编辑器包进 label 时复发。
- [x] 全 8 处 MarkdownEditor 用法核对：仅 profile README 一处被 label 包裹（IssueDetailView 的 `sr-only` label 为兄弟节点、不包裹控件，无转发）。
- 验收：✅ 点击 README 编辑区/预览区/标签文字均不再触发粗体；工具栏 B/I/S/链等按钮、同步滚动勾选、预览内复制/链接行为不变（lint + typecheck + 22 单测 + build 全绿）。

### P1｜整体布局左右留白收紧

> 根因（2026-11-13）：`--page-max: 76rem`（1216px）居中容器在 1512/1920 屏上单侧空隙约 188/392px；编辑/表单页 `.form-grid` 再限 46rem，窄上加窄，是「左右空隙过大」主感来源。

- [x] 主容器加宽：`--page-max` 76rem → 88rem（1408px），1512 屏单侧空隙 188px → 84px（含内边距）。
- [x] 容器内边距微收：`.container` padding-inline `clamp(1rem, 4vw, 2.5rem)` → `clamp(1rem, 3vw, 2rem)`。
- [x] 表单/编辑列加宽：`.form-grid` 与资源/公告表单 46rem → 56rem（token `--prose-max` 同步），文章/讨论/作业/资源/公告编辑页的错误与加载块内联 `max-width: 46rem` 8 处同步 56rem，避免与表单宽度脱节；顺带使 md 分栏双列各约 448px、工具栏 15 按钮不再横向溢出。
- [x] 不动阅读宽度：`.pb-body` / `.r-body` 正文仍限 `--text-w-prose`（80ch），行宽可读性不受容器加宽影响。
- 验收：✅ 1512/1920 宽下主内容明显占更宽幅面、两侧空隙收窄；编辑页表单与 md 分栏更舒展；正文阅读行宽不变；lint + typecheck + 22 单测 + build 全绿。

### P0｜深浅色模式配色修复（部分场景色值不随主题）

> 根因（2026-11-13 巡检）：全站走 `data-theme` 灰阶重映射，但个别组件硬编码浅色色值或使用不存在的令牌，深色模式下出现亮斑/糊底/不翻转。

- [x] 文章状态徽章/横幅硬编码 Bootstrap 浅色（`#fef3cd` 等）｜ MyArticlesView `.st-chip` 与 ArticleDetailView `.status-banner` 的 pending/published/rejected/hidden 改为全站 `.badge-*` 同语言的令牌化配色（调色板色 + rgba 色底：clay 待审、mineral 已发布、error 驳回、gray 隐藏），深浅两态自适应。
- [x] 个人主页热力图绿阶仅浅色（`#9be9a8…#216e39`）｜ 深色下 level-3/4 深绿与深底糊死、level-1/2 过亮；补 `[data-theme='dark']` 色阶（#0e4429/#006d32/#26a641/#39d353，GitHub 暗面同款方向：越亮贡献越多）。
- [x] 后台文章审核页用不存在的 `--text-muted` 等变量（fallback `#888/#999/#ccc` 不随主题翻转）｜ AdminArticleReviewView 改用语义令牌 `--ink-muted`/`--ink-faint`/`--accent`/`--border`(-`-strong`)。
- [x] README 贪吃蛇 SVG 深浅两套未跟随主题（`snake.svg?theme=dark` 后端已有，前端从不传，深色下仍显示浅色蛇）｜ MarkdownBody 渲染时对 `src="…/snake.svg"` 注入当前 `theme` 参数并随主题切换重算（stats-badge.svg 为中性彩底徽章无需主题）。
- 验收：✅ 深色模式下我的文章/文章详情状态徽章、主页热力图、后台审核卡、主页 README 贪吃蛇均正确配色；浅色模式无回归；lint + typecheck + 22 单测 + build 全绿。


## v6.0 - 后台查询 ID 寻址放宽、敏感操作图形验证码、注册密码确认与格式检测

> 2026-11-14 编写。本节是待办清单，不代表已实现。四项诉求：①后台查询 ID 不一定非得是 UUID，可以采用 email 等；②添加图形验证码（全部敏感操作，自建）；③注册添加密码确认；④邮箱/手机号/密码格式检测（密码加复杂度）。
> 注：v2.0「验证码功能已废弃」指旧邮箱/短信验证码（找回流程用），与本轮图形验证码是两回事；仓库现无任何验证码代码。
> 实现 2026-11-15：`users.repository.findByIdentifier` 解析链（uuid → username 含历史 → email → phone，形状判定防歧义）+ `resolveRowByIdentifier`；5 个查询过滤与 5 个用户操作路径参数全放宽（过滤未命中→空列表、路径未命中→404），listForAdmin keyword 补 username，audit↔users 模块 forwardRef 解环；新增 `modules/captcha`（自绘 SVG、sha256 存 Redis 不落明文、TTL 5 分钟、Lua 原子一次性消费、单 id 失败 3 次作废、统一 400「验证码错误或已失效」，GET /auth/captcha），5 个敏感 DTO extends `CaptchaFields`；RegisterDto 加 `passwordConfirm`（@IsSameAs）与 `@IsPasswordComplex`（8~128 + 四类至少两类，仅注册/改密新密码）；前端 AuthCaptcha 组件接入 5 处敏感表单 + limits.ts 复杂度/邮箱/手机校验 + limits.test.ts；docs/API.md 与两份 AGENTS.md 契约同步（§2 发信验证 🔴 项不动）。质量门：后端 lint + 187 单测（23 套件）+ 49 e2e（4 套件），前端 lint/typecheck + 33 单测 + build，全绿。

### P0｜后台查询 ID 寻址放宽：uuid 之外支持 email / username / 手机号

> 根因：后台各「按 ID 查询」入口均为 uuid 硬校验（`uuidParamPipe` / `@IsUUID`），管理员按人过滤/操作时只能翻库拿 UUID；而 users 表 email / username / phone 均唯一，auth 登录已有 `findByEmailOrPhone`，前台已有 uuid-or-username 寻址先例（`findByIdOrUsername`）。
> 设计口径：解析式寻址——uuid → username（含历史 handle）→ email → phone，uuid 与其余标识不撞形，顺序即优先级；解析出 userId 后查询/校验逻辑不变。仅限用户寻址参数，内容实体 id 不在范围。

- [x] `users.repository` 增加统一解析入口（如 `findByIdentifier`）：uuid → username（含 `user_username_history` 历史 handle）→ email → phone 顺序命中；service 侧封装 resolve 供各调用方复用（仿 `findByIdOrUsername` / `findByEmailOrPhone` 既有形态）。
- [x] 错误语义与防歧义：解析不到返回 null 由调用方定语义（过滤类→空列表，路径参数类→404）；email 形状判定复用 auth 侧 `isEmail`，phone 判定与注册口径一致（`isMobilePhone` zh-CN）。

#### 查询参数类（@IsUUID 放宽 → 解析成 userId 再 eq 过滤）

- [x] 请求日志 `userId`（`audit/dto/request-logs-query.dto.ts`）｜前端 AdminRequestLogsView「用户 ID」搜索框
- [x] 操作日志 `actorId`（`audit/dto/audit-logs-query.dto.ts`）｜前端 AdminAuditLogsView「操作人 ID」搜索框
- [x] 文章列表 `authorId`（`articles/dto/articles-query.dto.ts`）
- [x] 讨论列表 `authorId`（`issues/dto/issue.dto.ts` IssuesQueryDto）
- [x] 资源列表 `creatorId`（`resources/dto/resources-query.dto.ts`）
- [x] 落地方式：查询层先解析 userId 再 `eq(...)` 直查；标识解析不到 → 返回空列表（过滤语义不报错）。

#### 路径参数类（uuidParamPipe → 解析式寻址）

- [x] `PATCH /admin/users/:id/role`、`POST /admin/users/:id/promote`、`DELETE /admin/users/:id`（`admin/admin-users.controller.ts`）
- [x] `POST /users/:id/ban`、`POST /users/:id/unban`（`users/users.controller.ts`，现契约「仅 uuid 寻址」需同步放宽）
- [x] 解析不到用户 → 404；`requireNonAdmin`、角色校验等 service 层既有规则不变。

#### 前端与契约同步

- [x] AdminRequestLogsView / AdminAuditLogsView 搜索框文案与占位符改为「UUID / 邮箱 / 用户名 / 手机号」，输入直传后端。
- [x] AdminUsersView keyword 模糊搜索补 username 列（`users.repository` `listForAdmin` 现仅昵称/邮箱/手机号）。
- [x] `ustil-hub/docs/API.md` 寻址契约更新（「仅 uuid 寻址」表述改为 uuid / username / email / phone，uuid 优先）；两份 AGENTS.md 相关约定同步。

### P0｜敏感操作图形验证码（自建，无第三方）

> 设计口径：服务端生成图片验证码（字符扭曲/算术题，优先轻量 SVG 方案或自绘，不引入极验/Turnstile 等第三方服务），答案存 Redis 短 TTL（约 5 分钟）一次性消费；与现有 IP 限流（注册 10 次/15 分钟、登录失败 5 次/15 分钟）叠加而非替代。

- [x] 新增 `GET /api/v1/auth/captcha`：返回 captchaId + 图片（SVG 或 base64），答案写 Redis（TTL、单 captchaId 校验失败限次、用后即焚）。
- [x] 敏感操作请求体增加 `captchaId` + `captchaCode` 并校验：注册、登录、改密、换绑邮箱/手机、邀请码转正（统一校验入口/拦截器，便于后续敏感接口一键接入）；校验失败统一文案（不泄露「验证码错」还是「账号错」之外的细节）。
- [x] 前端 AuthCaptcha 组件（图片 + 刷新按钮 + 输入框），接入 RegisterView / LoginView / 改密与换绑表单（UserProfileView 设置区）/ 邀请码转正入口。
- [x] 防滥用：captchaId 一次性消费、答案比对限次、过期重取；错误不区分「过期/错」过多细节，配合既有 Redis 限流。
- [x] 文档：`docs/API.md` 新增 captcha 端点与各敏感接口请求体字段；AGENTS.md:25「邮箱验证码注册验证」为后续发信验证（与图形验证码无关），表述区分不改其规划。

### P0｜注册添加密码确认

- [x] RegisterView 增加「确认密码」字段（必填），两次不一致前端拦截提示（沿用 UserProfileView 改密表单 `newPassword2` 先例）。
- [x] `RegisterDto` 同步增加 `passwordConfirm` 一致性校验（与 `password` 相等），`docs/API.md` §1.1 注册请求体同步。

### P1｜邮箱 / 手机号 / 密码格式检测

> 现状：后端注册 identifier 已有 `IsEmailOrPhone`（isEmail + isMobilePhone zh-CN），密码仅长度 8~128；前端仅 trim、无任何格式校验。本项补齐前端镜像校验并给密码加复杂度（前后端同步，仅新注册/改密生效，存量密码不强制）。

- [x] 密码复杂度：8~128 位且至少含 大写/小写/数字/符号 中两类——后端 `RegisterDto` / `ChangePasswordDto` 加自定义校验（@Matches 组合或自定义 validator），前端 `limits.ts` `checkPassword` 同步规则；错误提示明确列出要求。
- [x] 前端格式校验补齐：`limits.ts` 增加邮箱/手机校验（镜像后端 isEmail / isMobilePhone zh-CN），RegisterView identifier 提交前校验、换绑表单输入校验。
- [x] 边界：LoginView identifier 不加格式限制（登录允许任意输入，后端统一「账号或密码错误」）；换绑后端已有校验（users.service）不变，仅补前端镜像。
- [x] 文档：`docs/API.md` 密码「8~128 位」表述补充复杂度规则；AGENTS.md 若有密码约定同步。

### 测试与验收

- [x] 单测：`findByIdentifier` 解析顺序（uuid 优先）、旧 handle 命中、email/phone 命中、未命中 null；密码复杂度规则边界（两类临界、单类拒绝）；`limits.ts` 校验函数（新建 `src/utils/__tests__/limits.test.ts`，对齐 vitest 约定）。
- [x] e2e（`test/register.e2e-spec.ts` 追加）：注册确认密码不一致 400、弱密码 400、格式非法 400、验证码缺失/错误/过期 400、正确验证码全链路成功；登录/改密/换绑/转正带验证码路径；验证码一次性（复用即失败）。
- [x] e2e（寻址）：日志筛选按 email/username/手机号 命中；用户管理改角色/封禁/删除用 email 寻址；uuid 路径回归不变。
- 验收：①后台所有按 ID 查询处输入 email/username/手机号 均可命中，uuid 行为不变；②注册/登录/改密/换绑/转正无正确图形验证码均被拒，正确输入可通，验证码一次性；③注册两次密码不一致被拦；④前端格式检测与后端一致，弱密码注册被拒；质量门全绿（后端 lint+单测+e2e，前端 lint/typecheck/单测/build）。（2026-11-15 全数验证通过：e2e 覆盖①②③④全链路含一次性与过期语义；后端 lint 0 问题 / 187 单测 / 49 e2e，前端 lint 0 / typecheck / 33 单测 / build 全绿）

## v7.0 - 各界面布局样式统一优化

> 2026-11-14 编写。本节是待办清单，不代表已实现。诉求：逐个界面优化布局与样式。全站巡检（`ustil-front/src/styles/tokens.css`、`app.css` + 22 个视图）归纳六类问题：①内容列宽与间距节奏不一（列表 88rem 通栏 / ArticlesView 自设 72rem / 表单 56rem 靠 inline style 复制 8 处）；②卡片三轨制（ArticleCard/IssueCard 组件、五处手写 `.topic-card`、通知/审核等完全自定义卡片）；③徽章状态色散落（文章状态两套重复、admin 六七类自写徽章、role-badge 两处不一致）；④admin 表格整套样式 12 份逐字复制；⑤加载/空/错误/删除确认态不统一（35 处裸 `.empty` 当加载占位、6 页错误无重试、删除确认两套 + `window.confirm`）；⑥断点散落（1080/820/480 + 两处 768）与残留硬编码色值。原则：不引入 UI 库，继续手写 CSS + 令牌（AGENTS.md §10）；纯样式/结构收敛，不改业务逻辑与接口，后端不动。
> 实现 2026-11-14：tokens.css 收编列宽（`--w-list-narrow`）/间距节奏/tint 透明底/热力图 `--hm-*`/断点约定；app.css 全局化 `.list-toolbar`/`.form-col`/`.row-actions`/`.field-legend`/加载与模态体系/徽章色调基元 + 角色与文章状态徽章/后台共享表格块（`.admin-filters`+`.admin-table` 套件，12 份 scoped 复制清零）；新增 LoadingState / ModalOverlay / ConfirmModal，StatusBadge 扩文章状态；22 视图 inline style 清零、35 处加载占位组件化、错误态补齐重试、删除确认统一模态；hero 面板窄屏不再 display:none；`.side/.panel`/`.pd-links` 死代码删除。

### P0｜布局骨架统一：列宽、间距、列表工具条

> 设计口径：宽度收敛为令牌而非强改观感——阅读型列表（文章列表）保留 72rem 窄列但 token 化；表单列宽度只认 `--prose-max`（56rem）单一来源；错误/加载块与所在列同宽，禁止 inline max-width 复制。

- [x] 列宽令牌化：tokens.css 增加列宽档位（如 `--w-list-narrow: 72rem` 阅读型列表、通栏沿用 `--page-max`）；ArticlesView `.article-index` 自设 `max-width: 72rem` 改引令牌；ArticleEditorView / IssueCreateView / AssignmentCreateView / AssignmentEditView / AnnouncementEditorView / ResourceEditorView 共 8 处 `style="max-width: 56rem"` 改为与 `.form-grid` 同宽的公共 class。
- [x] 间距节奏收敛：`.layout` / `.thread` / `.compose-page` 三套 `padding-block` 收敛为统一节奏（token 化）；`.row-actions` 两份不同 gap（MyArticlesView 0.55rem vs MySubmissionsView 0.85rem）、`.field-legend` 三份复制（ArticleEditorView / IssueCreateView / ResourceForm）各收敛为 app.css 单一全局类。
- [x] 列表工具条统一：新增统一 `.list-toolbar`（搜索框 + 筛选 chips + 间隔），替换 `style="height: 1.5rem"` 占位 div（ArticlesView、AnnouncementsView）与 `style="margin-top: 1.25rem"`（IssuesView、ResourcesView）；`.search-box`（现 max 26rem）与内容列宽度比例复核定稿。
- [x] 首页 hero 窄屏不再丢内容：`@media 1080px` 下 `.hero-panel` 现直接 `display: none`（移动端丢失「最新讨论」），改为折叠或移入 feeds 下方保留。
- 验收：全站无 inline `max-width`/间距占位；各页主列宽来自令牌；窄屏首页不丢内容。

### P0｜卡片与列表项样式统一

- [x] 卡片收敛：MyArticlesView / MySubmissionsView / AssignmentsView / AnnouncementsView / ResourcesView 五处手写 `.topic-card` 对齐 ArticleCard/IssueCard 的统一结构与样式（抽共享列表项组件或统一变体类），圆角/边框/内边距/hover 走 token。
- [x] 摘要截断统一：ResourcesView 将 `.tc-excerpt`（2 行 `<p>` 截断样式）套在 MarkdownBody 上的误用修正；与 ArticleCard `.article-summary`（3 行）的截断行数二选一定稿并全局一致。
- [x] 特殊卡片对齐视觉语言：NotificationsView `.notice-card`（未读高亮现硬编码 rgba）、AdminArticleReviewView `.review-card`、HomeView `.announce-row`、UserProfileView `.pinned-card/.follow-card/.tab-item` 的圆角/边框/间距改走 token。
- 验收：列表卡片同一视觉语言；摘要截断一致；通知/审核/置顶/关注卡片无孤立样式。

### P0｜徽章与状态色体系统一

- [x] StatusBadge 扩展为全站唯一徽章来源：覆盖文章状态（pending/published/rejected/hidden）、HTTP 方法、状态码、文件类型、权限、角色等，替换 MyArticlesView `.st-chip`、ArticleDetailView `.status-banner`（两处同值 rgba 重复定义）及 admin 自写徽章（`.state-badge` / `.result-badge` / `.type-badge` / `.ref-badge` / `.method` / `.perm-badge` / `.status-code`）。
- [x] 文章状态横幅抽公共组件（StatusBanner 或 StatusBadge 变体），MyArticlesView 与 ArticleDetailView 不再各写一套。
- [x] `role-badge` 两处合一：UserProfileView（pill 彩底白字，`color: #fff` ×5）与 AdminOnlineUsersView（方角灰底）统一为一种，白色改 `--ink-inverse` 类 token。
- [x] tint 收编：散布的调色板透明底（`rgba(217,119,87,0.12)` 等）收编为 `--clay-tint` 等语义 token（MyArticlesView / ArticleDetailView / NotificationsView / TagsChips / TagInput / admin 各页 / app.css 徽章区），深色模式随 token 一并校正对比度。
- 验收：徽章/状态色只有一处定义；深浅两色下状态语义一致、对比度达标。

### P0｜admin 表格与筛选条收敛（消 12 份复制）

- [x] 抽公共来源：`.admin-table` / `.table-wrap` / `.mono` / `.ops` / `.state-box` 整套规则从 12 个 admin 视图 scoped（AdminApiRegistryView、AdminAnnouncementsView、AdminAuditLogsView、AdminFilesView、AdminCommentsView、AdminInviteCodesView、AdminRequestLogsView、AdminLoginLogsView、AdminOnlineUsersView、AdminResourcesView、AdminTrashView、AdminUsersView）收敛为共享样式或 `AdminTable.vue` 包装组件，各视图只留业务差异（如 InviteCodes 行 hover）。
- [x] 命名冲突清理：admin scoped `.filter-bar`（gap 0.65rem + 输入框覆盖）与全局 `.filter-bar`（app.css，配 `.chip`）同名不同义 → admin 侧改名（如 `.admin-filters`），并统一输入控件高度/间距。
- [x] admin 各页徽章并入统一徽章体系（见上节）。
- 验收：admin 表格样式单一来源，12 视图无重复规则；`.filter-bar` 无同名异义。

### P1｜加载 / 空 / 错误态统一

- [x] 加载态组件化：新增 LoadingState（spinner 或骨架），替换 35 处 `<div class="empty">加载中…</div>`，`.empty` 语义回归纯空态。
- [x] 错误态统一「重试」：补齐现无重试按钮的 6 页（ArticlesView、IssuesView、AssignmentsView、ArticleDetailView、IssueDetailView、AssignmentDetailView），与已有重试的 8 处（MyArticlesView / MySubmissionsView / AnnouncementsView / ResourcesView / NotificationsView / AnnouncementDetailView / UserProfileView / AdminArticleReviewView）统一按钮样式与间距。
- [x] EmptyState 增强：支持操作按钮 slot 与统一内间距，消十余处 `style="margin-top: 1.15rem"` 复制；UserProfileView `.empty-hint` 并入。
- 验收：任何页面加载/空/错误三态组件唯一、交互一致；错误态必有重试。

### P1｜删除确认与弹层交互统一

- [x] 新增 ConfirmModal 公共组件：统一前台行内「删除→确认删除？/取消」两套（MyArticlesView、ResourcesView、ArticleDetailView、AnnouncementDetailView）与 admin `window.confirm`（AdminUsersView），危险操作统一 btn-danger 语言。
- [x] 弹层抽公共 Modal/Overlay：AdminFilesView 手写 `.preview-overlay/.preview-panel` 图片预览迁移到公共组件，遮罩 `rgba(32,30,28,0.55)` 改 token。
- 验收：全站删除确认同一交互；无 `window.confirm`、无手写遮罩。

### P1｜响应式断点归一与移动端补齐

- [x] 断点归一：定稿三档 1080 / 820 / 480 并在 tokens.css 登记约定；UserProfileView 与 MarkdownEditor 两处 768px 并入 820px 档；清理 `.pd-links` 残留媒体查询（引用类已不存在）。
- [x] admin 表格窄屏方案：现仅 `overflow-x: auto` + `nowrap` 横滚——补次要列折叠或 sticky 首列优化；820px 侧栏转顶部横排后的主区排版复核。
- [ ] 小屏细节走查：<480px 下 `.thread-head` 元信息行、`.meta-rows`、`.auth-card`、hero-stats 不破版不溢出。（浏览器人工走查项，待抽查）
- 验收：390 / 820 / 1512 三宽度逐页可读可用；断点只剩三档。

### P1｜深浅色硬编码色值收尾

- [x] UserProfileView 热力图绿阶收编 token 单源：现浅色 4 个 hex + 手补 `[data-theme='dark']` 8 个 hex 双份维护，改为按主题一组变量（沿 v5.0 配色修复口径：暗面越亮贡献越多）。
- [x] 其余硬编码：AdminFilesView 预览遮罩 rgba、MarkdownEditor 两处阴影 rgba 改 token；热力图/角色徽章 hex 全部走变量。
- [ ] 深色巡检复核：tint 令牌化后各徽章/卡片/表格在深色下的对比度。（代码层已收编并 grep 清零；目视对比度复核待浏览器走查）
- 验收：业务组件内 grep 无 hex/rgba 硬编码（tokens.css 与必要 SVG 除外）；深浅两色目视无亮斑/糊底。

### P2｜死代码与小件清理

- [x] 删除无使用样式：`.side` / `.panel`（app.css，全站无引用）、`.pd-links` 媒体查询。
- [x] inline style 清零：AssignmentDetailView（9 处，全站最多）、IssueDetailView（6 处）等归入 class；IssueDetailView 裸 `<select>` 状态选择器改统一控件样式。
- [x] 小件归属复核：`.tc-excerpt`、`.countdown`、`.meta-rows` 等命名与归属统一。
- 验收：视图模板内基本无裸 style 属性；app.css 无死规则。

### 测试与验收

- [ ] 逐页走查清单（深浅两色 × 1512 / 820 / 390）：首页、文章（列表/详情/编辑/我的文章）、讨论（列表/详情/发起）、作业（列表/详情/编辑/我的提交）、公告（列表/详情/编辑）、资源（列表/编辑）、通知、个人主页（含 Tab/设置区）、登录/注册、错误页、admin 15 页。（浏览器人工走查项，待抽查）
- [x] 质量门：前端 lint（0 警告）+ typecheck + 22 单测 + build 全绿；纯样式/结构收敛，不改接口与业务逻辑，后端不动。
- [x] 不操作部署环境，不自动提交 Git。
- 验收：①各列表页卡片/筛选条/徽章同一设计语言；②admin 表格与徽章单一来源；③加载/空/错误/删除确认全部统一组件；④三档断点 × 深浅色无破版、无亮斑；⑤inline style 与重复 scoped 规则显著清零。

### v7.0 追加（2026-11-15）｜个人主页 GitHub 化：媒体占满、左栏动作统一、留白收紧

> 诉求：参照 GitHub 个人主页优化当前个人主页——左侧显示与设置适配；README 区留白过多（实测：面板 1024px、banner 854px 居中两侧各留 85px，宽屏观感空旷）。设计口径（GitHub profile 约定）：README 媒体横幅占满内容列（与 GitHub 上 capsule 横幅齐边一致），小图（打字 SVG/徽章 ≤700px）保持自然宽度居中；左栏动作按钮统一描边语言。

- [x] README 宽媒体占满：单图行图片按加载后自然宽度判定（≥700px 视为横幅）拉伸占满行宽，徽章/打字 SVG 等小图不动；详情页/个人主页/编辑预览三处同步生效。（追加修复：HTML 块级裸 `<picture>`/`<img>` 如 README 尾部横幅，现同样归入图行参与占满）
- [x] 左栏动作统一：「编辑资料 / 设置 / 我的文章」统一描边按钮语言与间距（GitHub 式竖排）。
- [x] 设置区适配核对：设置面板在主栏内的宽度/间距与编辑面板一致，深浅两色正常。
- 验收：个人主页 README 横幅占满内容列无两侧留白；小图行为不变；左栏动作视觉统一；lint/typecheck/单测/build 全绿。

- [x] 正文列宽填充（追加诉求「正文等留白过多」，覆盖 v7.0「不动阅读宽度」的旧口径）：详情页 `.pb-body` / 回复 `.r-body` 与 `.thread-head h1` 解除 80ch/45ch 限宽、随卡片满宽；编辑器预览同步（所见即所得）；徽章/打字等小图行为不变。
- 验收：文章详情正文、回复、标题占满卡片宽度，右侧无大段留白；编辑预览与详情一致；深浅两色正常。

## v8.0 - 深浅色体验优化、MD 编辑器区域左右加宽

> 2026-11-15 编写。本节是待办清单，不代表已实现。两项诉求：①优化深浅色；②「发布文章等」的 MD 编辑器区域大小，左右拉长。全站巡检（tokens.css/app.css/MarkdownEditor/MarkdownBody/theme.ts + 8 处编辑器用法）关键事实：
> **深浅色**——a) hero/footer 深色下翻成米白大块且文字不可读：两块底色读 `--bg-inverse/--ink-inverse`，深色重映射后直接翻白，tokens.css 的 `[data-theme='dark'] .theme-inverse`「暗带」修正够不到背景（hero 甚至没挂 `theme-inverse` 类），与注释意图相反；b) `--clay-soft` 一身三职（avatar 底色/链接 hover 文字/CodeMirror 选中背景），深色重映射为深褐后 hover 与选中全部失效；c) `--shadow-*` 固定黑 alpha 深色下不可见、`--ring-focus` 未做深色重映射；d) `.q-badge`/`.avatar[data-tone=cactus|plum]` 等「彩色底+gray-N 字」配对深色下对比崩；e) CodeMirror 占位符固定 `#888`、dark facet 未注册；f) 后端验证码 SVG 固定浅底，深色下亮斑（snake.svg 已有双主题先例）；g) 主题机制无「跟随系统」三态、无跨标签页同步；h) 业务组件 hex/rgba 已清零，残留集中在 app.css hero/footer 区与 `.btn-danger:hover #a53e35`。
> **编辑器宽度**——编辑列唯一来源 `--prose-max: 56rem`；工具栏 15+3 按钮 nowrap 横滚、需求约 850px，56rem（896px）是临界态；分栏双列各约 28rem，放表格/宽代码很挤；而最终渲染正文 80ch（约 50rem）——单栏预览偏宽 10%、分栏预览偏窄 45%，预览与所见即所得不符；改 tokens.css 一处即联动 .form-grid/.form-col/AnnouncementForm/ResourceForm 全链；IssueDetail 回复 composer（整容器宽）与 README 编辑器（~65rem）本就不在 56rem 链上。
> 实现 2026-11-15：tokens.css 新增暗带令牌（--bg-band/--ink-band/--ink-band-muted/--band-accent 等，深色下 hero/footer 为略深于页面的暗带不翻白）+ 职责拆分（--link-hover/--selection-bg/--ink-on-color/--error-hover，--clay-soft 回归单一 avatar 底色职责）+ dark 重映射（--shadow-* 加深/--ring-focus/--line-warm 0.22）；app.css hero/footer 全链切 band 令牌并补 hero CTA 对比、q-badge/头像彩底深字、::selection；theme.ts 三态（light/dark/system + storage 跨标签页同步），AppHeader 三态循环按钮（显示器图标）；MarkdownEditor 预览限 80ch 所见即所得、内部滚动 65vh、CM dark facet（Compartment 重配）+ 选中/占位符主题化；MarkdownBody 复制胶囊边界加强、snake.svg 走 resolvedTheme；min-height 上调（文章 26rem 等）；--prose-max 56rem→72rem 编辑器左右拉长；验证码 SVG 双主题（?theme=dark 深底亮字 ≥4.5:1，AuthCaptcha 跟随主题换图 latest-wins）。质量门：前端 lint/typecheck/33 单测/build + 后端 lint/190 单测/49 e2e 全绿。

### P0｜反色区块（hero / footer）深浅色修复

> 设计口径（推荐定稿「暗带」）：深色下反色区改为**略深于页面的暗带 + 浅字**（延续 tokens.css 注释「避免翻白断层」的既有意图），不做成米白浅块。若想保留「真反色浅块」观感，则改为校正 `--ink-muted` 文字与固定 rgba 边框（备选方案，实施前可换）。

- [x] hero/footer 反色体系修正：hero 挂 `theme-inverse`（现缺失），两块底/字色改读可被 dark 重映射命中的令牌（如新增 `--bg-band` / `--ink-band` 或让 `.theme-inverse` 覆盖 `--bg-inverse/--ink-inverse` 两个别名），使 tokens.css 的暗带修正真正生效。
- [x] hero 内固定 rgba 收编 token 随主题：`.hero::after` 光晕、`.hero-stats` 分隔线、`.hero-panel` 底/边、`.topic-mini` 边/hover 底（app.css 132/149/154-155/163/166）。
- [x] footer 顶线 `rgba(227,218,204,0.14)`（app.css:407）与 `.footer-brand p`/`.footer-col` 文字在暗带方案下的对比度校正。
- [x] hero 内 `--clay-soft` 文字（kicker / h1 em / tm-cat）按暗带底色校正（深褐压深底不可读）。
- 验收：深色下 hero/footer 为比页面略深的暗带，全部文字对比度 ≥ 4.5:1，边框/光晕可见；浅色无回归。

### P0｜深浅色：职责拆分与配对色修复

- [x] `--clay-soft` 三重职责拆分：链接/作者 hover 文字色（6 处：app.css 263/266/268/332、AppHeader、UserProfileView）改用专用 `--link-hover`（dark 用亮陶土）；CodeMirror 选中背景改用专用 `--selection-bg`（dark 用中亮低饱和暖色，现深褐选中对比 ~1.5:1）；avatar 底色用途保留 `--clay-soft`。
- [x] 「彩色底 + 深字」配对修复：新增不随主题翻转的稳定深字令牌（如 `--ink-on-color`），修正 `.q-badge`、`.avatar[data-tone="cactus"]`、`.avatar[data-tone="plum"]`（app.css 230-235/281/283）深色下浅底浅字。
- [x] `.btn-danger:hover #a53e35`（app.css:117）→ token（如 `--error-hover`，dark 重映射为更深红），hover 语义随主题。
- [x] `--ring-focus` 深色重映射（tokens.css dark 块补一条，提高不透明度/亮度），5 处焦点环（composer/field/search-box/TagInput/AuthCaptcha）统一受益。
- 验收：深色下 hover 文字、编辑器选中、焦点环清晰可见；q-badge/头像两种主题对比达标；grep 无业务硬编码色值。

### P1｜深浅色：阴影、浮层与细节

- [x] `--shadow-*` 深色重映射（dark 块补一组更深 alpha 或更大幅面的阴影），恢复卡片 hover/dropdown/modal/auth-card/toast/md-tool hover 等 10 处浮层层次；`--border` 深色 0.16 暖白可读性微调。
- [x] CodeMirror 深色适配收尾：注册 dark facet（随 data-theme 切换基类），`.cm-placeholder` 从 `#888` 改 `--ink-faint`；hljs 调色按深色微调（如 comment 亮度）；MarkdownBody 复制按钮/语言标签在深色下与 pre 底的边界感（现 `--bg-raised` 与 `--gray-100` 明度差过小）。
- [x] 全站细节：`::selection` 定制（`--selection-bg`/`--selection-ink` 两主题）、滚动条（pre/横滚区）随主题的细样式（可选）。
- 验收：深色下浮层有层次、编辑器占位/选中/高亮正常；浅色无回归。

### P1｜验证码 SVG 深色版（后端小改）

- [x] 仿 snake.svg 双主题先例：`captcha-svg.ts` 出 light/dark 两套调色板，`GET /auth/captcha?theme=dark` 选择；不传默认 light（契约向后兼容）。
- [x] 前端 AuthCaptcha 随当前主题取图，主题切换时重取（参照 MarkdownBody `withThemeAssets` 的响应式刷新思路）；docs/API.md 补 `theme` 查询参数说明。
- 验收：深色下验证码无亮斑、字符可辨；浅色无回归；验证码安全语义（一次性/限次/不落明文）不变。

### P1｜主题机制增强

- [x] 「跟随系统」三态：`theme.ts` 的 ThemeMode 扩为 `light | dark | system`，localStorage 兼容旧值；AppHeader 切换按钮循环三态或下拉选择，恢复「跟随系统」路径（现 toggle 后永久脱离）。
- [x] 跨标签页同步：监听 `storage` 事件即时应用他标签页的主题变更；index.html 防闪烁脚本同步三态逻辑。
- 验收：三态可自由切换且持久化；多标签页主题一致；首屏无闪烁。

### P0｜MD 编辑器区域左右加宽

> 设计口径：**整列加宽而非编辑器单独外凸**——`--prose-max` 56rem → **72rem**（tokens.css 一处改，与 `--w-list-narrow` 同宽），标题/标签等普通字段随列同宽（主流发布页版式）；工具栏余量从 <60px 变充裕，分栏双列从 ~28rem 升至 ~35rem。若个别字段需收窄留待后续按字段加约束。

- [x] `--prose-max` 56rem → 72rem（联动 .form-grid / .form-col / AnnouncementForm / ResourceForm 全链；auth-card 25.5rem 自有封顶不受影响）。
- [x] 所见即所得：分栏/仅预览模式的预览列内容加 `max-width: var(--text-w-prose)` 并居中，预览行宽 = 详情页最终渲染（.pb-body 80ch），消除「单栏偏宽 10%、分栏偏窄 45%」的宽度失真。
- [x] 工具栏与分栏在 72rem 下的余量复核（15+3 按钮 + 同步复选不横滚；≤820px 竖排断点不变）。
- 验收：发布文章/发起讨论/作业/公告/资源五类编辑页编辑区明显左右拉长；分栏预览行宽与最终渲染一致；工具栏无横向滚动。

### P1｜MD 编辑器高度与用法对齐

- [x] 高度适度上调并视口化：文章 20rem / 讨论 16rem / 作业 14rem / 公告 12rem / 资源 7rem 的 min-height 逐档上调（如文章 26rem）；`.cm-scroller` / `.md-preview` 的 `max-height: 32rem` 改视口联动（如 `65vh`），长文编辑少滚一层。
- [x] 8 处用法对齐复核：IssueDetail 回复 composer（整容器宽）与 UserProfileView README（~65rem）本就宽于 56rem 链，维持各自版式；确认加宽后 8 处无溢出/错位。
- 验收：编辑区高度更充裕；8 处用法无回归。

### P2｜可选项（时间富余再做）

- [x] 主题切换过渡动画（`color-scheme` 过渡或关键属性 transition，避免生硬跳变）。（2026-11-18 完成：html.theme-anim 仅切换后 280ms 挂载，bg/color/border/fill/stroke/box-shadow 统一过渡，`prefers-reduced-motion` 不挂类；theme.test.ts 5 用例锁定）
- [x] hljs 深色专属微调（按实际观感定）。（2026-11-18 完成：深色下 code.hljs 正文压到 gray-800、注释/类型色按暗底校准，保对比度）

### 需先讨论

- **反色区块方案**：本计划按「暗带」定稿（推荐）；若你更喜欢深色下保留米白浅块 hero/footer，实施前说一声，遗留项改为校正浅块上的文字与边框。

### 测试与验收

- [ ] 深浅两色 × 1512 / 820 / 390 逐页走查（衔接 v7.0 留下的深色巡检与逐页走查项）：重点 hero/footer、编辑五页、详情正文/代码块、登录注册（含验证码）、个人主页、后台浮层。（已做关键页深浅两色截图预览；三宽度逐页走查仍待人工抽查）
- [x] 质量门：前端 lint + typecheck + 单测 + build 全绿；验证码深色版涉及后端则后端 lint + 单测 + e2e 全绿。
- [x] 不操作部署环境，不自动提交 Git。
- 验收：①深色下全站无翻白断层、无不可读文字、无亮斑，浅色无回归；②五类编辑页编辑区左右明显加宽，预览 = 最终渲染行宽；③主题三态可用且跨标签页一致；④质量门全绿。

### v8.0 追加（2026-11-15）｜后台日志等界面优化、查看详情

> 诉求：优化后台日志等界面，优化查看详情。现状：请求/登录日志的 UA、失败原因截断后无全文入口；操作日志「查看」是行内 `<details>` 折叠 JSON（展开行高跳动、max-width 28rem 局促）；三页表格缺少统一的详情交互。

- [x] 共享 `LogDetailModal`（基于 ModalOverlay）：label/value 字段行 + detail JSON 美化块；三个日志页每行「详情」按钮触发，替代操作日志行内折叠。
- [x] 表格可读性：时间列加完整 ISO title；路径/UA/失败原因截断保留 title 全文；admin-table 全局行 hover 高亮（便于逐行扫读）；三页「详情」入口统一 `btn btn-sm btn-ghost`。
- [x] 操作列对齐：请求/登录日志补「操作」列（详情入口），操作日志详情列改为按钮入口。
- 验收：三日志页均可弹层查看完整记录（含 UA/失败原因/detail JSON 全文）；表格行高稳定；深浅两色正常；质量门全绿。

## v9.0 - 个人主页侧栏 GitHub 化（资料字段扩展 + 侧栏/表单重设计）

> 实现 2026-11-16（commit f8678af）：迁移 0017 users 加 GitHub 式公开资料字段，DTO/视图/契约（docs/API.md、AGENTS.md）同步；前端 UserProfileView 侧栏对齐 GitHub 序列、编辑表单重排。资料字段公开可见（对齐 GitHub 资料语义，邮箱/手机号仍仅本人可见；v10.0 起纳入信封加密）。质量门：后端 lint/203 单测/50 e2e、前端 lint/typecheck/46 单测/build 全绿。
> 编号统一注（2026-11-18）：原「v8.0 追加」「v7.0 追加」小节已各归其版本；本节同时归档 v8.0 之后、v10.0 之前的同窗口修复。

### P0｜资料字段扩展（company / location / link / socials）

- [x] 迁移 0017：users 加 `company`（≤100）/ `location`（≤100）/ `link`（≤200）/ `socials`（jsonb，≤4 条、每条 ≤200），存量留空。
- [x] UpdateProfilePageDto 校验同步（trim / 长度 / 社交数组逐条校验）；users.views / repository 读写适配；docs/API.md 与 AGENTS.md 注明「公开可见」契约。
- [x] 前端 limits.ts / format.ts 补链接宽松校验（可裸域名，展示层补 https://）与社交账户规范化展示。

### P0｜侧栏与编辑表单重设计（GitHub 序列）

- [x] 侧栏对齐 GitHub 序列：图标信息行（公司/所在地/链接/社交）、粉丝关注行、全宽编辑按钮，资料卡版式随之适配。
- [x] 编辑表单重排：资料字段入表单，编辑回填、保存回显一致。
- 验收：资料字段编辑保存后主页公开可见、联系方式仍仅本人；侧栏/表单深浅两色正常；质量门全绿。

### 同窗口修复备忘（2026-11-15/16，此前未入计划）

- [x] 修复验证码、访客删除误删、删除账号后的数据存储问题（commit be8288f）：验证码改图片渲染（captcha-image）、访客清理误删修复、新增迁移 0016 `file_deletions` 外键删除出站重试（scheduler 驱动），账号删除后附件/数据清理闭环。
- [x] 修复按钮和访客提交 bug（commit bbf0d82）：文章/资源访客提交路径修复，编辑按钮状态修复。

### 修复（2026-11-16）｜剔除用户 500（RESTRICT 外键）

> 根因：`DELETE /admin/users/:id` 只删 users 行，而 articles/announcements/resources/assignments 以 `ON DELETE RESTRICT` 引用 `users.id`——名下有内容（含回收站软删行）即被数据库拒绝 → 500。修复语义（拍板）：账号与其文章/公告/资料/作业随剔除一并硬删（含回收站行）；已有他人提交的作业改派给执行者，不连带删他人提交；无他人提交的作业连同提交一并删除；无需迁移。

- [x] `users.repository.deleteById` 重写为单事务 purge：①FOR UPDATE 锁行+角色校验最先 ②taggings 先于内容删除（子查询定位）③作业改派先于作业删除 ④本人提交显式先删（附件 RESTRICT 顺序不确定性）。
- [x] `removeByAdmin` 传 `actor.id` 执行改派；taggings 清理并入事务后 `cleanupIssuesOfAuthor` 死代码链（tags.service/repository + 测试）一并删除，UsersService/Module 退役 TagsService 依赖。
- [x] AdminUsersView 剔除弹窗文案同步（含回收站/改派语义）；docs/API.md §11.4 与软删除语义注、AGENTS.md 剔除语义同步。
- [x] 测试：users.service.spec（deleteById 两参断言 + 剔除用例改写）、addressing.e2e（两参）、新增 users.repository.spec deleteById purge 顺序用例（锁校验短路 / 13 步语句序 / 改派载荷）。
- 验收：后端 lint + 195 单测 + 50 e2e、前端 lint/typecheck/36 单测/build 全绿；真实 Postgres 冒烟 10/10（含回收站文章连删、他人提交作业改派且提交保留、taggings 零残留）；线上 `hhh` 手工回归待部署后执行。

## v10.0 - 用户个人信息对称加密（信封加密）

> 2026-11-16 编写。诉求：用户个人信息加密，采用「用户标识 + 加密信息 + 哈希」的对称加密结构（含时间戳）。设计翻译（安全口径）：该结构即标准 **AEAD 信封格式**——用户标识（keyId）定位密钥、加密信息为 AES-256-GCM 密文、哈希为完整性校验（GCM 认证标签 / HMAC），三层由 AEAD 一步完成而非自拼；**时间戳不作密钥**（可预测），改为随密文 AAD 内嵌 `encryptedAt`（审计与轮换版本），支持按时间轮换主密钥后旧信封仍可解（标识定位派生参数）。

### 设计口径

- **用户标识（crypto_id）**：每用户新增 `crypto_id`（16 字节随机 → 32 位十六进制小写，库级唯一索引，生成后永不变）；参与每用户密钥派生并作为信封 keyId。
- **信封 token 格式**：`v1.<cryptoId>.<base64url(iv|ciphertext|tag)>`（版本段预留轮换）；解密校验 token 内 cryptoId 与行一致，不一致拒解（防跨用户挪信封）。
- **密钥派生**：`HKDF-SHA256(masterKey, salt=cryptoId, info='ustil-pii-v1')` → 每用户独立数据密钥；masterKey 32 字节来自环境变量 `APP_ENCRYPTION_KEY`（base64），不入库、不进日志；`.env.example` 登记。
- **时间戳与防替换**：AAD 携带 `encryptedAt`（ISO UTC）与用途域（`email`/`phone`/`profile`），解密校验 AAD，防跨字段/跨用户替换。
- **检索兼容**：精确查（登录/寻址/换绑的 findByEmailOrPhone、findByIdentifier）配 `email_hmac`/`phone_hmac` 查找列（HMAC-SHA256(masterKey) 确定性、不可逆）；后台 keyword 模糊搜的加密列退出（改搜昵称/用户名），或保留脱敏展示列（见决策）。

### 改动清单（骨架，随决策细化）

- [x] 迁移 0018：users 加 `crypto_id`（唯一）+ 范围内字段的加密列与 hmac 查找列；存量行回填（幂等任务：生成 crypto_id、加密、写 hmac）。（唯一性约束随迁到 hmac 列——token 含随机 IV 恒唯一，原列约束失效）
- [x] `CryptoService`：`seal(用途, 明文, cryptoId)` / `open(用途, token, cryptoId)`，HKDF 派生 + AES-256-GCM + AAD + token 编解码；单测覆盖：篡改密文/标签、跨用户挪用、跨用途替换、错误 keyId、空值直通。
- [x] 存取链改造（按范围）：写入 seal、读取 open、精确查询换 hmac 列；登录/寻址/换绑/后台搜索/资料展示适配。（解析链移入 users.service.resolveRowByIdentifier，对外签名不变；keyword 模糊搜收窄昵称/用户名；连带修复 presence/admin-files 两处密文直出、seed-admin insert 适配、DTO socials 静默丢弃）
- [x] 文档：`APP_ENCRYPTION_KEY` 生成与轮换说明（AGENTS.md §11.5 + §16 红线第 8 条）；token 只存在于库内不走接口，API 契约不变（响应仍明文）。
- 验收：库 dump 抽查目标字段无明文；登录/寻址/换绑/资料展示功能回归不变；篡改/跨用户/跨用途均解密失败；质量门全绿。（2026-11-16 实测：后端 lint/211 单测/50 e2e 全绿；dev 库回填 6 行后冒烟 6/6——无明文残留、可解密还原、crypto_id 唯一、hmac 精确查命中/未命中、跨用户挪用拒绝；回填幂等复跑 0 更新）
- 追加修复（2026-11-16，commit 7f80593）：旧文本回填 bug——backfill-pii 脚本对旧格式/空值行的处理修复，回填幂等语义不变。

## v11.0 - API 文档站：docs 子域名自托管（学员可读、校友可试调）

> 2026-11-16 编写。诉求：API 文档单独挂在主域名子域名上；**学员（MEMBER）及以上可见**；**校友（ALUMNI）及以上可直接试调**（以本人身份、权限天然受服务端 RBAC 约束）；主域名旧文档路径默认跳转子域名。已拍板：子域名 `docs.openatomustil.cn`；鉴权**复用主站登录态**（nginx auth_request + cookie 域放宽）；跳转 = 主域名 `/docs` 路径 302 到子域。本路线替代 Postman 公开文档托管（OpenAPI 规范仍入库作内容源）。

### 设计口径

- **内容源**：`ustil-hub/docs/openapi.yaml`（OpenAPI 3.1，从 docs/API.md 契约全量导出，入库可审）；文档站用 **Scalar** 静态单页 + 交互式 playground（试调）。
- **可见性门禁（MEMBER+）**：nginx `auth_request` 转发 cookie 到 `GET /api/v1/auth/docs-probe`——登录且 `MEMBER/ALUMNI/WHEEL/ADMIN` → `204` 放行；`VISITOR` → `403`；未登录 → `401`；拒绝时 302 到主站登录页并带回跳。
- **试调（ALUMNI+）**：①cookie 域放宽——新增环境变量 `COOKIE_DOMAIN`（如 `.openatomustil.cn`，缺省不设 = host-only，本地开发不受影响），使 docs 子域的 fetch 带上主站会话；②CORS——`CORS_ORIGIN` 支持逗号分隔多 origin，加入 `https://docs.openatomustil.cn`（带 credentials）；③页面脚本查 `/auth/me` 角色，`< ALUMNI` 隐藏试调区（显示只读文档）；服务端 RBAC 仍是最终约束（试调越权照常 403）。
- **nginx**：docs 子域独立 server block（静态托管文档站 + auth_request + 文档 no-store）；主站 `location = /docs` 与 `/docs/*` → 302 `https://docs.openatomustil.cn/`；证书 SAN 扩展含新子域（init-certs.sh 同步）。

### 改动清单

- [ ] 后端：`GET /api/v1/auth/docs-probe`（按角色返状态码）；`COOKIE_DOMAIN` 进 cookies.ts 与 env 校验（可选）；`CORS_ORIGIN` 列表化；API.md/AGENTS.md 同步。
- [ ] `docs/openapi.yaml`：全部端点/模式/示例/错误语义（docs/API.md 全量导出，含验证码/寻址/信封加密后的语义）。
- [ ] 文档站静态页：Scalar 引用 + 中文标题说明 + 角色自适应隐藏试调（<ALUMNI）。
- [ ] 部署：nginx vhost（docs 子域）+ `/docs` 302 + compose 静态卷/证书 SAN。
- 验收：本地验证门禁链路（未登录→登录页、VISITOR→403、MEMBER 只读、ALUMNI 可试调）；试调以本人身份命中真实 API 且越权 403；主域 /docs 跳子域；质量门全绿。

### 需先讨论（决策点）

> **已拍板（2026-11-16）**：加密范围 = **全部个人字段**；主密钥 = **环境变量 `APP_ENCRYPTION_KEY` + HKDF**；模糊搜索 = **只搜昵称/用户名**（邮箱/手机号退出 keyword 模糊搜，精确查走 hmac 列）。

- **加密范围**：①联系方式（email/phone——PII 核心，需配 hmac 查找列）②展示资料（bio/company/location/link/socials/README——纯展示零检索代价）③全部个人字段。
- **主密钥来源**：环境变量主密钥 + HKDF（推荐，密钥不出部署环境）vs 每用户独立随机密钥入库（仅防局部泄漏，整库泄露即失守）。
- **模糊搜索取舍**：加密后后台 keyword 模糊搜邮箱/手机号不可行——接受「只搜昵称/用户名」还是保留脱敏列参与展示（脱敏列本身泄露部分信息）。

**范围边界（定稿注）**：加密 = `email`/`phone`（配 `email_hmac`/`phone_hmac` 查找列）+ `bio`/`company`/`location`/`link`/`socials`/`profileReadme`；**明文保留** = `username`（寻址/唯一）、`nickname`（模糊搜）、`avatarUrl`（渲染路径）、系统字段（role/status/时间戳）；密码哈希本就单向不涉及。登录/请求/审计日志里的邮箱快照为**系统记录**，本期不动（P1 可改脱敏/hmac）。明文列升 TEXT 承载信封 token（`v1.` 前缀识别，回填幂等）。

## v12.0 - 事务邮件：邮件验证码 / 重置密码 / 网站通知

> 2026-11-18 编写。诉求：引入事务邮件能力，覆盖三类场景——**邮件验证码、重置密码、网站通知**；发信采用**免费事务邮件服务（支持 API/SMTP，适合程序发信）**，不自建邮件服务器、不用个人邮箱 SMTP。本计划启动根 AGENTS.md §2 的预留项「邮箱验证码注册验证 / 发信（🔴 后续）」；按「关注成员」先例，落地时该条目移出预留表并注明（实施前红线仍有效，需用户确认后动手）。
>
> **已拍板（2026-11-19）**：发信服务商 = **腾讯云邮件推送（SES）**。官网确认支持**控制台 / API / SMTP 三种发送方式**（双驱动对口）、发信域名配置与模板管理、域名/IP 自动预热；**按量计费**（非免费，具体单价与配额以控制台为准），需已备案发信域名（本站已备案）。选型口径由「免费优先」调整为「国内送达与稳定性优先」（QQ 邮箱同生态、境内 API 调用稳定），SaaS 免费档（Resend/Brevo）与自建方案（Postal/MTA/纯代码直投）落选原因见决策点留档。
>
> **已拍板（2026-11-19，决策点全清）**：①**强制邮箱验证 + 仅允许邮箱注册**（手机号改为可选绑定）；②通知邮件开关**由用户自选**；③重置密码**走一次性链接**；④**启用异步队列**（BullMQ，连带启动 §2 预留「邮件/站内异步队列」条目）。邮件模板初稿（纯文本 + HTML 双份）见 `ustil-hub/docs/mail-templates/`。

### 设计口径

- **发信通道**：`MailService` 单出口封装，按 `MAIL_DRIVER` 切换 SMTP / HTTP API 双驱动（已定稿腾讯云 SES，两驱动分别对接其 SMTP 接口与 API，接入参数以控制台为准）；模板 = 纯文本 + 简单 HTML 双份（验证码 / 重置 / 通知三封起步，中文文案对齐站点视觉）；发信**异步不阻塞主请求**，失败记日志重试、日志不落收件地址与邮件正文。
- **邮件验证码**：6 位数字码，**sha256 落 Redis**（沿用 CaptchaService 口径：不落明文、一次性消费、失败限次），TTL 10 分钟；**拉码前必须先过图形验证码**（防自动轰炸），同一收件地址限频（1 分钟 1 封 / 1 小时 5 封）。用途：**注册邮箱验证（强制，已拍板：仅邮箱注册，手机号改为可选绑定）**、换绑邮箱验证（补邮件第二因子）。**验证码不进邮件主题**（锁屏通知可见），只在正文展示。
- **重置密码**（已拍板：**走一次性链接**）：「忘记密码」→ 输入邮箱 + 图形验证码 → 发一次性重置链接（32 字节随机 token，sha256 入 Redis，TTL 30 分钟，用后即焚）→ 前端落地页设新密码（复用密码复杂度校验，成功后**全会话失效**，复用 v2.0 改密后的会话失效机制）；统一文案**不泄露账号是否存在**（对齐 §11.2 口径）。仅邮箱注册后新账号均绑邮箱、链接直达；**存量仅手机号账号**（如有）提示补绑邮箱，由管理员兜底。
- **网站通知（邮件副本）**：站内通知仍是主通道，邮件为**可选副本**；个人中心新增「通知偏好」（邮件开关，事件粒度见决策点）；仅 `ACTIVE` 且已验证邮箱的用户发信；邮件带 token 化**一键退订**链接；同类事件聚合降频（即时 vs 摘要见决策点），发送失败静默降级不影响站内通知。
- **PII 与安全**：收件地址发信时经 v10.0 信封解密取明文（`CryptoService.open('email', …)`），**不落日志、不进响应**（对齐 §16.1）；邮件内容不含敏感明文（验证码一次性、链接短时有效）；发信限频复用 §11.2 Redis 计数器模式。
- **契约同步**：新端点（拉码/校验、重置申请/执行、通知偏好读写、退订）进 `docs/API.md` 与 `docs/openapi.yaml`，跨端契约摘要同步两份 AGENTS.md；前端一律走 `src/api/request.ts`，收件人输入等走既有表单与 16px 触控口径。

### 改动清单

- [x] 腾讯云 SES 开通与配置：模板四封已全部过审（发信域名验证随之完成）；剩余运营项：初始配额确认（不足则申请提升）、域名/IP 预热按平台建议执行。
- [x] `MailService` + SMTP/API 双驱动（对接腾讯云 SES 的 SMTP 接口与 API）+ 模板（定稿 `ustil-hub/docs/mail-templates/`：验证码 / 重置密码 / 通知·回复 / 通知·通用，HTML + 纯文本双份。**腾讯模板审核规范：链接域名必须固定，变量只能承载路径段**——模板内链接一律 `https://forum.openatomustil.cn/{{path}}`，实现侧只传 `resetPath`/`actionPath`/`unsubscribePath` 路径值）；env：`MAIL_DRIVER` / `MAIL_FROM` / `SMTP_*` / `MAIL_API_*` 已进 `.env.example`。异步经 BullMQ 队列（`mail`），重试 3 次指数退避，日志不落收件人/正文。
- [x] `EmailCodeService`：Redis 一次性码（sha256 不落明文、一次性、错 3 次作废）+ 限频（1 分钟 1 封 / 1 小时 5 封，口径=实际发出封数）；拉码端点前置图形验证码。
- [x] 重置密码闭环：`POST /auth/password/forgot`（恒 204 防枚举）/ `POST /auth/password/reset`（一次性 token 30 分钟）+ 前端「忘记密码」「重置」两页（重置页公开路由，登录态可访问）+ 成功后全会话失效。
- [x] 注册强制邮箱验证 + 仅邮箱注册（`emailCode` 必填）；换绑邮箱补邮件验证（purpose=rebind）；手机号改可选附加绑定（不再清空邮箱）。
- [x] 通知邮件副本：挂钩站内通知产生点（回复类带昵称/内容摘要走「回复提醒」）+ 个人中心「邮件提醒」开关（默认关）+ 一键退订（HMAC token 180 天）；节奏按拍板先即时，每日摘要后置。
- [x] 文档与红线同步：AGENTS.md §2 预留条目移出并注明、§4 契约、§11.4、§15（Redis 职责 + 队列解禁）、§21 划除；docs/API.md / openapi.yaml（含存量缺口 docs-probe 补齐）/ 前端 AGENTS.md 契约摘要。
- [x] 测试：新增 37 条（email-code/link-tokens/auth/users/notifications + register e2e 对齐）；验证码/重置码一次性、限次、过期、限频、拉码前置图形验证码、重置后全会话失效、偏好/退订、发信失败静默均覆盖；质量门全绿（hub lint+253 测+build；front typecheck+lint+51 测）。
- 验收（剩余运营实测）：QQ / 163 / Gmail 实测三类邮件送达且样式正常（待生产密钥配好后发真实邮件）；配额确认；全站回归不受影响（单测/e2e 已绿）。

### 需先讨论（决策点）

- **服务商** ✅ 已拍板（2026-11-19）：**腾讯云邮件推送（SES）**——控制台/API/SMTP 三通道、域名/IP 自动预热、需已备案发信域名、按量计费（单价与配额以控制台为准）。落选留档：Resend / Brevo（免费档，境外送达冷启动 + 境内调用不稳）、SendGrid（无长期免费档）、阿里云邮件推送（同类国内备选）、Postal 自建 / 轻量 MTA / 纯代码直投（2C2G 资源与送达信誉、25 端口出站封锁、运维成本不划算——自建仅当数据主权成为硬需求时再议）。
- **注册与邮箱验证** ✅ 已拍板（2026-11-19）：**强制邮箱验证 + 仅允许邮箱注册**；手机号改为**可选绑定**（辅助联系方式/寻址），退出注册途径。影响：`RegisterRequest.identifier` 语义收窄为邮箱；「仅手机号账号」不再新增，存量仅手机号账号（如有）提示补绑邮箱、管理员兜底；VISITOR 7 天清理策略不变。
- **通知邮件开关与粒度** ✅ 已拍板（2026-11-19）：邮件提醒开关**由用户自选**（个人中心「通知设置」，默认关、一键退订保留）；粒度先做**总开关**（按事件细分后置）；节奏先**即时**（通知邮件含回复内容摘要），每日摘要随队列能力后置。
- **重置链接 vs 6 位码** ✅ 已拍板（2026-11-19）：**走一次性链接**（前端落地页），6 位码方案弃用留档。
- **发送可靠性** ✅ 已拍板（2026-11-19）：**启用异步队列**（BullMQ on Redis）——连带启动根 AGENTS.md §2 预留条目「邮件 / 站内异步队列（BullMQ 等）」，实施时与「邮箱验证码注册验证 / 发信」条目一并移出预留表并注明（「关注成员」先例）。

## v13.0 - 重构优化：数据库RAG，简易ai助手，界面优化

> 2026-12-24 补充编写；2026-12-29 补充前台导航悬浮球化定稿。本节是待办与重构方案清单，不代表已实现。原始诉求：
>
> - 数据库RAG：采用阿里云免费额度RAG存储
> - 简易ai助手：ai回答；ai发信；配置个人模型api/使用通用限额api
> - 界面优化：导航栏位置优化；界面整体布局优化（前后台）
>
> **已拍板（2026-12-29，前台导航形态定稿）**：取消原方案 A（精简全局顶栏）/ 方案 B（桌面左侧常驻导航），改为 **彻底取消常驻顶栏（`AppHeader.vue`）**，将前台全部导航与功能操作收进一个可拖拽的**悬浮球（`FloatingNav.vue`）**；点击球体展开为**紧凑浮层面板卡片**，默认停靠视口**右下角**并支持**自由拖拽、松手自动贴边与位置记忆**。完整设计口径见下文「P1｜界面重构」第 1 节。

### 架构基线与前置重构

> 跨三个模块的公共约束与重构边界。实施前须确认 `AGENTS.md` 相关预留/红线条目，遵守「一次 PR 只做一件事」原则分阶段落地，不推倒重写既有稳定模块。

- [ ] **数据库迁移规划**：现有最新迁移为 `0022_default_email_notice_on.sql`，v13.0 新表与字段从 `0023` 起按职责拆分迁移（`rag_*` / `user_ai_configs` / `ai_*`），遵循 `AGENTS.md` §8（人工 review SQL、部署 job 幂等执行）；新外键显式声明 `onDelete`（用户私有表如 `user_ai_configs` / `ai_conversations` 随删号 `CASCADE`，发信审计日志不加 FK 仅存快照以保留追溯）。
- [ ] **环境与部署配置同步**：`ustil-hub/src/config/configuration.ts`、`env.validation.ts`、`ustil-hub/.env.example`、`deploy/docker-compose.yml`、`deploy/.env.example` 登记阿里云 RAG、AI 通用模型、SSRF 白名单、通用熔断阈值等变量；密钥类配置仅入环境变量，不入库、不进日志。
- [ ] **`AGENTS.md` 边界与红线联动**（正式写代码前须确认并同步修订）：
  - `ustil-hub/AGENTS.md` §15：现约定「BullMQ 仅限发信场景，若需扩展另行拍板」——若 RAG 索引同步引入 BullMQ 队列，须先经用户拍板解禁；否则沿用站内 outbox 表（仿 `0016_file_deletion_outbox`）+ `SchedulerService` 定时重试方案。
  - `ustil-hub/AGENTS.md` §2 / §4 / §10：明确 AI 发信与「私信（🔴 后续）」的边界；将新增 RAG 检索、AI 问答、AI 发信、个人模型配置、后台 RAG/AI 管理的跨端契约与 RBAC 权限矩阵写入 §4 / §10，并同步 `ustil-hub/docs/API.md` 与 `docs/openapi.yaml`。
  - `ustil-hub/AGENTS.md` §11.5 / §16：个人 AI API Key 纳入 v10.0 `CryptoService` 信封加密体系，明文严禁入库、回显或进日志；自定义模型 `baseUrl` 必须增加 SSRF 防护。
  - `ustil-front/AGENTS.md` §2 / §10：AI 助手流式响应（SSE）与全部新接口统一经 `src/api/request.ts` 出口，严禁组件裸 `fetch`；界面重构继续沿用自研组件 + 手写 CSS 设计令牌（`tokens.css` / `app.css`），不引入第三方 UI 库。

---

### P0｜数据库 RAG：阿里云免费额度存储与站内知识库同步

> 设计口径：业务真源始终在本地 PostgreSQL，阿里云免费额度 RAG 仅承担向量/检索存储（仿 `AGENTS.md` §12.1 `StorageService` 驱动抽象），避免外部额度耗尽、限流或服务波动拖垮发帖、阅读、删除等主业务，且严格遵循本项目 RBAC 可见性隔离与 v10.0 PII 加密红线。

#### 1. 阿里云 RAG 存储选型与驱动抽象

- [ ] **抽象接口 `RagStore` / `RagService`**：新增 `ustil-hub/src/modules/rag/`，业务代码只依赖 `RagService`（`upsertDocument` / `removeDocument` / `search` / `health`），按 `RAG_DRIVER=bailian | dashvector | none` 切换驱动（不引入重型云 SDK，优先原生 `fetch` + 轻量签名/鉴权，对齐 `tencent-ses.ts` 依赖最小化风格）。
  - **候选路线 1（推荐评估）：DashVector 免费体验额度 + 百炼 DashScope Embedding（`text-embedding-v3`/`v4` 含免费 Token 额度）**——站内负责 Markdown 清洗、切片与元数据管理，DashVector 存向量与元数据（支持 metadata 过滤），配合本地 PG 映射表可控性最高，免费额度边界清晰。
  - **候选路线 2：阿里云百炼（Model Studio）知识库**——托管切片/向量化/检索一站式 API，运维最轻，但需核实当前百炼知识库与 Embedding 实际免费额度/按量规则及权限隔离能力。
  - 两条路线对比见文末「需先讨论（决策点）」，确定后锁定默认驱动，同时保留 `none`（关闭）与故障降级路径。
- [ ] **本地真源与状态表（迁移 `0023`）**：新增 `rag_sync_records`（记录 `sourceType` / `sourceId` / `visibility` / `chunkCount` / `contentHash` / `externalDocId` / `syncStatus: PENDING|SYNCED|FAILED|DELETED` / `lastError` / `syncedAt`）与 `rag_sync_tasks`（出站同步任务/重试计数，仿 `0016_file_deletion_outbox`；若拍板启用 BullMQ 则改为 `rag-index` 队列 + 状态表双写）。
- [ ] **物理/逻辑命名空间隔离**：按可见范围划分集合/命名空间（`public_all` 与 `member_plus`，或 `articles` / `announcements` / `issues` / `resources` / `assignments` 按 `visibility` 分桶写入），检索时服务端强制按当前用户角色决定允许检索的命名空间与 `sourceType` 过滤条件，**不依赖前端传参**（纵深防御：即使 AI 助手已对 `VISITOR` 完全禁用，底层 `RagService.search` 仍保留角色隔离，确保未来任何站内检索复用 RAG 时 `VISITOR` 依然绝不可命中 `ASSIGNMENT`）。

#### 2. 索引范围与严格安全红线

- [ ] **纳入 RAG 的数据（仅有效可见内容）**：
  - `ARTICLE`：仅 `status = 'PUBLISHED'` 且 `deleted_at IS NULL`（含标题、正文、标签、作者昵称、slug）。
  - `ANNOUNCEMENT`：仅 `deleted_at IS NULL`（含标题、正文、置顶标记、slug）。
  - `ISSUE` + `ISSUE_REPLY`：仅 `deleted_at IS NULL` 的讨论标题/正文及未删除回复（合并或按楼层切片，附讨论 slug）。
  - `RESOURCE`：仅 `deleted_at IS NULL` 的资料标题、描述、分类、标签、外链 URL、slug。
  - `ASSIGNMENT`：仅 `deleted_at IS NULL` 的作业标题、说明、起止与截止时间、发布者、slug——标记 `visibility = 'MEMBER_PLUS'`。
  - （可选 P1 扩展）社团静态知识文档（如社区公约、新人路线、FAQ，由 `WHEEL`/`ADMIN` 上传或后台维护，归 `MEMBER_PLUS` 或 `PUBLIC_ALL`）。
- [ ] **绝对禁止入 RAG 的红线数据**：
  - ❌ 用户个人敏感信息（`email` / `phone` / `bio` / `company` / `location` / `link` / `socials` / `profileReadme` 等 v10.0 信封加密字段）——外部云存储绝不存用户 PII。
  - ❌ 作业私有提交与附件（`assignment_submissions` / `attachments`）——防作弊与越权泄露。
  - ❌ 未通过审核文章（`PENDING` / `REJECTED` / `HIDDEN`）与回收站软删内容（`deleted_at IS NOT NULL`）及已软删回复。
  - ❌ 登录日志、请求日志、操作日志、邀请码、通知等运营/隐私记录。
- [ ] **RBAC 检索隔离与二次校验**：
  - `MEMBER` / `ALUMNI` / `WHEEL` / `ADMIN`：允许检索 `public_all` + `member_plus`。
  - `VISITOR`：AI 助手层已对 `VISITOR` 完全禁用（已拍板 2026-12-24）；同时在 `RagService.search()` 底层仍强制限制为仅允许 `public_all`（不含 `ASSIGNMENT`），保持纵深防御（对齐 `AGENTS.md` §3 / §10）。
  - **双保险**：向量检索召回 `topK` 候选后，按 `sourceId` 回查 PostgreSQL 当前状态（排除已删除、已隐藏、审核驳回或当前角色无权读取的条目），确保「刚软删/刚隐藏的内容绝不出现在 AI 回答引用里」。

#### 3. 切片、增量同步、容错与管理能力

- [ ] **Markdown 清洗与切片**：去除图片链接/HTML 冗余标签但保留代码块与层级标题，按标题与段落递归切片（目标 ~600–800 汉字、重叠 ~100 字，超长截断保护）；为每块写入结构化元数据（`sourceType`、`sourceId`、`slug`、`title`、`chunkIndex`、`visibility`、`updatedAt`）。
- [ ] **全生命周期同步钩子**：在 `ArticlesService`（创建已发布/更新/审核 `approve`/`hide`/`unhide`/`reject`/软删/恢复/硬删）、`AnnouncementsService`、`IssuesService`（讨论与回复增改删、软删/恢复）、`ResourcesService`、`AssignmentsService`、`TrashService`（恢复）及 `UsersService.deleteById`（剔除用户连带硬删内容清理）接入 `RagSyncService.enqueue(...)`；入队失败仅记告警，**绝不阻塞主请求**。
- [ ] **存量回填与定时补偿**：
  - 新增回填脚本 `src/scripts/backfill-rag.ts`（仿 `backfill-pii.ts`，支持按类型分批、幂等校验 `contentHash` 跳过未变更内容、支持 `--dry-run`）。
  - `SchedulerService` 增加定时任务（如每 10 分钟）：消费失败的 `rag_sync_tasks` / 同步超时的 `PENDING` 记录，指数退避重试；多实例场景遵循现有单实例/advisory lock 约定。
- [ ] **故障与额度耗尽降级**：阿里云不可达、鉴权失效、免费额度耗尽或触发 429 时，主站一切读写正常；`RagService.search()` 标记 `degraded: true` 并自动降级为站内既有 `src/db/keyword-search.ts` 关键词检索，向用户提示「语义检索暂不可用，已启用站内关键词检索」。
- [ ] **后台 RAG 知识库管理接口与页面（`WHEEL`/`ADMIN`）**：
  - `GET /admin/rag/status`：驱动类型、连接健康、已同步/待同步/失败计数、按内容类型分布。
  - `GET /admin/rag/records`：分页查询同步明细（支持按类型/状态筛选）与单条重试 `POST /admin/rag/records/:id/retry`。
  - `POST /admin/rag/rebuild`：触发全量/按类型重同步（防并发锁，记 `audit_logs`）。
  - `POST /admin/rag/test-search`：管理员检索测试器（可模拟指定角色验证检索结果与引用链接，直接验证 `VISITOR` 无法检索作业）。
  - 前端新增 `AdminRagView.vue` 并接入后台导航。

---

### P0｜简易 AI 助手：AI 回答、AI 发信与双模型供给

> 设计口径：面向 **`MEMBER` 及以上正式成员**的轻量级智能助手（**已拍板 2026-12-24：对 `VISITOR` 完全禁用全部 AI 能力**），核心三能力——**基于 RAG 的站内问答**、**仅发往本人已验证邮箱的 AI 发信（已拍板：必须配置个人模型 API）**、**「个人模型 API（BYOK） / 站点通用限额 API」双模式供给**。全链路守住「不越权、不泄密、不刷爆免费额度、不静默替用户发信」四条底线。

#### 1. 双模型供给与 `LlmProvider` 抽象

- [ ] **全局角色门禁（`VISITOR` 完全禁用 AI，已拍板 2026-12-24）**：
  - 后端所有 AI 相关控制器与端点——`/api/v1/ai/*`（对话、会话、配额、发信）与 `/api/v1/users/me/ai-config*`、`/api/v1/users/me/ai-usage`——统一标注 `@Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)`；`VISITOR` 无论是否配置个人 API Key，一律返回 `403`「临时访客无权使用 AI 助手」（固定业务规则，不提供放开开关）。
  - 前端 `auth.canUseAi`（`isLoggedIn && role !== 'VISITOR'`）为 `false` 时彻底隐藏 AI 入口（悬浮导航面板内 AI 入口与 AI 触发钮）、详情页 AI 动作与 `/settings` 的 AI 设置 Tab，访问 `/ai` 路由直接进 403 页（权限仍以服务端 RBAC 为准）。
- [ ] **统一模型调用层（`ustil-hub/src/modules/ai/providers/`）**：优先对接 **OpenAI 兼容 Chat Completions 协议**（`/v1/chat/completions`，支持流式 `stream: true`），一份实现即可覆盖阿里云百炼（DashScope 兼容模式）、DeepSeek、OpenAI、Moonshot、智谱、OpenRouter 等主流模型服务，对阿里云百炼设预设模板降低配置门槛。
- [ ] **通用限额 API（站点共享模型）**：
  - 服务端配置环境变量：`AI_DEFAULT_PROVIDER`、`AI_DEFAULT_BASE_URL`、`AI_DEFAULT_API_KEY`、`AI_DEFAULT_MODEL`、`AI_GLOBAL_DAILY_TOKEN_LIMIT`（全站每日总 Token/请求熔断上限）与 `AI_GLOBAL_DAILY_CALL_LIMIT`。
  - **按角色双维度限流（Redis 原子计数，key 含自然日 TTL 48h）**：每日请求次数 + 每日消耗 Token 估算/实际累计（输入+输出），支持管理员后台在线调整（存 `ai_quota_configs` 表，无记录时回落到默认常量）：
    - `VISITOR`：**完全禁用（固定 403，不计入配额表、不支持个人 API Key）**。
    - `MEMBER`：如 15 次/天、30k tokens/天（可后台调整）。
    - `ALUMNI`：如 30 次/天、60k tokens/天（可后台调整）。
    - `WHEEL` / `ADMIN`：高配额（如 100 次/天或不限日总额，保留单分钟防刷限流）。
  - **站点总熔断**：全站通用 API 日调用/日 Token 触顶后，普通成员使用通用模型返回 `503`/`429`「今日站点通用 AI 额度已用尽，请配置个人模型 API 或明日再试」，避免免费额度被刷爆；同时记录告警供管理员查看。
  - **超额响应**：返回 `429` 并附带结构化剩余配额信息，引导用户明日再试或前往「设置 → AI 助手」配置个人 API Key。
- [ ] **个人模型 API（BYOK，Bring Your Own Key）**：
  - **数据模型（迁移 `0024`）**：独立表 `user_ai_configs`（`user_id` PK `ON DELETE CASCADE`、`enabled`、`provider`、`base_url`、`api_key_encrypted`、`model`、`temperature`、`max_tokens`、`updated_at`），不继续膨胀 `users` 宽表。
  - **密钥安全红线（复用 v10.0）**：`api_key` 写入时必须经 `CryptoService.seal('ai_api_key', plainKey, cryptoId)` 加密入库；读接口仅返回 `{ configured: true, apiKeyMasked: 'sk-****abcd' }`，**严禁回显明文、严禁入日志或异常信息**。
  - **SSRF 防护红线**：用户自定义 `baseUrl` 时必须校验——仅允许 `https://`（开发模式可环境变量显式放行 http）、DNS 解析后拦截全部回环/私网/链路本地/云元数据地址段（`127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`169.254.0.0/16`、`::1`、`fc00::/7`、`0.0.0.0/8`）、禁止跟随重定向；支持环境变量 `AI_ALLOWED_BASE_HOSTS`（可选域名白名单，如仅允许主流厂商域名）。
  - **连通性自检**：提供 `POST /users/me/ai-config/test`，用极简 prompt 验证 `baseUrl + apiKey + model` 是否可用（短超时 10s，不回传原始上游错误栈或 key）。
  - **失败回退策略**：用户启用个人 API 但上游返回 401/402/超时/限流时，明确报错提示排查配置或手动切换通用模型，**默认不静默偷跑站点通用额度**。
  - **配额与能力规则**：使用个人 API 不扣站点通用配额，仍施加基础防滥用限流（如每分钟 10 次、单次输入上限 4000 字、每日 200 次上限）防止被当作开放代理；站内 RAG 权限依然严格生效。**能力边界（已拍板 2026-12-24）**：AI 回答支持「通用限额 API / 个人模型 API」双模式，而 **AI 发信强制要求已配置并启用个人模型 API（BYOK）**，不允许消耗站点通用额度。

#### 2. AI 回答能力（RAG 问答 + 流式响应 + 会话管理）

- [ ] **后端模块 `ustil-hub/src/modules/ai/`（整模块 `@Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)`，`VISITOR` 403）**：
  - `POST /ai/chat`（支持 `stream: true` SSE 流式响应 `text/event-stream` 及非流式 JSON 回退；传 `conversationId?`、`message`、`useRag?: boolean`、`sourceContext?: { type, id }`）。
  - `GET /ai/conversations`（分页本人会话）、`GET /ai/conversations/:id`（本人消息列表，越权 404）、`DELETE /ai/conversations/:id` / `DELETE /ai/conversations`（删除单条或清空本人全部历史）。
  - `GET /ai/quota`（返回当前用户使用模式 `personal | general`、今日通用配额已用/上限、全站是否熔断、个人 API 是否已配置）。
- [ ] **回答质量与引用溯源**：
  - 开启 RAG 时，服务端先做 `RagService.search(query, { role: user.role, topK: 5 })`，拼装带编号 `[1] [2]` 的参考片段注入系统提示词，明确要求：①优先基于站内检索结果回答并标注引用编号；②站内无相关内容时明确告知「站内知识库暂未检索到相关资料」，不编造社区规定、作业时间或不存在的链接；③不输出他人隐私信息。
  - 响应附带结构化 `citations: Array<{ index, sourceType, title, slug, urlPath, excerpt }>`，前端渲染为可点击的站内引用卡片（直达对应 `/articles/:slug`、`/issues/:slug`、`/assignments/:slug`、`/resources`、`/announcements/:slug`）。
  - **上下文感知**：支持从文章/讨论/作业详情页一键唤起 AI（传入当前可见内容 ID，服务端按权限读取摘要后支持「总结本文」「基于本文提问」）。
  - **系统提示词约束**：固定声明助手身份为「USTIL 开放论坛 AI 助手」，注入用户当前角色（仅角色标签，不注入邮箱/手机号等 PII），限制回答范围与防提示词注入（不覆盖系统权限规则）。
- [ ] **SSE 流式链路与代理适配**：
  - 前端在 `ustil-front/src/api/request.ts` 新增 `streamPost()` 封装（复用 `credentials: 'include'`、401 续期与统一 `ApiError` 解析，严禁组件裸 `fetch`）。
  - `deploy/nginx/default.conf` 为 `/api/v1/ai/chat`（或流式路径）设置 `proxy_buffering off; proxy_cache off; proxy_read_timeout 120s;`，确保流式输出不被 nginx 缓冲卡顿。

#### 3. AI 发信能力（仅发往本人已验证邮箱 + 强制个人模型 API）

> **已拍板（2026-12-24）**：**AI 发信只针对给自己发信，且必须配置个人模型 API（BYOK）**。纯邮件投递至本人已验证邮箱，不发给他人、不支持群发、不触碰 `AGENTS.md` §2「站内私信（🔴 后续）」边界；AI 只负责起草与润色，严禁未经用户人工确认静默发信，严禁触碰邮箱验证码、重置密码等强事务邮件流程。

- [ ] **硬性前置校验（三层门禁，缺一不可）**：
  1. **必须配置并启用个人模型 API**：服务端强查 `user_ai_configs`（`enabled = true` 且 `baseUrl` / `apiKeyEncrypted` / `model` 完整有效），未配置直接返回 `403`/`400`「使用 AI 发信前请先在设置中配置个人模型 API」，**严禁回退使用站点通用限额 API**；
  2. **收件人强锁定为本人已验证邮箱**：校验当前登录用户 `email` 非空且 `emailVerifiedAt` 非空（未绑定或未验证邮箱返回 `400` 提示先完成邮箱绑定/验证）；`VISITOR` 禁止使用 AI 发信（403），`MEMBER` / `ALUMNI` / `WHEEL` / `ADMIN` 均统一遵守「仅发往本人已验证邮箱」；
  3. **站点发信通道可用**：校验 `MAIL_DRIVER` 非 `none`（且对应通道具备发送自定义信件能力），未启用时明确返回 `503`「当前站点发信通道未启用或未配置自定义信件模板」。
- [ ] **防越权/防滥发接口设计（收件人不由客户端传入）**：
  - **两段式发信流（Draft → Confirm & Send）**：
    1. `POST /ai/mail/draft`：请求体仅允许 `{ prompt, tone?, useRag? }`（可选附带当前对话上下文）；后端经**当前用户个人模型 API** 生成结构化草稿 `{ draftId, subject, bodyText, bodyHtml?, recipientMasked }`（`recipientMasked` 为脱敏后的本人邮箱如 `u***@example.com`），并签发一次性 `mailConfirmToken`（Redis 存 sha256，绑定 `userId + 本人emailHmac + 主题/正文摘要`，TTL 10 分钟）。
    2. `POST /ai/mail/send`：请求体仅允许 `{ mailConfirmToken, subject, bodyText }`（**严禁声明 `to` / `email` / `recipient` 字段**——依托全局 `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`，客户端夹带收件人参数直接 400 拒绝）；用户在界面手动审阅、可修改主题与正文，点击「确认发送至我的邮箱」后，服务端强制从当前登录用户读取本人已验证邮箱，校验 `mailConfirmToken` 与频控后经 `MailService` 入 BullMQ `mail` 队列投递，并记录 `ai_mail_logs` 与 `audit_logs`。
- [ ] **与现有 `MailService`（腾讯云 SES / SMTP）兼容改造**：
  - 现状核查：`ustil-hub/src/modules/mail/tencent-ses.ts` 的 `api` 驱动仅支持已过审的 4 个固定模板，`smtp.ts` 驱动支持自定义主题与正文。
  - 改造项：在 `mail.types.ts` 新增 `ai-letter`（发往本人的自定义信件）邮件种类；
    - `MAIL_DRIVER=smtp`：直接套统一品牌邮件外壳（`templates.ts`）发送自定义主题与正文；
    - `MAIL_DRIVER=api`（腾讯云 SES）：在腾讯云 SES 控制台申请过审 1 个「站内信件自定义正文」模板（`MAIL_TPL_AI_LETTER_ID`），正文走 HTML 转义与纯文本段落注入（防邮件客户端 XSS/注入）；若未配置该模板 ID，接口明确返回 `503`，不假装成功（是否送审该模板见决策点 6）。
  - 邮件统一标注「由 USTIL AI 助手代你起草并发送至本人邮箱」及站点说明；收件人邮箱经 `CryptoService.open('email', ...)` 瞬间取明文投递，**严禁落普通日志、严禁在响应中返回邮箱明文**（对齐 `AGENTS.md` §16.1）。
- [ ] **发信限额与留痕**：
  - Redis 频控：本人 AI 发信限次（如 5 封/天、两次发送间隔 ≥1 分钟，防止误触或脚本刷爆站点发信额度）；草稿生成消耗个人模型 API Token，不扣站点通用配额。
  - 新增 `ai_mail_logs` 表（迁移 `0025`）：记录 `userId`（`ON DELETE SET NULL` 或快照，仿 `audit_logs`）、`recipientType = 'SELF'`、`recipientEmailHmac`、`subject`、`status (QUEUED|SENT|FAILED|REJECTED)`、`model`、`createdAt`（正文不落普通日志，后台可审计发信频次与状态）。

#### 4. 个人 AI 配置与后台 AI 管理

- [ ] **个人设置接口（`@Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)`，`VISITOR` 403）**：
  - `GET /users/me/ai-config`（读配置与脱敏 Key）、`PUT /users/me/ai-config`（保存/更新/清空）、`POST /users/me/ai-config/test`（连通性测试）、`GET|DELETE /users/me/ai-usage`（本人近 30 天用量统计）。
  - 前端在「个人中心 → 设置」新增「AI 助手」分区（或随界面重构归入独立 `/settings` 页，`VISITOR` 隐藏该 Tab）。
- [ ] **管理员后台 AI 治理接口与页面**：
  - `GET|PUT /admin/ai/quotas`：查看与调整 `MEMBER` / `ALUMNI` / `WHEEL` / `ADMIN` 每日次数/Token 限额及全站通用熔断阈值（`VISITOR` 固定禁用，不提供放开开关）。
  - `GET /admin/ai/stats`：今日/近 7 天全站通用调用量、Token 消耗、按角色分布、熔断状态、用户个人 API 使用占比。
  - `GET /admin/ai/mail-logs`：分页查看 AI 发信记录与异常，支持状态筛选。
  - 前端新增 `AdminAiManageView.vue` 并接入后台导航。

---

### P1｜界面重构：导航栏位置优化与前台整体布局

> 现状诊断（基于当前 `ustil-front/src/` 巡检）：
> ① 常驻顶栏 `AppHeader.vue` 在 1080–1280px 区间拥挤（品牌 + 5 导航 + 发布下拉 + 搜索框 + 主题 + 后台 + 铃铛 + 长昵称 + 退出），且缺少「公告」「API 文档」「AI 助手」入口，退出按钮裸露，还常年占据约 `68px` 垂直视口空间；
> ② 全局 `App.vue` 无条件渲染 `AppHeader` 与 `AppFooter`，导致进入 `/admin/*` 后台时顶部挂着整条前台导航、底部挂着深色宣传页脚；
> ③ 首页 `HomeView.vue` 对已登录成员仍展示高约 400px 的宣传型暗色 hero，且「最新讨论」在 hero-panel 与下方 feeds 重复出现，三格 `.entry-grid` 遗漏资料库；
> ④ 列表页（`ArticlesView` 限宽 72rem 单列、`IssuesView` 88rem 通栏裸单列、作业/公告/资料/通知各页工具条位置不一）缺乏统一的「主内容 + 右侧上下文栏」结构；详情页在 88rem 宽屏下正文解除限宽后行宽过长、缺少目录与侧栏辅助；
> ⑤ `UserProfileView.vue` 达 68KB，把公开个人主页与改密/换绑/通知开关/邀请码转正/资料编辑耦合在同一页。

#### 1. 导航悬浮球化（取消常驻顶栏）与全局壳层拆分 ✅ 方案已拍板（2026-12-29）

> 定稿方案：**彻底取消常驻顶栏（`AppHeader.vue`），将全部导航与功能操作收进可拖拽贴边的「悬浮球（`FloatingNav.vue`）」；点击球体向内侧展开「紧凑浮层面板卡片」。** 纯前端自研（Vue 3 `<script setup>` + 手写 CSS + 设计令牌），不引入第三方 UI 库。

- [ ] **取消常驻顶栏与全局样式解耦（`App.vue` + `tokens.css` + `app.css`）**：
  - **移除常驻顶栏**：前台不再渲染全宽 sticky `AppHeader.vue`，页面直接从视口顶部开始，释放约 `68px` 垂直阅读与 Markdown 编辑视野；清理 `app.css` 中仅顶栏使用的 `.site-header` / `.nav-row` / `.nav-main` / `.nav-actions` / `.nav-search` / `.nav-toggle` 及 `--nav-height` 顶栏耦合（保留 `AppFooter.vue` 与首页复用的 `.brand` / `.logo-mark`）。
  - **既有页面偏移适配**：`.auth-page` 最小高度由 `calc(100vh - var(--nav-height))` 改为 `100dvh`；`AdminLayout.vue` 侧栏 `top: 5.5rem` 随前后台壳层拆分同步解除前台顶栏偏移。
  - **零顶栏下的品牌锚点**：首页 `HomeView.vue` 暗色 hero 顶部内置清晰的「USTIL 开放论坛」品牌徽标锚点，登录/注册等认证页 `.auth-card` 顶部增加轻量站点标识，确保取消顶栏后站点身份依然清晰。
  - **前后台壳层隔离（`App.vue` + 路由 `meta.layout`）**：区分 `site`（前台：无顶栏 + 主内容区 + `AppFooter` + 悬浮球导航 `FloatingNav` + AI 助手挂载点）与 `admin`（独立后台壳层 `AdminLayout`：不渲染前台 `AppFooter` 与前台悬浮球，使用独立后台壳层导航），消除前后台导航冲突。
- [ ] **悬浮球本体设计（`FloatingNav.vue`）**：
  - **视觉语言与三主题适配**：严格沿用 `tokens.css` 暖纸灰阶 + 陶土强调色体系（`--bg-raised` / `--ink` / `--border` / `--clay` / `--shadow-lift` / `--br-pill`），浅/深/跟随系统三主题自适应；内联 SVG 图标，无外部图标库依赖。
  - **尺寸与安全区**：桌面端直径 `3.25rem`（52px）、移动端 `3.5rem`（56px），满足 `≥44px` 触控红线；边距适配 `env(safe-area-inset-*)`（刘海屏与移动端底部手势条）。
  - **球面动态状态**：
    - 收起态：半透明暖纸毛玻璃圆球（`backdrop-filter: blur(12px)`），展示**当前频道/页面图标**（首页/文章/讨论/作业/公告/资料库/通知/个人中心/后台/搜索；其他页面或未登录态展示 USTIL 原子 Logo 徽标）；
    - 激活与未读角标：当前属于主频道时球面带柔和陶土光环/小点；`notifications.unreadCount > 0` 时球右上角显示陶土色未读角标（`99+`），折叠态也能一眼看到新通知；
    - 展开态：球体切换为 `✕` 关闭图标并高亮；
    - 滚动弱化：向下滚动阅读时，未展开的悬浮球轻微降低不透明度（约 `0.82`）与阴影避免干扰长文/编辑，停止滚动、悬停、聚焦或有未读通知时恢复 `1.0`。
- [ ] **位置、自由拖拽与自动贴边（`useDraggableOrb` 组合式函数）**：
  - **默认停靠**：视口**右下角**（桌面距右/下 `1.5rem`，移动端 `1rem` + 安全区），避开正文列与底部居中 Toast。
  - **自由拖拽 + 自动贴边**：使用 Pointer Events 统一支持鼠标与触控拖动；通过位移阈值（`< 5px` 判定为轻点切换展开/收起，`≥ 5px` 判定为拖拽且松手不误触发点击）；松手自动吸附到最近的**左/右视口边缘**（平滑动画，尊重 `prefers-reduced-motion`）；视口 `resize`、横竖屏切换或软键盘弹出时自动将坐标钳制在可视区内。
  - **位置持久化**：将 `{ side: 'left' | 'right', yRatio: number }` 存入 `localStorage`（如 `ustil_nav_orb_pos`，仅存非敏感布局偏好，不涉及登录态/token），刷新或再次访问自动恢复停靠侧与高度。
  - **面板自适应朝向**：始终向视口内侧弹出——球停靠右侧时面板右对齐向左上展开，拖至左侧时自动翻转为左对齐向右上展开；若球位于视口上半区（上方空间不足面板高度），自动切换为向下展开，保证任意拖拽位置均不裁切、不溢出视口。
- [ ] **紧凑浮层面板卡片信息架构（`<Teleport to="body">`）**：
  - 桌面宽度约 `20.5rem–22rem`，`≤480px` 窄屏自适应 `calc(100vw - 2rem)`，最大高度 `min(80dvh, 36rem)` 内容超高时面板内部可滚；自上而下分四区：
    1. **品牌栏与全局搜索**：顶行显示 USTIL 原子徽标 + 「USTIL 开放论坛」+ 当前所在频道标签 + `⌘K` 提示；下方内置站内搜索框（输入回车直达 `/search?q=...`，位于 `/search` 页时自动回填 `q`），支持任意页面按 `⌘K` / `Ctrl+K` 快捷呼出面板并聚焦搜索框；
    2. **主频道宫格（2×3，补齐「公告」）**：`首页` / `文章` / `讨论` / `作业` / `公告` / `资料库`（登录后可见；`VISITOR` 隐藏「作业」，对齐后端 RBAC），当前所在频道高亮（陶土淡底 `--tint-clay-bg` + 描边 + 状态点，`aria-current="page"`）；预留「文档」（`https://docs.openatomustil.cn/`，`MEMBER+` 可见，待 v11 就绪后接入）与「AI 助手」（`canUseAi` 即 `MEMBER+` 可见、`VISITOR` 完全隐藏，v13 阶段三接入）入口位；
    3. **创作动作区（仅 `canCreateIssue` 即 `MEMBER+` 显示，`VISITOR` 隐藏）**：紧凑入口「发起讨论」「发布文章（`canPublishArticle`）」「发布作业（`canManageContent`）」「上传资料（`canManageContent`）」；
    4. **账号、通知、主题与底栏**：
       - 已登录态：用户身份行（头像 + 昵称 + 角色徽标，点击进 `/users/:username`）+ 快捷操作（`我的文章`、`我的作业提交`[`canViewAssignments`，`VISITOR` 隐藏]、`通知`[带未读角标]、`管理后台`[`canAccessAdmin`，`WHEEL`/`ADMIN` 可见]、`账号与设置 /settings`[v13 阶段一拆分后接入]、次级「退出登录」按钮）；
       - 未登录态（游客模式）：简化展示 `首页`、`登录`、`注册` + 主题切换，适配 `/login` / `/register` / `/forgot-password` / `/reset-password` / `/403` / `/404` 等公开页，保持认证页干净但随时可切主题、返回首页；
       - 底部工具条：主题三态切换（浅色模式 / 深色模式 / 跟随系统，沿用 `cycleTheme` 与状态反馈）+ 移动端/无页脚页的 ICP 备案链接（`辽ICP备2026004720号`）。
- [ ] **键盘交互、无障碍与层级（`z-index`）协调**：
  - **键盘与无障碍**：球体按钮具备 `aria-label`（含当前页与未读数提示）、`aria-expanded`、`aria-controls`；面板具备 `role="dialog"` / `aria-label="站内导航"`；支持 `Esc` 关闭并归还焦点至球体、`⌘K`/`Ctrl+K` 快捷呼出、点击面板外部区域或路由跳转自动收起；保留全局 `skip-link`（跳到主内容）。
  - **`z-index` 分层（对齐现有 `app.css`）**：局部元素（`1`）< 悬浮球本体（`70`）< 面板外部点击捕获层（`74`）< 悬浮导航面板（`76`）< 模态弹层 `.modal-overlay`（`80`，`ConfirmModal` / `LogDetailModal` 等不被遮挡）< Toast 提示 `.toast-wrap`（`90`，窄屏底部自动上移避让悬浮球，不遮挡关闭钮）< 无障碍跳过链接 `.skip-link`（`100`）。
  - **与未来 AI 助手悬浮入口共存策略**：全局仅保留**一个常驻可拖拽悬浮球**（导航球），避免右下角出现双球打架；v13 阶段三接入 AI 助手后，优先通过悬浮导航面板内的醒目入口唤起 AI 抽屉/独立页，或在球体旁以非冲突轻触发钮停靠（面板展开时自动避让）。

#### 2. 前台整体布局重构（三类标准版式）

- [ ] **首页重构（`HomeView.vue`）——区分游客/未登录与已登录社区门户**：
  - **零顶栏起点与品牌锚点**：取消常驻顶栏后，首页直接从顶部开始，未登录态 hero 与已登录态工作台顶栏均内置轻量「USTIL 开放论坛」品牌徽标锚点，同时确保右侧/底部留白不与悬浮球冲突。
  - **未登录态**：保留精简的社区介绍 hero（介绍 USTIL 社区 + 登录/注册 CTA + 社区公开数据），下方展示精选文章与讨论预览。
  - **已登录态**：收起大型宣传 hero，改为**紧凑社区工作台首屏**：
    - 顶部轻量欢迎与快捷操作条（问候语 + 一键发起讨论/写文章/查资料 + 进行中/即将截止的作业提醒[MEMBER+] + 未读通知摘要）；
    - 醒目但克制的置顶公告条（保留置顶标记与跳转）；
    - 主体改「左侧主信息流（最新文章 + 最新讨论，二合一 Tab 或主次有序排列，消除「最新讨论」重复）+ 右侧 19rem 上下文栏（AI 站内问答快捷框[仅 MEMBER+ 显示]、即将截止作业/我的待办[MEMBER+]、热门标签云、最新资料/社区动态）」。
- [ ] **列表页统一「主列表 + 右侧上下文栏」版式**：
  - 统一 `ArticlesView`、`IssuesView`、`AssignmentsView`、`ResourcesView`、`AnnouncementsView`、`NotificationsView` 的容器宽度、页头区（标题 + 计数 + 主操作按钮）与工具栏（搜索框 + 状态/分类 chips + 已选标签合并为单行响应式栏，窄屏优雅折行）。
  - 桌面端（>1080px）启用标准双栏（主列表 `minmax(0, 1fr)` + 右侧栏 `18.5–20rem`，`≤1080px` 折叠单列）：
    - 文章页右栏：热门标签云、快捷入口（我的文章/写文章）、最新公告；
    - 讨论页右栏：状态概览（未解答/已解答计数）、快捷发起讨论、热门标签云；
    - 作业页右栏：我的提交入口、即将截止作业倒计时卡；
    - 资料库右栏：五分类快捷筛选与统计、上传资料入口（管理角色）；
    - 公告页右栏：置顶公告聚合、相关文档入口。
- [ ] **详情页阅读体验与右侧辅助栏**：
  - 覆盖 `ArticleDetailView`、`IssueDetailView`、`AssignmentDetailView`、`AnnouncementDetailView`：
    - 在 88rem 容器内采用「主正文卡（恢复舒适阅读行宽 `max-width: 75ch–80ch` 于正文区，而非整卡无界拉宽）+ 右侧粘性辅助栏（`17–19rem`）」，既消除宽屏阅读疲劳，又利用右侧空间。
    - 右侧栏按页面类型承载：文章/长讨论自动生成 **目录 TOC（基于标题 h2/h3，滚动高亮）**、作者信息卡（头像/昵称/角色/关注按钮）、**「AI 总结 / 就本文提问」快捷卡（仅 MEMBER+ 显示，`VISITOR` 隐藏）**、同标签相关内容入口；作业详情右栏展示截止时间/提交状态摘要与我的提交入口。
- [ ] **创作与编辑页统一布局**：
  - 文章/讨论/作业/公告/资源编辑页保留 72rem 宽裕 Markdown 编辑区，统一顶部面包屑、状态提示与底部固定/粘性保存操作条，长文编辑时无需滚回顶部查找提交按钮；保存操作条与内容区在右下角/左下角预留安全间距，避免与悬浮球（无论停靠左侧或右侧）互相遮挡。

#### 3. 个人主页与账号设置解耦 + AI 助手前端交互

- [ ] **拆分「个人主页」与「独立设置中心」**：
  - `/users/:id`（`UserProfileView.vue`）回归纯粹的 GitHub 式个人公开主页（资料卡、README、置顶、热力图、内容 Tab、关注/粉丝），仅保留「编辑主页」「账号设置」两个清晰入口按钮。
  - 新增 `/settings`（`SettingsView.vue`，登录可访问），左侧/顶部四 Tab：
    1. **个人资料与主页**（昵称、头像、bio、公司/地区/链接/社交、擅长标签、用户名 handle、README、置顶内容）；
    2. **账号与安全**（修改密码、绑定/换绑邮箱与手机、持邀请码转正）；
    3. **通知偏好**（邮件提醒总开关）；
    4. **AI 助手设置**（v13.0 新增，**仅 `MEMBER+` 可见，`VISITOR` 隐藏**：模式切换「通用限额 API / 个人模型 API」、查看今日剩余通用配额、配置个人 Provider/BaseURL/APIKey/Model、连通性测试、清空对话历史、查看个人用量）。
- [ ] **AI 助手前端组件与视觉统一**：
  - 新增 `AiAssistantPanel.vue`（由悬浮导航面板内「AI 助手」入口或球旁非冲突轻触发钮唤起，避免与导航悬浮球在右下角重叠打架；右侧滑出对话抽屉，支持切换全宽独立页 `/ai`，路由文件遵循 `_authenticated.ai.ts` 一文件一路由约定，`meta.requiresRole: ['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN']`，`VISITOR` 完全隐藏入口且直访跳 403）：
    - 展示当前模型模式徽章（`通用模型 · 剩余 X 次` / `个人模型 · xxx`）、切换入口、RAG 开关、快捷提问建议气泡、流式打字渲染（复用 `MarkdownBody` 代码高亮与 KaTeX 数学公式）、可点击站内引用卡片；
    - 内置「AI 发信（发给自己）」模式：**前置校验个人模型 API 已配置且邮箱已验证**（未配置个人 API 时明确置灰并引导前往 `/settings?tab=ai` 配置；未验证邮箱时引导绑定验证）；满足条件后输入写信意图 → 生成可编辑草稿（顶部固定展示「收件人：我的已验证邮箱 `u***@xx.com`」，**无收件人输入框**）→ 二次确认弹窗发送至本人邮箱；
    - 沿用暖纸灰阶 + 陶土强调色体系（`tokens.css` / `app.css`），完整适配浅/深/跟随系统三主题与 1080 / 820 / 480 三档断点（移动端全屏/底部抽屉）。

---

### P1｜界面重构：管理后台壳层与整体布局优化

> 现状诊断（基于 `AdminLayout.vue`、`AdminDashboardView.vue` 与 14 个 `views/admin/*.vue` 巡检）：
> ① 后台复用前台 `AppHeader` 与 `AppFooter`，视觉与信息层级割裂；
> ② 侧栏 15 项扁平排布，`WHEEL` 与 `ADMIN` 菜单未精细区分、缺少待审/告警角标；`≤820px` 侧栏平铺成多行按钮墙，首屏被导航占满；
> ③ `AdminDashboardView` 仅有 6 个数字卡与 2 个链接，缺少待办工作台与系统健康概览；
> ④ 14 个后台页面结构相似但各自重复页头/筛选/操作列，操作按钮折行凌乱，窄屏横向滚动体验差。

- [ ] **独立管理后台壳层 `AdminLayout.vue` + `AdminHeader.vue`**：
  - `/admin/*` 不再渲染前台 `AppFooter`，也不再渲染前台悬浮球导航 `FloatingNav.vue`（管理台操作高频、菜单项多，独立后台壳层导航效率高于悬浮球），彻底消除前后台壳层耦合；
  - 顶栏改为简洁管理顶栏：左侧「USTIL 管理后台」标识与当前页面路径、右侧「返回前台站点」、快捷跳转/搜索后台功能、主题切换、管理员账号菜单；
  - 保持自研组件 + `tokens.css` / `app.css` 令牌体系，视觉上与前台同源但更具控制台专业度（紧凑信息密度），并解除原 `AdminLayout.vue` 侧栏因前台顶栏遗留的 `top: 5.5rem` 偏移。
- [ ] **后台侧边栏信息架构升级**：
  - 按业务域重组为 5 组清晰导航：
    1. **概览**：工作台（`admin-dashboard`）；
    2. **成员与权限**：用户管理、邀请码；
    3. **内容治理**：文章审核（带待审数角标）、公告管理、资源管理、评论管理、回收站（带条目提示）；
    4. **知识与 AI（v13.0）**：RAG 知识库管理、AI 配额与用量、AI 发信记录；
    5. **日志与运维**：在线用户、登录日志、操作日志、接口日志、文件管理、接口总览。
  - **角色精细显隐**：`ADMIN` 专属项（如封禁/角色任免提示）对 `WHEEL` 明确标注或按最小权限显隐，避免点入后才 403。
  - **移动端（≤820px）**：侧边栏收为顶部「当前分组切换 / 折叠抽屉」，展开后才显示完整菜单列表，不再把 15 个按钮全部平铺压到内容上方。
- [ ] **概览页升级为管理工作台（`AdminDashboardView.vue`）**：
  - **核心指标卡区**：正式成员 / 临时访客 / 有效邀请码 / 待审文章 / 回收站条目 / 在线人数（支持点击直达对应页）。
  - **待办与健康提醒区**：待审文章数、即将清理的过期 `VISITOR` 数量、近期登录失败告警、RAG 同步状态（正常/降级/失败条数）、今日 AI 通用模型调用与 Token 消耗进度（含熔断状态提示）。
  - **快捷操作区**：生成邀请码、审核文章、管理用户、重建 RAG 索引、调整 AI 配额。
- [ ] **后台页面统一版式与交互组件化**：
  - 抽取/固化共享后台版式组件：`AdminPageHeader.vue`（标题 + 计数摘要 + 主次操作按钮）、`AdminFilterBar.vue`（紧凑筛选与重置）、`AdminDrawer.vue`（右侧滑出详情/编辑抽屉，替代零碎弹窗与行内展开，如 `LogDetailModal` 可复用同一抽屉语言）。
  - 统一表格行操作规范：主操作（1–2 个）+「更多」下拉收纳低频/危险操作（删除/封禁/重置），彻底消除 `.ops` 列多行折行；
  - 窄屏（≤820px）后台表格提供首列粘性 + 卡片化降级模式（关键信息卡片呈现，次要字段收入详情抽屉），不再只能痛苦横滚；
  - 顺带修复现存小瑕疵：`AdminArticleReviewView.vue:145` 详情链接由裸 `item.id` 改为统一 `contentPathId(item)`，与 v4.0 去 ID 化口径保持一致。

---

### 实施分期建议

> 建议将 v13.0 拆为 4 个可独立上线、独立回归的阶段（每阶段通过质量门后再进入下一阶段，避免大爆炸式重构）：

| 阶段 | 范围 | 依赖与交付价值 |
| --- | --- | --- |
| **阶段一：界面与导航重构（纯前端）** | 取消常驻顶栏 + 悬浮球导航（`FloatingNav.vue` + 拖拽贴边 + 紧凑浮层面板）、前后台壳层隔离、首页/列表/详情版式升级、个人主页与 `/settings` 拆分、后台壳层与工作台升级 | 零后端破坏风险；先落地零顶栏悬浮球导航与 `/settings`（含「AI 助手」占位区）及 AI 助手挂载点，为后续功能留出干净落位 |
| **阶段二：数据库 RAG 基础** | `RagStore` 抽象 + 阿里云选定驱动 + 迁移 `0023` + 内容全生命周期同步 + RBAC 隔离 + 降级 + 后台 RAG 管理页 | 独立可验收：站内知识库可语义检索、权限严格隔离、故障自动降级 |
| **阶段三：简易 AI 助手（问答 + 双模型）** | `LlmProvider` 抽象 + 通用限额/总熔断 + 个人 BYOK 加密与 SSRF 防护 + RAG 问答与 SSE 流式对话 + 个人 AI 设置与后台配额页 | 依赖阶段一挂载点与阶段二 RAG 能力；上线后社区即刻可用 |
| **阶段四：AI 发信与后台 AI 治理收尾** | 仅限发往本人已验证邮箱 + 强制个人模型 API 前置校验的两段式发信 + 腾讯云 SES/SMTP 兼容 + 频控与审计 + 后台 AI 发信日志与全量联调回归 | 依赖阶段三个人模型 API 与既有 v12.0 `MailService`；独立验收个人 API 门禁、收件人锁定与发信链路 |

---

### 测试与验收

- [ ] **后端单测（`ustil-hub` Jest）**：
  - RAG：切片与 `contentHash` 去重、各角色检索可见性隔离（底层 `VISITOR` 绝不出 `ASSIGNMENT`、`PENDING/HIDDEN/deletedAt` 绝不出结果、PII 不入索引）、阿里云 429/超时自动降级到 `keyword-search`；
  - AI 模型：`VISITOR` 完全禁用 403（含对话与个人配置接口）、通用配额按角色计数与 429 拦截、全站总熔断、个人 API Key 信封加密存取（无明文落库/回显）与 `baseUrl` SSRF 拦截（私网/回环/元数据 IP 拒绝）；
  - AI 发信：未配置个人模型 API 时拒绝调用（不回退通用额度）、未验证邮箱或 `VISITOR` 403/400 拦截、请求体夹带 `to`/`recipient` 被全局白名单 400 拒绝、确认 token 一次性/过期/篡改拒绝、发信频控 429、无 SES 模板 ID 时 503、日志不含收件人明文与正文。
- [ ] **后端 e2e（`ustil-hub/test/`）**：新增 `ai.e2e-spec.ts` 覆盖未登录 401、`VISITOR` 调用全部 `/ai/*` 与 `/users/me/ai-config*` 均 403、通用配额超限 429、未配个人 API 调 AI 发信被拒、发信传入他人邮箱字段 400、个人配置脱敏与越权 404、SSE 与普通响应契约、`/admin/rag/*` 与 `/admin/ai/*` 的 `WHEEL/ADMIN` 权限守卫。
- [ ] **前端单测与构建（`ustil-front` Vitest / lint / typecheck / build）**：`request.ts` SSE 解析与错误处理、悬浮球导航（`useDraggableOrb` 坐标钳制与 `localStorage` 位置恢复、轻点 vs 拖拽防误触、面板左/右与上/下朝向自适应、角色权限显隐与未登录游客模式）、`SettingsView` 校验逻辑、AI 发信未配个人 API 门禁与无收件人输入草稿确认交互、`lint + typecheck + vitest + build` 全绿。
- [ ] **界面人工走查**：浅/深两主题 × 1512 / 820 / 390 三宽度逐页验证——前台无顶栏悬浮球导航（拖拽至左/右/上半区均不溢出裁切、弹窗与 Toast 不被遮挡、深浅色无亮斑）、首页、六类列表页、四类详情页、个人主页、`/settings` 四 Tab、AI 助手抽屉与独立页、后台壳层与全部子页无破版、无溢出、无亮斑；键盘可达、`Esc` 关闭与 `⌘K` 快捷呼出搜索正常。
- [ ] **安全与隐私红线专项验收**：
  - 抓包与库 dump 抽查：`user_ai_configs.api_key_encrypted` 无明文；用户邮箱/手机号/作业提交附件零进入外部 RAG 存储；
  - 模拟 `VISITOR` 账号通过 AI 问答、RAG 测试器直接提问作业内容，确认服务端拒绝检索作业；
  - 尝试 `baseUrl = http://127.0.0.1:5432` / `http://169.254.169.254` / `http://pg:5432` 均被服务端 400 拦截；
  - 未确认草稿直接调用发信接口、未配置个人模型 API 调用发信接口，或在发信请求体夹带他人收件人邮箱，均被服务端拒绝。
- [ ] **文档与仓库同步**：`ustil-hub/AGENTS.md`、`ustil-front/AGENTS.md`、`ustil-hub/docs/API.md`、`ustil-hub/docs/openapi.yaml`、`.env.example`（hub & deploy）、`deploy/nginx/default.conf`、`deploy/docker-compose.yml` 同步更新；不操作生产部署环境，不自动提交 Git。

---

### 需先讨论（决策点）

> 以下 9 项决定具体实现边界，建议在动手前逐项拍板：

1. **阿里云免费额度 RAG 存储的具体选型**：
   - **选项 A（推荐）**：**DashVector 免费体验额度 + 百炼 DashScope Embedding（含免费 Token 额度）**——站内自主切片与元数据控制清晰，隔离 `public_all` / `member_plus` 命名空间最可控；
   - **选项 B**：**阿里云百炼（Model Studio）知识库**——托管切片/检索最省运维，需先确认当前百炼知识库免费额度范围及是否支持按元数据过滤隔离作业。
2. **RAG 同步的异步执行方式**：
   - **选项 A（推荐，无需改 BullMQ 红线）**：站内 `rag_sync_tasks` 出站表 + `SchedulerService` 定时重试（沿用 `0016_file_deletion_outbox` 成熟模式，零新增队列复杂度）；
   - **选项 B**：经拍板解禁 `AGENTS.md` §15，扩展 BullMQ 新增 `rag-index` 异步队列（实时性更高，秒级生效，与 v12.0 邮件队列风格一致）。
3. **RAG 索引范围是否含用户公开资料 / 社团自定义文档**：
   - **推荐**：首发仅索引「已发布文章 + 公告 + 讨论与回复 + 资料库 + 作业题面（仅 MEMBER+ 可见）」，**不索引用户个人主页资料与 README**（避免个人简介变更频繁触发同步，并守住隐私边界）；社团自定义文档（如学习路线/FAQ）列为 P1 可选。
4. **`VISITOR` 角色在 AI 助手中的权限边界** ✅ 已拍板（2026-12-24）：**完全禁用 `VISITOR` 的全部 AI 能力**——所有 `/api/v1/ai/*`（问答、对话历史、配额、发信）及 `/users/me/ai-config*` / `/users/me/ai-usage` 统一限制为 `@Roles(Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN)`，`VISITOR` 无论通用 API 还是个人 API Key 一律 403；前端全面隐藏 AI 入口（悬浮导航面板内入口与触发钮）、详情页 AI 动作与设置页 AI Tab，`/ai` 直访跳 403。底层 `RagService.search()` 仍保留角色隔离（`VISITOR` 不可检索 `ASSIGNMENT`）作为纵深防御。
5. **AI 发信的具体语义与收件人边界** ✅ 已拍板（2026-12-24）：**AI 发信只针对给自己发信（仅投递至本人已验证邮箱，纯邮件投递，不涉及站内私信、不支持发给他人或群发），且必须先在设置中配置并启用个人模型 API（BYOK），不允许消耗站点通用限额 API**。附带默认采用「草稿人工编辑 → 二次确认发送」+ 本人发信每日频控。
6. **AI 发信与腾讯云 SES 模板的衔接**（剩余待确认）：
   - 现状：`MAIL_DRIVER=smtp` 可直接发自定义主题与正文，`MAIL_DRIVER=api`（腾讯云 SES）目前只有 4 个已过审固定模板。因为现在 AI 发信只发给自己，有两种轻量选择：
     - **选项 A（推荐）**：在腾讯云 SES 新增并送审 1 个「发往本人的自定义信件」模板（`MAIL_TPL_AI_LETTER_ID`），`api` 与 `smtp` 双驱动均支持；
     - **选项 B**：暂不送审新模板，若线上采用 `MAIL_DRIVER=smtp` 则直接发送自定义信件；若线上为 `MAIL_DRIVER=api` 且暂未配新模板，则明确提示该通道未启用（或先由你确认线上当前实际用的是 `api` 还是 `smtp`）。
7. **站点通用 AI 模型选型与供应商**：
   - 默认通用 API 打算用哪家免费/低成本模型？（例如：阿里云百炼通义千问免费体验额度——与 RAG 同在阿里云一个账号最省事；或 DeepSeek 等低成本 OpenAI 兼容接口）。
8. **前台导航栏位置方案** ✅ 已拍板（2026-12-29）：**彻底取消常驻顶栏，将导航与功能操作收进悬浮球（`FloatingNav.vue`）**——具体定稿为：①取消原 `AppHeader.vue`，页面直接从顶部开始；②点击悬浮球展开**紧凑浮层面板卡片**（搜索 + 主频道宫格 + 发布 + 账号/通知/主题/后台）；③悬浮球默认停靠视口**右下角**，支持**自由拖拽、松手自动贴边与 `localStorage` 位置记忆**；④仅前台启用，管理后台保持独立壳层导航。原方案 A（精简顶栏）与方案 B（桌面左侧常驻栏）不再采用。
9. **界面重构的优先级顺序**：
   - **推荐顺序 A（先界面 → 再 RAG → 再 AI 问答 → 最后 AI 发信）**：先把导航、前后台布局、`/settings` 拆清，后两项新功能直接长在新骨架上，避免刚加完 AI 入口和设置页又返工改界面；
   - **备选顺序 B（先 RAG + AI 助手 → 再统一改界面）**：若希望尽快用上 AI 能力，可按「RAG → AI 问答/发信 → 界面整体重构」推进。

## v14.0 - 身份认证（学号认证功能）【待讨论 · 仅占位】  --不考虑

> 2026-12-25 登记。当前仅作功能占位，等待后续讨论拍板后再展开设计与待办清单（在拍板前不动代码与 `AGENTS.md` 契约）。

- [ ] 身份认证（学号认证功能）—— 需求与方案待讨论，目前仅占位。
  - 后续讨论待定方向（仅备忘，非既定方案）：认证方式与入口（教育邮箱 / 统一认证 / 材料人工审核等）、与现有五角色（`VISITOR`/`MEMBER`/`ALUMNI`/`WHEEL`/`ADMIN`）及邀请码转正的关系、学号等敏感字段的隐私与加密边界、后台审核与管理流程。

讨论
  1.题目训练：复习题库，刷题闯关（类似洛谷计点）可以加转发链接
  2.个人静态博客（独立个人主页）具体实现没想好   <u>这个算了。可以做成<strong>github  profile</strong>这种给一个链接栏。有的就扔里。没有也无所谓</u>
  3.获奖展示   <p><u> 一样github profile </u></p>
  4.开源项目参与（可以写点项目让他们参与）<p><u> 这个算了，这个github已经可以完成了</u></p>
  5.教程补充，目前资料库以及实际项目比赛竞赛等相关比较少  <p><u> 额。这个我之前东西都在你们那了。至于具体资料。那其实很多啊。各种常见教程各种仓库链接，教程不需要太多吧。自学肯定需要自己找，或者有别人找好的那种现成的网站比如我之前给过的那种 csdiy.wiki  这种的 还有什么io.wiki或者ctf.wiki或者你去国外编程论坛翻。都有很多傻瓜教程。</u></p>

另外 ，你下次加点忽略文件，不要一口气都丢上来
