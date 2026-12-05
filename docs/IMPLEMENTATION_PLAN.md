# 一期实施计划

日期 2026-12-03 · 需求基线 [V1.3](Festival_With_Friends_Development_Spec.md) · 执行记录 [PROGRESS.md](PROGRESS.md)

## 范围与交付顺序

一期交付英文新年站的创建、管理恢复、分享、文字礼物、定时解锁、举报、运营处理、基础统计和 SEO，并纳入 V1.3 的商业配置与模拟权益、广告和同意管理、视觉目录及本地海报。用 Valentine 2027 验证同一主域名的第二节日、14 格、主题与日期配置。另用开发环境的两站夹具验证跨站隔离。D1–D7 为原有交付顺序，D8–D12 按需补齐视觉和商业权益验收，一期预计 8–12 个工作日，版本验证、需求确认和 staging 权限均可能影响排期。

首期使用两套 Worker 和独立环境绑定。Web 保持同源 `/api/v1`，在服务端以标准化的 hostname 对照站点白名单，未知域名返回 404。转发时重建受信上下文，忽略客户端传来的站点头。API Worker 通过 service binding 调用，关闭公开入口。数据、会话、统计与幂等键按站点约束，URL 与 SEO 元数据从登记站点生成。D1 先验通整条链路，再进入业务实现。

## 技术选型和版本验证

npm 官方注册表版本与 peer 范围已核对。下表的应用依赖为 D1 兼容性测试候选。测试通过后按精确版本及 lockfile 固定，并在 GitHub Actions 用同一套 Node、pnpm 和冻结锁文件复验。

| 层 | 版本与验收方法 |
| --- | --- |
| 本地与 CI | Node 24.23.0 LTS，pnpm 11.25.0 已写入项目清单。macOS arm64 与 CI Linux 均验证冻结安装。 |
| Web | Next.js 16.4.5、React 和 React DOM 19.3.1、OpenNext Cloudflare 1.20.19。OpenNext 的 Next 16 peer 最低为 16.4.5。D1 验证 SSR、静态资源、Worker 同源代理和压缩后体积。 |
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
| **D2 配置、创建与权限** | 用 Zod 校验站点、活动、主题、包装、1–31 天日期区间、限额及版本。将时区、规则和每格 UTC 解锁秒固化到日历。以原子 batch 写入日历、格子、凭证、创建统计及幂等记录。实现站点配置、节日、主题、创建、公开读取、管理读取、恢复和凭证轮换 API。按已验证的 festivalId 选择活动，新增商业配置迁移与统一权益判定。 | T01、T02、T05、T10–T12、T23，覆盖相同键重试、不同 payload 的 409、恢复响应丢失、会话过期和同一浏览器管理多个日历。 |
| **D3 页面与主题** | 实现英文首页、创建页、公开日历和主题预览。创建表单支持昵称、标题、描述、主题、时区确认、匿名开关、预览、提交状态、防重复提交。主题和文案从配置加载，接入至少 3 套新年主题和 10 种静态礼盒。公开日历显示允许的日期、占用和入口。 | T03、T19 的创建和阅读路径。验证 320px、390px 和桌面布局、键盘与可见焦点、减少动画设置、原始 HTML 核心正文、加载和错误状态。 |
| **D4 礼物、管理与举报** | 完成赠送、打开、修改与暂停日历、删除礼物及日历、举报 API 和对应页面，补齐恢复与首次保存凭证提示。通过统一权益服务判断新操作，成功通过服务端解锁后播放至少 5 类可跳过的动画。数据库保证格子、配额和幂等原子操作。提供受保护的举报处理入口，支持隐藏及可追踪的处理记录，访问最小化。公开举报默认以日历为对象，由获授权的管理和运营路径处理礼物级举报。 | T03、T04、T06–T10、T13–T15、T18、T22、T23。实测同格 20 请求仅 1 成功，4 格同时赠送最多 3 成功，删除不返还配额；首次打开计数一次。 |
| **D5 分享、SEO 和统计** | 接通 Web Share、复制链接、WhatsApp、Telegram、X 和 Facebook 链接及赠送后 CTA。补齐教程、FAQ、信任页、新年搜索落地页。生成独立元数据、站点地图、robots、适用结构化数据、OG。接入内部白名单事件和同意后的 GA4，准备 GSC 验证。提供同一主域名下独立的节日入口、仅含公开数据的 Canvas/SVG 海报、广告白名单与同意管理。 | T19、T20 及源码、状态码、断链、分享降级和敏感数据泄漏检查。禁止统计接收用户私密字段。校验关键服务端事件首次成功计数，评估移动性能。 |
| **D6 安全与配置复用** | 落实 Turnstile 服务端验证、限流、CSRF/Origin、CSP、Cookie、日志脱敏、缓存和恢复页策略。在同一站点种入 Valentine 2027，验证 2 月 1–14 日、14 格、独立节日路径和主题；另用多个本地主机验证站点隔离。实现保留清理 dry-run，按确认的运营方式准备执行。 | 复验 T06–T08、T10–T12、T16–T18、T21、T23；覆盖配置升级后已有日历不变、余额越界、跨请求与跨站并发、Turnstile 失败和超限。 |
| **D7 staging 验收及回滚** | 使用明确授权的隔离 staging Worker、D1、密钥与域名；执行 migration、冒烟、全量回归、性能基准和回滚演练。形成发布手册，准备生产人工审批。回退 Worker 版本，同时验证前后版本可读向前兼容 schema；用隔离数据演练备份恢复。 | T01–T48 逐条留证。50 并发虚拟用户持续 5 分钟，目标意外错误率 <1%、核心 API p95 <800 ms。记录地域与负载。移动目标 LCP ≤2.5 s、CLS ≤0.1、INP ≤200 ms，注明实验室测量与待上线确认的实测项。 |
| **D8–D12 按需补齐** | 完成视觉物料、动画可访问性和商业配置策略验收。若余项影响 staging 发布，完成后再执行最终验收。 | T25–T48 全部验证，包括配置优先级与冲突、商业模式切换、广告隐私、支付禁用和历史权益。 |

