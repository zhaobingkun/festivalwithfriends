# 项目经验与踩坑记录

## 2026-12-03 初次接手

- 原始需求文件含 18 节，已按第 17 节归档为 `docs/DEVELOPMENT_SPEC.md`，正文保留。新工作先按 `AGENTS.md` 读取基线和进度。
- macOS arm64 的原有 Node 24.6.0 属于 v24 进入 LTS 前的版本。项目用 `.nvmrc` 固定 LTS 补丁，用 `packageManager` 固定 pnpm。本机原有 pnpm 包装器会调用自带的 Node 24.22.3，切换 PATH 中的 node 仍可能报版本警告，按 README 使用本地 Node 与 Corepack。Docker CLI 已存在，检查时 daemon 未运行；这套架构使用 Wrangler 本地 Workers 和 D1。
- Next 开发服务器运行于 Node。Cloudflare 验收要用 OpenNext 产物在 workerd 运行，并走真实的本地服务绑定和 D1。SQLite 只能先筛查 SQL 草案。
- 草案将每访客赠送上限 3 写在 CHECK 和触发器里。该上限需要成为活动配置并固化到日历，以保留数据库层原子配额和历史行为。该改法已确认，活动版本独立，位于日历的配额快照约束赠送。
- 创建响应可能在数据库提交后丢失。恢复链接只随首次成功响应返回，通过有效会话进入管理页轮换；明文恢复令牌不能存入幂等记录。
- 提供的 RTF 是另一站的 PSI 样本。这里沿用的经验是核查移动首屏关键资源、按同意策略加载统计、验证真实控件语义及焦点。样本分数和指标只属于被测站。

- 用户曾确认 V1.0，之后提供 V1.3 最终开发基线并明确每个收费项目都可配置为免费或收费。V1.0 留作历史规格。默认采用本地素材、祝福模板与审核规则；任何收费服务须事前确认，可选外部服务有独立开关。商业配置通过受保护运营命令和后续后台修改，服务端统一判断生效策略。


## D1 验证经验

- Wrangler 多配置本地启动可让 API Worker 仅通过私有 RPC 访问。以独立 RPC 参数传递从请求 hostname 校验出的站点上下文。Next.js 页、API 和静态资源都受 hostname 白名单保护。
- OpenNext 启用 `run_worker_first` 时需要显式设置 `assets.html_handling: "none"`，避免静态资源绕过前置路由。将 Next 的 `build` 与 OpenNext 的 `build:worker` 分开，防止构建命令递归。
- 本机冻结安装阶段出现 npm 大包超时，使用 npm SHA-512 和锁完整性核验后本地回环补齐。完成后已验证默认源配置下冻结离线安装。Next 使用 16.4.5，匹配 OpenNext 1.20.19 并保留 pnpm 发布等待期校验。


## D2 验证经验

- Zod 格式验证失败后仍可能运行 refine。用 Temporal 验证日期区间时显式处理非法日期，避免损坏配置变成未捕获异常。按当地日期生成日历格，DST 时相邻格可能相差 23 或 25 小时。
- 创建时写入 UTC 解锁秒及配置快照，节日版本更换后历史仍按原规则运行。幂等重试只对持有效管理会话的调用者返回管理入口；回放永不保存或重发恢复令牌。
- 恢复轮换在单个 D1 batch 内以有效会话为条件，先创建新凭证再撤销旧凭证。使用每本日历独立的 host-only Cookie，浏览器可以同时管理不同日历。
- 运营配置更新、版本检查和审计在同一 D1 batch 完成。回滚到从未配置的状态时保留版本历史，避免过期更新重新生效。使用临时 D1 持久化目录可以端到端验证创建与更新，验证结束后删除临时状态。


## D3 验证经验

