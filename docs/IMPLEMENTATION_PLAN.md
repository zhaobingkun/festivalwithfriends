# 一期实施计划

日期 2026-12-03 · 需求基线 [V1.0](DEVELOPMENT_SPEC.md) · 执行记录 [PROGRESS.md](PROGRESS.md)

## 范围与交付顺序

一期交付英文新年站的创建、管理恢复、分享、文字礼物、定时解锁、举报、运营处理、基础统计和 SEO。用 Valentine 2027 验证独立站点、14 格、主题与日期配置，验证仅在开发或 staging。D1–D7 为七个工作日的目标，版本验证、需求确认和 staging 权限均可能影响排期。

首期使用两套 Worker 和独立环境绑定。Web 保持同源 `/api/v1`，在服务端以标准化的 hostname 对照站点白名单，未知域名返回 404。转发时重建受信上下文，忽略客户端传来的站点头。API Worker 通过 service binding 调用，关闭公开入口。数据、会话、统计与幂等键按站点约束，URL 与 SEO 元数据从登记站点生成。D1 先验通整条链路，再进入业务实现。

## 技术选型和版本验证

npm 官方注册表版本与 peer 范围已核对。下表的应用依赖为 D1 兼容性测试候选。测试通过后按精确版本及 lockfile 固定，并在 GitHub Actions 用同一套 Node、pnpm 和冻结锁文件复验。

| 层 | 版本与验收方法 |
| --- | --- |
| 本地与 CI | Node 24.23.0 LTS，pnpm 11.25.0 已写入项目清单。macOS arm64 与 CI Linux 均验证冻结安装。 |
| Web | Next.js 16.5.0、React 和 React DOM 19.3.1、OpenNext Cloudflare 1.20.19。OpenNext 的 Next 16 peer 最低为 16.4.5。D1 验证 SSR、Route Handler、静态资源、同源代理和压缩后体积。 |
| Worker | Wrangler 4.170.0 符合适配器的 `^4.148.0` peer，要求 Node ≥22.12。Hono 4.13.23、Zod 4.6.7。固定 `compatibility_date`，Web 启用 `nodejs_compat`，用本地 workerd 验证。 |
| 数据 | Drizzle ORM 0.45.4 / Kit 0.31.11 候选。D1 上验证 schema、batch 回滚、外键和同站点约束，保留原生 SQL trigger 并纳入 migration 测试。 |
| 日期 | `@js-temporal/polyfill` 0.5.1 候选。用 IANA 时区和当地日期计算解锁点，比较 macOS 与 workerd 的 DST/跨年测试结果。 |
| 工程 | TypeScript 先验证 5.9 系列稳定补丁作为保守基线，检查 Next、Drizzle 与 ESLint 类型工具组合。Vitest 5.1.2 与 Playwright 1.65.2 作为候选，覆盖运行时集成与浏览器验收。 |
| UI 和文案 | Tailwind CSS 4.3.5、next-intl 4.16.3、Motion 14.14.0 为候选。shadcn/ui 只引入必要组件源码。D3 复验 React peer 范围、构建和键盘交互。 |