每阶段执行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`。D1 起提供 `pnpm dev`、`pnpm db:migrate:local`，页面阶段执行 `pnpm test:e2e`。D7 先进行本地验收，远程目标经授权后使用 `pnpm deploy:staging`。构建或测试失败先修复，随后更新 `docs/PROGRESS.md` 与必要的 `memory.md`，保留阶段 Git commit。D7 对差异逐条列明实测、待验与用户确认的例外。

## 核心实现及风险控制

- **配置与历史数据**。引擎、共享 UI、路由逻辑、SQL 读取通用字段。活动、主题、内容与限额由配置注册。扩展和发布新配置时保留已创建日历的日期、解锁快照及相关限制。持久化查询按站点与日历绑定，并在数据库层测试站点关联一致性。
- **并发及失败**。创建和赠送使用 D1 batch 或原子 SQL。赠送触发器将配额检查与更新绑定到插入，格子由唯一约束保护。原子写入幂等记录和关键统计，失败后无残留。打开礼物要在同一成功路径判断首次打开。SQLite 预检之外，在本地 D1 和 staging 复验。参考 [D1 batch 事务](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)及 [D1 外键约束](https://developers.cloudflare.com/d1/sql-api/foreign-keys/)。
- **安全与恢复**。使用独立高熵公开 slug、恢复令牌和管理会话。只持久化凭证哈希。URL fragment 在 POST 交换后清除，恢复响应不缓存，恢复页禁用 referrer 与第三方统计。Origin、站点、会话、资源归属和 Turnstile 在服务端校验，读取权限早于礼物内容读取。
- **SEO 与性能**。一期公开内容按已列路由实现，教程和主题页承担 Hub，首页与新年落地页分开解决分享日历和跨年倒计时的搜索意图。首页目标约 600–800 个有效英文词。私密及用户生成路由 noindex，排除 sitemap。按本站主域名生成 canonical，staging 防索引。脚本加载遵循同意及性能预算，移动首屏优先轻量素材和真实控件语义。
- **上线与数据**。按环境隔离 secrets 和绑定，发布时记录 Worker 打包大小并核对 Workers 与 D1 免费额度。清理先 dry-run，回滚保留前一 Worker 版本与合成数据恢复点。参考 [Workers 平台限制](https://developers.cloudflare.com/workers/platform/limits/)与 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)。

## 已确认决策与执行约束

2026-12-03 确认以下三项按建议执行。随后用户提供 V1.3 最终开发规格并明确逐项可配置收费，原 V1.0 归档保留。

### D1 数据模型和 D2 业务合约

| 决策 | 草案差异与已确认处理 |
| --- | --- |
| 配置化配额与版本 | 配置含 `maxGiftsPerVisitor`，SQL 的 CHECK 与 trigger 固定为 3，单期活动也只有一条唯一记录。建议每次发布活动配置保留版本，创建时快照赠送上限；CHECK 保证非负，trigger 以日历快照判定上限。草案固定值保留为新年配置默认值，历史解锁不变。 |
| 解锁模式及截止边界 | 规格支持 Daily 与 Festival Day，但创建 API 没有模式字段。建议由活动配置选择，两种模式均在一期实现；新年默认 Daily。Festival Day 统一在活动结束日期当地 00:00 解锁。创建与赠送在活动结束日期次日当地 00:00 截止，新年即创建者时区 2027-01-02 00:00；历史查看延续至保留期限。 |
| 公开描述及 API 错误码 | §5 的公开字段清单未列描述，§10 的公共响应列了描述。建议描述仅主人可见，公开响应白名单不含描述。草案 trigger 将暂停和禁止匿名统一归入 CALENDAR_CLOSED；拟区分暂停 409、截止 410，以及关闭匿名时的 403 FORBIDDEN，并在数据库内保持原子校验。 |

### 商业模式与后台配置

- 按平台安全开关、站点、节日覆盖及功能状态判定广告和支付资格。模式支持 FREE、ADS_ONLY、PAID_ONLY、HYBRID。负责人已确认正式首发使用 FREE，所有已上线的收费候选功能以零价开放，支付入口及广告关闭。以后启用广告仍需满足生产环境、明确白名单、审核、同意和总开关。
- 每个可收费项目由 `featureKey` 配置启用、免费或收费、金额最小单位、币种与商品关联。FREE 和 ADS_ONLY 覆盖有效价格但保留配置金额。未上线的项目仍受功能开关约束。服务端是价格和权益来源，旧内容和已取得权益不追溯收费。
- 一期新增 monetization_configs、feature_configs、ad_configs、audit_logs，提供受保护的读取、校验、更新和回滚命令。以配置版本做并发检查，更新与审计原子提交。上线真实支付及完整后台前，以禁用支付适配器和 mock 验证 T39–T48。
- 二期后台展示站点、节日和功能策略，允许逐项免费或收费。真实 checkout、支付 SDK、订单、回调和退款由独立审批决定；运营配置不能自行越过生产支付就绪检查。

### 外部服务和成本

- D3 采用本地静态礼物和主题资产。祝福语使用本地模板库，内容审核优先用本地规则及举报。分享海报在一期实现，通过 Canvas 或 SVG 在客户端生成。
- 任一可选第三方服务可单独关闭，测试关闭和断网时核心创建、分享、赠送、解锁和管理仍可运行。禁止外部 AI API，优先符合 Cloudflare 免费额度。任何收费服务需项目负责人事前批准。

### 后续阶段确认

| 决策 | 建议与确认时间 |
| --- | --- |
| Turnstile 降级 | D6 已确认开启后验证失败或供应商故障均暂停创建与赠送。验证失败返回 403，故障返回可重试的 503。关闭开关时沿用 D1 一致性限流。 |
| 硬限流实现 | D6 已确认保留 D1 原子计数和短期 HMAC 标识，由数据库原子配额约束赠送次数。若 D7 压测达不到目标，再确认 Durable Objects 方案。参考 [Workers 限流一致性](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#accuracy)。 |
| 清理调度和运营 | D6 已确认提供本地预览和隔离执行，365 天为演练参数。正式保留周期、每日调度、运营访问、儿童安全、隐私与同意文案待发布前确认。 |
| 品牌、域名与范围 | D3 确认展示品牌和素材使用权，D5 前确认一期规范主域名及节日路径、GA4/GSC 和是否另开 SEO 内容页。执行手册建议首版 15–30 页，建议一期按 V1.3 的公共内容路由和节日入口验收。阶段性开发使用本地测试 hostname。 |
| Staging 与费用 | D7 已确认先做本地验收。远程 staging 待确认 Cloudflare 账号、独立 Worker、D1、域名及授权。正式域名、生产部署、付费服务与破坏性迁移单独审批。 |
| 礼盒与动画定价 | D7 已确认新赠送同时校验礼盒及关联动画，保留已送礼物的拆礼效果。 |