- App Router 服务端页面从 OpenNext 环境获取私有 API 绑定。Web Worker 覆盖客户端传入的内部站点头，用已验证的域名及站点标识构造请求。前端无需向公共网络发起 Worker 间调用。
- Next Server Action 将 API 的主机限定 Cookie 复制到浏览器。对创建页使用 `same-origin` 引荐策略，才能支持禁用脚本时的原生同源提交。恢复页必须保持 `no-referrer` 并通过脚本清除 fragment，服务端继续精确校验 `Origin`。Server Action 轮换令牌后会在同一请求重新渲染页面，站内 API 转发从 Next 的 `cookies()` 获取更新后的会话，避免过期请求头覆盖新会话。
- 浏览器测试使用独立的临时 D1。节日结束后只在该测试库调整窗口，避免季节性测试失效。原生产候选活动配置及已有本地日历不受测试影响。


## D4 验证经验

- Next Server Action 成功后会用更新后的 D1 数据重新渲染同一页。交付页保留同一个表单组件来读取成功状态，避免看到自己刚填满的格子就误显示为不可用。
- D1 送礼批处理包含占格、配额、统计和幂等记录。每次打开在同一批处理中校验服务器时间与主人会话，再返回内容。首次打开统计使用 `opened_at` 从空值到时间戳的变化，避免重复计数。
- 私人编辑与举报表单声明 POST，浏览器未加载脚本时也不会把输入放进 URL。减少动态效果时直出内容，计时器为动画提供回退。
- E2E 仅调整隔离测试库的活动窗口，固定包含已到期与未到期的格子。测试数据库当前秒数的边界，不改系统时钟和日历生产候选配置。


## D5 验证经验

- canonical 与 sitemap 从当前站点在 D1 登记的主域名生成。开发和 staging 保留 noindex，并允许爬虫读取该指令。独立节日入口由活动键生成，缺少原创内容配置的演练活动暂不索引。
- 公开内容使用文档导航进入创建、日历或恢复页面，避免第三方脚本跨客户端路由留在敏感页面中。可选 GA4 默认关闭，手动发送公开规范 URL 的页面浏览，用户撤回立即禁用。
- 用户确认正式广告使用 Google Privacy & messaging，域名和账户信息以后提供。Google 的发布商脚本启动 CMP 时明确暂停广告请求；当地许可状态缺失或拒绝时保持暂停。广告同意测试在单独回环 Worker 上使用合成账号，拦截 Google 端点，日常本地环境仍完全关闭。
- SVG 邀请海报生成前通过服务端校验 `poster.download`，只返回公开字段。所有动态文本做 XML 转义，生成用于预览及下载的 Blob URL，组件卸载时释放。系统分享不可用时走同一个复制入口，权限不足时选中可手动复制的公开链接。


## D6 验证经验

- 用户确认开启 Turnstile 后供应商故障也要暂停创建和送礼。默认关闭，环境分别配置独立凭证。供应商可能并发接受重复验证，成功业务批次中的令牌哈希唯一约束负责最终单次性。前端请求幂等键不包含短期验证令牌。
- OpenNext 在 workerd 进入 Next SSR 前读取请求 CSP 的 nonce。根布局动态渲染，可信脚本由 Next 和显式的供应商脚本加载器附加 nonce。开启验证的页面通过文档导航进入，让浏览器采用该页面自己的 CSP。验证、广告和分析的脚本在本地由浏览器拦截模拟。
- D1 的变更数将级联删除一起计入。清理执行用 `DELETE … RETURNING` 统计直接匹配行，预览用相同条件计数。执行指向显式指定的隔离 D1，正式 365 天及定时调度的批准保留到发布前。
- 情人节测试通过本地 seed 的 `--validation` 参数加入同一站点，保留固定的 2 月 1–14 日配置及 14 格。版本回归用同站点的新活动版本验证历史日期和赠送配额保持原值。

## D7 验证经验