参考 [Node 24 发布归档](https://nodejs.org/en/download/archive/v24)、[pnpm Node 兼容性](https://pnpm.io/installation#compatibility)、[OpenNext 支持范围](https://opennext.js.org/cloudflare#supported-nextjs-versions)、[OpenNext workerd 指南](https://opennext.js.org/cloudflare/howtos/workerd)、[Cloudflare Service Bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/)、[Drizzle D1 驱动](https://orm.drizzle.team/docs/sqlite/connect-cloudflare-d1)。

部署第一关使用 Wrangler 的本地 Workers 和 D1，Docker、PostgreSQL、Redis 均不构成依赖。先从默认 OpenNext 构建路径验证部署，静态资产使用版本化缓存，依赖 hostname 的页面用 SSR 或按站点生成，验证站点间缓存隔离。私密数据与实时占用状态采用动态读取，并检查 SSR、API 与 CDN 各层响应头。

## D1–D7 可执行任务清单

| 阶段 | 任务与交付 | 验收 |
| --- | --- | --- |
| **D1 工程与数据** | 初始化 Next App Router、Hono Worker、共享 TS 配置与 CI。创建开发和 staging 的 Wrangler 配置样板、本地主机白名单、两套 Worker 的 service binding。启动本地 D1，提交 Drizzle schema 与经确认的 SQL migration，含索引、外键、原子触发器。配置本地 seed 与 README，补齐根目录命令。 | 在 workerd 中从 Web 发起同源请求、经 Hono 读取本地 D1 并返回。记录构建大小、空库 migration、重复应用、外键、原子回滚以及未知 host/伪造头测试。覆盖 T11/T16/T23 的底层部分。 |
| **D2 配置、创建与权限** | 用 Zod 校验站点、活动、主题、包装、1–31 天日期区间、限额及版本。将时区、规则和每格 UTC 解锁秒固化到日历。以原子 batch 写入日历、格子、凭证、创建统计及幂等记录。实现站点配置、节日、主题、创建、公开读取、管理读取、恢复和凭证轮换 API。 | T01、T02、T05、T10–T12、T23，覆盖相同键重试、不同 payload 的 409、恢复响应丢失、会话过期和同一浏览器管理多个日历。 |
| **D3 页面与主题** | 实现英文首页、创建页、公开日历和主题预览。创建表单支持昵称、标题、描述、主题、时区确认、匿名开关、预览、提交状态、防重复提交。主题和文案从配置加载。公开日历显示允许的日期、占用和入口。 | T03、T19 的创建和阅读路径。验证 320px、390px 和桌面布局、键盘与可见焦点、减少动画设置、原始 HTML 核心正文、加载和错误状态。 |
| **D4 礼物、管理与举报** | 完成赠送、打开、修改与暂停日历、删除礼物及日历、举报 API 和对应页面，补齐恢复与首次保存凭证提示。数据库保证格子、配额和幂等原子操作。提供受保护的举报处理入口，支持隐藏及可追踪的处理记录，访问最小化。公开举报默认以日历为对象，由获授权的管理和运营路径处理礼物级举报。 | T03、T04、T06–T10、T13–T15、T18、T22、T23。实测同格 20 请求仅 1 成功，4 格同时赠送最多 3 成功，删除不返还配额；首次打开计数一次。 |
| **D5 分享、SEO 和统计** | 接通 Web Share、复制链接、WhatsApp、Telegram、X 和 Facebook 链接及赠送后 CTA。补齐教程、FAQ、信任页、新年搜索落地页。生成独立元数据、站点地图、robots、适用结构化数据、OG。接入内部白名单事件和同意后的 GA4，准备 GSC 验证。 | T19、T20 及源码、状态码、断链、分享降级和敏感数据泄漏检查。禁止统计接收用户私密字段。校验关键服务端事件首次成功计数，评估移动性能。 |
| **D6 安全与配置复用** | 落实 Turnstile 服务端验证、限流、CSRF/Origin、CSP、Cookie、日志脱敏、缓存和恢复页策略。种入 Valentine 2027 验证 2 月 1–14 日、14 格、独立 hostname 与主题。实现保留清理 dry-run，按确认的运营方式准备执行。 | 复验 T06–T08、T10–T12、T16–T18、T21、T23；覆盖配置升级后已有日历不变、余额越界、跨请求与跨站并发、Turnstile 失败和超限。 |
| **D7 staging 验收及回滚** | 使用明确授权的隔离 staging Worker、D1、密钥与域名；执行 migration、冒烟、全量回归、性能基准和回滚演练。形成发布手册，准备生产人工审批。回退 Worker 版本，同时验证前后版本可读向前兼容 schema；用隔离数据演练备份恢复。 | T01–T24 逐条留证。50 并发虚拟用户持续 5 分钟，目标意外错误率 <1%、核心 API p95 <800 ms。记录地域与负载。移动目标 LCP ≤2.5 s、CLS ≤0.1、INP ≤200 ms，注明实验室测量与待上线确认的实测项。 |

每阶段执行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`。D1 起提供 `pnpm dev`、`pnpm db:migrate:local`，页面阶段执行 `pnpm test:e2e`，D7 使用 `pnpm deploy:staging`。构建或测试失败先修复，随后更新 `docs/PROGRESS.md` 与必要的 `memory.md`，保留阶段 Git commit。D7 对差异逐条列明实测、待验与用户确认的例外。

## 核心实现及风险控制

- **配置与历史数据**。引擎、共享 UI、路由逻辑、SQL 读取通用字段。活动、主题、内容与限额由配置注册。扩展和发布新配置时保留已创建日历的日期、解锁快照及相关限制。持久化查询按站点与日历绑定，并在数据库层测试站点关联一致性。
- **并发及失败**。创建和赠送使用 D1 batch 或原子 SQL。赠送触发器将配额检查与更新绑定到插入，格子由唯一约束保护。原子写入幂等记录和关键统计，失败后无残留。打开礼物要在同一成功路径判断首次打开。SQLite 预检之外，在本地 D1 和 staging 复验。参考 [D1 batch 事务](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)及 [D1 外键约束](https://developers.cloudflare.com/d1/sql-api/foreign-keys/)。
- **安全与恢复**。使用独立高熵公开 slug、恢复令牌和管理会话。只持久化凭证哈希。URL fragment 在 POST 交换后清除，恢复响应不缓存，恢复页禁用 referrer 与第三方统计。Origin、站点、会话、资源归属和 Turnstile 在服务端校验，读取权限早于礼物内容读取。
- **SEO 与性能**。一期公开内容按已列路由实现，教程和主题页承担 Hub，首页与新年落地页分开解决分享日历和跨年倒计时的搜索意图。首页目标约 600–800 个有效英文词。私密及用户生成路由 noindex，排除 sitemap。按本站主域名生成 canonical，staging 防索引。脚本加载遵循同意及性能预算，移动首屏优先轻量素材和真实控件语义。
- **上线与数据**。按环境隔离 secrets 和绑定，D1 发布检查 Worker gzip 体积与免费额度边界。清理先 dry-run；回滚保留前一 Worker 版本与合成数据恢复点。参考 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)。

## 待确认决策

### 影响 D1 数据模型和 D2 业务合约

| 决策 | V1.0 的差异与拟议处理 |
| --- | --- |
| 配置化配额与版本 | 配置含 `maxGiftsPerVisitor`，SQL 的 CHECK 与 trigger 固定为 3，单期活动也只有一条唯一记录。建议每次发布活动配置保留版本，创建时快照赠送上限；CHECK 保证非负，trigger 以日历快照判定上限。草案固定值保留为新年配置默认值，历史解锁不变。 |
| 解锁模式及截止边界 | 规格支持 Daily 与 Festival Day，但创建 API 没有模式字段。建议由活动配置选择，两种模式均在一期实现；新年默认 Daily。Festival Day 统一在活动结束日期当地 00:00 解锁。创建与赠送在活动结束日期次日当地 00:00 截止，新年即创建者时区 2027-01-02 00:00；历史查看延续至保留期限。 |
| 公开描述及 API 错误码 | §5 的公开字段清单未列描述，§10 的公共响应列了描述。建议描述仅主人可见，公开响应白名单不含描述。草案 trigger 将暂停和禁止匿名统一归入 CALENDAR_CLOSED；拟区分暂停 409、截止 410，以及关闭匿名时的 403 FORBIDDEN，并在数据库内保持原子校验。 |

### 后续阶段确认

| 决策 | 建议与确认时间 |
| --- | --- |
| 硬限流实现 | 建议用 D1 原子计数存储短期 HMAC 的访问限流，用原子配额单独约束赠送成功次数。Cloudflare 原生 Rate Limiting 是近似、本地计数；若 D1 压测达不到指标，再确认 Durable Objects 方案。D6 实现前确认。参考 [Workers 限流一致性](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#accuracy)。 |
| 清理调度和运营 | §3 将 Cron 列为后期，§12 要求每日清理。建议一期提供受控脚本、dry-run 及幂等执行，确认后复用既有调度器按日触发。没有现成调度器时再确认是否将 Cron 放入一期。上线前确认 180 天保留、举报入口、运营访问、儿童安全、隐私与同意文案。 |
| 品牌、域名与范围 | D3 确认展示品牌和素材使用权，D5 前确认规范主域名、多域名或主站结构、GA4/GSC 和是否另开 SEO 内容页。执行手册建议首版 15–30 页，V1.0 仅列 9 个公共内容页面，建议一期先按 V1.0 路由验收。阶段性开发使用本地测试 hostname。 |
| Staging 与费用 | D7 前确认可用 Cloudflare 账号、staging 绑定及授权。正式域名、生产部署、付费服务与破坏性迁移单独审批。 |