- 礼盒和关联动画各有独立权益键，赠送入口和服务端新写入共用校验。已送礼物通过其绑定的活动版本渲染。运营调整权利和价格只影响新赠送。
- Wrangler 4.170.0 本地 D1 导出以配置文件所在目录的 `.wrangler/state` 定位数据库。演练在隔离目录里建立独立配置。文件导入本次导出的 SQL 失败，改用内置 SQLite 解析完整 SQL，在全新本地库的事务中恢复并校验外键，再用实际 Worker 复验。此做法仅用于本地演练。
- 回退应用时复用同一 D1 才能检验 schema 兼容性。备份恢复用第二套独立数据目录，可以验证备份后的写入与备份时的数据严格分开。旧 Git 版本需要独立构建，避免重写当前的 OpenNext 产物。
- 本地负载记录并发、请求组合、持续时间和异常状态；移动实验用冷缓存、明确的网络及 CPU 条件，保留 LCP、CLS 和交互耗时原始样本。真实用户 INP 和云端时延需在相应环境采集。
- SEO 发布验收要覆盖开发环境的全站 noindex 和生产设置下的逐页索引策略。用本地 Worker 加合成域名及联系信息遍历 sitemap，禁用 JavaScript 检查原始 HTML。运营配置的远程预检可以先用无网络替身复验迁移和域名校验及命令顺序。
- 首发空库演练使用原始活动日期，不沿用为了反复测试拆礼而调整的临时活动窗口。Staging 初始化 SQL 由同一套配置生成，仅输出一期数据。回环测试发送合成域名时用 Playwright API 请求显式设置 Host，继续由 Web 和 D1 分别核对域名。
- 启用 workers.dev 前，确认受限入口从 Web Worker 处理 HTML、API 与静态资产，API Worker 与预览不开放。平台的入口配置验证和真实客户端 HTTPS 测试是两项独立验收。本机连接重置时，先核对 Cloudflare 的启用状态和不同 DNS 结果。Wrangler 远程导出可能输出临时签名下载链接，后续备份将 CLI 详细输出重定向到本机忽略目录。
- macOS 的浏览器可以使用系统代理，命令行验收需要显式使用已启用的终端代理。用 Cloudflare 观测窗口内的调用与运行错误交叉检查客户端超时，压测记录代理和复用协议。版本演练复用原 D1 和相同的访问保护，检查当前应用读到前一版本写入的数据。切换时另行回查非版本化设置。
- D1 的 Drizzle batch 需要为同一投影中来自不同表的同名列指定唯一 SQL 别名。公开格子的礼物 ID 使用显式别名，避免批量映射时覆盖格子 ID。慢读排查按路由做单独和混合采样，之后用同一数据和请求组合复测。
- 当代理经单条 HTTP/2 连接承载全部虚拟访客时，先固定并发、请求内容和边缘位置，比较单连接与多连接的完整响应耗时，再动业务代码。D1 Insights 的 SQL 时间不含 Worker 到数据库的路由和排队，不能直接当作接口耗时。
- 免费首发用站点级 `FREE`，会把已启用功能的生效价格统一归零。初始化 SQL 的 `--free` 只影响新站点配置，已有站点用版本化运营命令修改。首发冒烟同时检查支付接口不可访问和实际的免费礼赠流程。

## 支付本地演练

- 原始回调字节验签通过之后再解码 JSON。支付事件去重、订单状态更新与权益授予或撤销在同一个 D1 批次中完成。成交核对使用订单保存的商品、金额和币种快照。
- 浏览器的页面级 referrer 元数据会影响原生表单的 `Origin`。只调整 HTTP `Referrer-Policy` 响应头仍可能得到 `Origin: null`。本地支付演示的管理页同时使用 `same-origin` 响应头和元数据，服务端继续验证准确的来源。
- Creem 测试状态核对区分商品原价和买家实付，税费可能改变实付额。官方 CLI 能将带原始签名的测试通知转发到回环地址，验证回调无需先公开 staging。结账回跳和观察器的成功结果均不能替代订单与权益的原子写入。
- 支付渠道已改为 Waffo Pancake。Store Slug 鉴权通过 `X-Environment: test` 锁定测试环境，不能写应用订单引用。渠道订单关联需要商户测试凭证。Waffo 回调使用 RSA-SHA256，按原始字节验签并检查 `mode`、商店、渠道订单、金额。重试保留原签名时间戳。
- Waffo 商户签名请求使用秒级时间戳及序列化请求体的 SHA-256。回调签名使用毫秒级时间戳与原始请求字节。对账仅按回调中已确认的站内订单 UUID 查询，并拒绝同一个引用对应多笔渠道订单。
- Waffo 商户 API 的环境由签名密钥决定。隔离商户结账测试先检查签名查询返回的商店未获生产收款批准，再向公开 Test Mode 目录交叉核对商店、商品及标价。结账写入随站内订单 UUID 发送稳定幂等键，Waffo 只在 24 小时内缓存成功响应。

## 本地测试与运行环境经验

- 在只读或无法访问默认 pnpm store 路径的环境中运行 `pnpm` 11 脚本时，设置 `pnpm_config_verify_deps_before_run=false` 可避免触发交互式重新安装 `node_modules`。
- 本机运行 Playwright E2E 时，若存在系统代理环境变量可能干扰 `127.0.0.1` 的 `webServer` 就绪探测，清空代理变量（或设 `NO_PROXY=127.0.0.1,localhost`）并按需指定 `PLAYWRIGHT_CHROMIUM_EXECUTABLE="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` 即可稳定运行。
- 使用 macOS `AVAssetWriter` 并开启 `shouldOptimizeForNetworkUse = true` 编码 MP4 时，系统会在输出文件同目录生成 `.sb-*` 临时目录。编码脚本必须先将 MP4 写入临时目录再复制到 `apps/web/public/video/`，避免把临时文件带入构建产物或 Git。
- Next.js 16.4.5 + OpenNext 1.20.19 支持 `experimental: { inlineCss: true }`，与 `style-src 'self' 'unsafe-inline'` 兼容，可将小型全局样式直接内联以消除首屏阻塞 CSS；配合 `<picture>` + `fetchPriority="high"` 与延迟加载 GTM/第三方统计（沿用 `document.currentScript.nonce`），可将模拟慢 4G 移动首页 LCP 从 ~1.9s 压至 ~0.54s。

## Waffo 运行时接入与 workerd 踩坑（2026-12-07）

- **Cloudflare `workerd` 不支持 `fetch(..., { redirect: "error" })`**：Node.js（Vitest）支持 `redirect: "error"`，但在真实 `workerd`（`wrangler dev --local` / 线上 Workers）调用会直接抛异常导致 503。向外请求支付 API 应使用 `redirect: "manual"` 并结合 `!response.ok` 拒绝任何 3xx 重定向。
- **纯 Web Crypto 运行时适配器**：`apps/api` 未开启 `nodejs_compat`，Waffo 商户 RSA-SHA256 签名与 Webhook 验签必须使用 `crypto.subtle`（PKCS#8 私钥 + SPKI 公钥），并规范化环境变量中可能出现的转义 `\\n`。
- **无 JS 原生表单 Server Action 跨源跳转与 CSP**：在 `/manage/[slug]` 提交 Server Action 后 `redirect()` 跳转至 Waffo 托管收银台时，浏览器会校验 CSP `form-action` 与同源 `Referrer-Policy`；仅在 `PAYMENTS_ENABLED=true` 且路径匹配 `/manage/[slug]` 时将 `form-action` 放行到官方托管域（`https://pancake.waffo.ai`、`https://checkout.waffo.ai`）并设置 `Referrer-Policy: same-origin`，公共页和私密页默认策略保持不变。
- **待支付订单过期释放**：`orders_current_feature` 部分唯一索引限制同一日历同一功能同时只能有一条 `pending`/`paid` 订单；对 Waffo 订单需在创建新会话前释放已过期（如超期 60s）的未支付 `pending` 订单，并在上游 `create-session` 失败时立即回滚为 `cancelled`，防止用户被永久锁死。
- **Waffo Pancake 控制台实测细节**：
  - Waffo 控制台 Webhooks 页展示的公钥为纯 Base64 SPKI 字符串（不带 `-----BEGIN PUBLIC KEY-----` 头尾），`waffo-runtime.ts` 已兼容纯 Base64 与标准 PEM 两种格式。
  - 新建且未开启公开 storefront 的测试店铺，`X-Store-Slug` 匿名 GraphQL `query { store { ... } }` 会返回 `{"data":{"store":null}}`，但使用商户 RSA-SHA256 签名请求（`X-Merchant-Id` + `X-Timestamp` + `X-Signature`）查询 `store(id: $storeId)` 及调用 `/v1/actions/checkout/create-session` 均正常返回 200 并签发 `https://pancake.waffo.ai/store/<slug>/checkout/<sessionId>`。
  - 本项目在用户 Waffo 商户下使用独立隔离店铺 `Festival With Friends`（`STO_5X0W6lozgvvtloLfHElKHh`，`festival-with-friends-n8u7dtcv`），与既有线上店铺 `AI SVG & GIF Generator` 完全隔离。
- **公网 staging 联调踩坑（2026-12-08）**：
  - **Node 24 原生执行 `.ts` CLI 脚本**：不能从工作区 `.ts` 文件中以无扩展名相对路径（如 `./index`）导入另一个 `.ts` 文件，否则 Node 24 CLI 会报 `ERR_MODULE_NOT_FOUND`；CLI 共用的轻量校验模块（如 `products-admin.ts`）应保持自包含或显式可解析。
  - **Waffo 实际 Webhook 事件名**：后台实测拒付事件名为 `chargeback.filed`（退款成功为 `refund.succeeded`，成交为 `order.completed`），已在 `waffo-runtime.ts` 完整覆盖。
  - **Cloudflare Workers 免费版全账号上限 5 个 Cron Trigger**：隔离测试用 Worker（`festival-api-staging`）应移除 Cron Trigger，把配额留给生产 `festival-api`。
  - **Node 24 请求 `workers.dev` 走本地代理**：在本机开启代理时，Node 24 原生 `fetch` 默认不读 `HTTPS_PROXY`，传 `NODE_USE_ENV_PROXY=1` 即可稳定连通 `*.workers.dev`。

## 目录外链与回链校验经验（2026-12-14）

- `apps/web/response-security.ts` 实行严格 CSP（`img-src 'self'`），且 `tests/e2e/publication.spec.ts` 断言页面加载零外域请求（`outsideRequests === []`）。站内添加目录回链应优先采用页脚纯 HTML `<a href="..." target="_blank" rel="noopener">` 文字链接，避免引入第三方外链 `<img>` 徽章破坏 CSP、测试或 PageSpeed 100/100。
- 实测不同高 DR 免费目录的校验差异：**Twelve Tools (DR 85)** 与 **VibeCodingList** 均接受纯文字 `<a>` 回链并即时验过（VibeCodingList 直接解锁 1 个工作日优先审核与 `dofollow`）；**Neeed (DR 76)** 免费提交即刻上线（初始 `nofollow`），但升级 `dofollow` 的 `Verify Badge` 严格要求完整 `<img>` 徽章片段；**TheSaaSDir / IndieLineup / SaaSLineup / TheMicroSaaSDir** 为同套目录系统，均需 `rel="noopener dofollow"` 且由爬虫每 ≤3 天自动复检；**Fazier (DR 86)** 硬性要求 Ahrefs DR > 0，须待站点脱离 DR 0 后再提交；**Smol Launch** 免费档强制要求 5 次社区 upvote 且排队较长。
