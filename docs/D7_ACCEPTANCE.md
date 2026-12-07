# D7 验收与发布手册

项目按 [V1.3](Festival_With_Friends_Development_Spec.md) 验收。负责人确认本轮先完成本地验收，并确认新增赠送同时校验礼盒及关联动画的权益，历史礼物保留原有拆礼效果。真实支付和完整管理后台继续按规格留在后续阶段。

## 测试环境

2026-12-04，macOS arm64，Node.js 24.23.0、pnpm 11.25.0、Next.js 16.4.5、OpenNext 1.20.19、Wrangler 4.170.0。本地 workerd 通过 Web Worker、私有 API Worker 和隔离 D1 执行。浏览器用 Chromium。测试运行使用合成数据，广告、统计和 Turnstile 的供应商场景用本地响应模拟。

`pnpm lint`、`pnpm typecheck`、`pnpm build` 通过。D7 首轮 Vitest 42 项、Playwright 19 项通过。发布设置与预检复查后，Vitest 43 项、Playwright 20 项通过，浏览器套件未重试。

## 实测结果

### 全站免费首发

首发候选用站点级 `FREE` 模式。已上线的主题、礼盒、拆礼效果和海报无需购买即可使用。正式 Worker 保持广告审批开关与支付演示开关关闭，Waffo 凭证与回调留待后续支付阶段。GA4 保持保留启用方案（开发与 staging 不加载真实 GA4，待生产域名和正式 Measurement ID 就位后按同意策略启用），同时保留内部 D1 汇总统计。

在仓库根目录运行 `pnpm db:seed:production:sql <获准的正式主机名>`（等价于 `pnpm db:seed:staging:sql <获准的正式主机名> --free`）生成首发 SQL。该命令只输出 SQL。它为新站点写入 `FREE` 和关闭的广告策略，已存在的站点商业配置由版本化运营流程调整。用 `pnpm build`、`pnpm smoke:launch:local` 和 `pnpm deploy:production --dry-run` 在本地验证免费首发配置与生产双 Worker 打包。原始活动配置和日期见下文。

免费首发验收按活动配置逐项检查主题、礼盒、关联动画和海报的价格和可用状态，并实际使用每种主题创建日历、赠送每种礼盒、读取海报数据。管理页不显示测试订单，支付下单和回调路径返回 404。

正式发布需要明确公网主机名及生产授权。2026-12-06 获批正式上线 `https://festivalwithfriends.com`（联系邮箱 `support@festivalwithfriends.com`）：
- D1：`festival-prod`（UUID `3bcbcf83-5806-4f76-bd17-f26e908adfc8`，区域 `WNAM`），已应用 `0000`–`0004` 迁移并导入免费首发 SQL（书签 `00000001-00000008-00005139-b69c54f4c9c4a9087cce05144d015b9c`）。
- API Worker：`festival-api` 版本 `40086772-d683-40fa-8ab1-c2aca2feb40e`（无公网路由，已注入 `RATE_LIMIT_HMAC_KEY`，每日 UTC 03:00 Cron 清理默认 `CLEANUP_MODE="dry-run"`、`CLEANUP_RETENTION_DAYS=365`）。
- Web Worker：`festival-web` 版本 `ab400a99-91db-4a06-819e-a342a337664c`（绑定自定义域名 `festivalwithfriends.com` 与 `www.festivalwithfriends.com`，经私有 Service Binding 访问 `festival-api`，`www` 以 HTTP 301 保留路径与查询参数跳转到根域；包含 27 秒 H.264 使用帮助视频、内联 CSS、响应式 Hero `<picture>`、压缩礼盒图与首屏延迟加载统计）。
- 公网冒烟已通过：10 个公开索引页、`robots.txt`/`sitemap.xml`、`og:site_name` 与 JSON-LD 品牌统一为 `Festival With Friends`、公开页 `<head>` 带逐请求 CSP `nonce` 加载 `GTM-TKWSKKHM` 与 `pvuv.ai`（`tYYmgQCZ`）且私密页严格隔离、19 项免费能力、关闭广告与支付路由（404）、`www` 301 跳转、创建/送礼/锁定 403/海报/恢复/删除全链路与私密页 `noindex`；`support@festivalwithfriends.com` 邮箱转发已完成，只读生产转化统计（`pnpm stats:production`）可用。后续观察首日 Cron 脱敏日志无误后再将 `CLEANUP_MODE` 切换为 `"apply"`，按需接入 Search Console 与 Turnstile。

### 首发配置空库演练

原始空库演练按仓库原始数据启动隔离的 staging 配置。迁移后两次应用初始化 SQL，目录仍只有 New Year 2027、3 套主题与 10 种礼盒。活动保留 2026-12-25 至 2027-01-01 的 8 个格子。合成主机名为 `staging.festival.test`，返回自身的 canonical 和 noindex，广告和外部统计关闭。未登记主机、`/valentine` 及未启用的 `/ads.txt` 返回 404。

| 时区 | 第 1 格解锁（UTC） | 第 8 格解锁（UTC） | 关闭创建及赠送（UTC） |
| --- | --- | --- | --- |
| America/Los_Angeles | 2026-12-25 08:00 | 2027-01-01 08:00 | 2027-01-02 08:00 |
| Asia/Tokyo | 2026-12-24 15:00 | 2026-12-31 15:00 | 2027-01-01 15:00 |

2026-12-04 实测两个时区都能创建及收礼，成功请求均返回 201。主人提前拆礼返回 403，公开 HTML 无礼物内容。演练使用本机时间判断当前阶段。T04 通过模拟时钟覆盖解锁边界，T15 通过隔离库测试截止后拒绝赠送。

### 发布设置与索引边界复查

在本地 workerd 和隔离 D1 按生产设置运行，使用保留测试域名、模拟的联系邮箱和 Search Console HTML 验证值。浏览器禁用 JavaScript 并拦截回环地址之外的请求。逐一复查 sitemap 中的 10 个公开 URL，确认都返回 200，原始 HTML 有可读内容、独立 title 和 description、单个 H1、当前页 canonical、OG、Twitter Card、viewport 与 favicon。站内链接均返回 200，新年节日页与倒计时落地页互链。验证值只出现在首页，设置邮件后联系页进入 sitemap。

创建一套合成日历后确认公开用户日历、管理、创建和恢复页在生产设置下仍返回 `X-Robots-Tag: noindex`。Valentine 演练页通过 HTML meta 保留 noindex，未知节日返回 404。已在本地验证索引信号和链接，正式域名的 Search Console 验证及 sitemap 提交待授权后进行。 [Google Search 索引控制](https://developers.google.com/search/docs/crawling-indexing/block-indexing) · [Sitemap 发布指南](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

### 负载

运行 `pnpm load:local`，50 个虚拟访客每 5 秒发起一轮请求，持续 300 秒，最高 50 个请求同时在途。每次测量包含响应体读取。共 3,000 次请求，0 个非预期结果，全量 p95 为 197 ms。核心 API 请求 2,502 次，p95 为 192 ms，达到错误率低于 1% 和核心 API p95 低于 800 ms 的本地目标。

| 路径 | 请求数 | p95 |
| --- | ---: | ---: |
| 公开日历 API | 995 | 191 ms |
| 日历格 API | 996 | 192 ms |
| 站点目录 API | 498 | 193 ms |
| 赠送 | 8 | 156 ms |
| 拆礼 | 5 | 144 ms |
| 公开日历 HTML | 498 | 209 ms |

读请求构成主体，使用同一合成日历。赠送和拆礼的样本量较小。地理接入、冷启动与云端 D1 延迟留待远程演练。

### 移动性能

`pnpm perf:local` 使用 Chromium 158.0.8127.108，每页 3 次冷加载。视口为 390 × 844，CPU 节流 4 倍，网络延迟 150 ms，下行 1.6 Mbps、上行 0.75 Mbps。每次在页面加载后观测延迟渲染，再执行预定的点按并采样 Event Timing。浏览器未发出第三方请求。 [Chrome DevTools 网络节流](https://chromedevtools.github.io/devtools-protocol/tot/Network/)

| 页面 | LCP 三次样本 | CLS 最大值 | 预定交互最大耗时 |
| --- | --- | ---: | ---: |
| 首页 | 1,904 / 1,912 / 1,904 ms | 0 | 56 ms |
| 创建页 | 572 / 600 / 580 ms | 0 | 32 ms |
| 共享日历 | 584 / 592 / 580 ms | 0 | 32 ms |

本地样本满足 LCP ≤ 2.5 s、CLS ≤ 0.1、预定交互 ≤ 200 ms。INP 仍需按真实用户访问的第 75 百分位验证，包括正式地理网络和可选脚本运行时的影响。 [INP 指标说明](https://web.dev/articles/inp)

### 迁移、版本回退与备份恢复

从空的隔离 D1 应用四份迁移 `0000` 至 `0003`，重复执行后版本列表和顺序保持。使用当前版本创建 8 格日历、赠送并首次打开礼物，确认 staging 配置下的公开用户日历返回 noindex。停下 Worker 后生成 21,539 字节的 Wrangler SQL 导出。

两套 Worker 均切回 D6（`5304420`），原会话和历史数据可读，首次打开时间保持，并能写入和打开第二份礼物。重新切回当前版本后读取到 D6 写入的数据。将导出 SQL 导入另一份空白本地 D1 后，确认 8 格、导出前的礼物、原始首次打开时间、管理会话和恢复链接均可用。外键检查零错误，创建、赠送和首次拆礼计数均为 1。

本地 Wrangler 的文件导入未能处理该 SQL 导出。演练使用 Node SQLite 将原始 SQL 导入隔离 Miniflare 数据库，随后由 workerd 和 D1 API 复验。脚本依赖锁定的本地工具版本，云端恢复使用独立流程。

## T01–T48 验收矩阵

| 用例 | 本地结果 | 证据 |
| --- | --- | --- |
| T01 游客创建 | 通过 | API 返回 8 格、随机 slug、管理 Cookie 和首次恢复链接。 |
| T02 输入校验 | 通过 | 非法 IANA 时区与超长昵称返回 400，日历行数保持不变。 |
| T03 公开日历隐私 | 通过 | API 和 HTML 只显示公开信息与占用状态。留言、署名和凭证仅走授权路径。 |
| T04 零点边界 | 通过 | 开锁前 1 秒为 403，恰好到时可以打开。 |
| T05 时区和夏令时 | 通过 | 引擎比较洛杉矶、东京换算及 DST 日期的 UTC 时间。 |
| T06 同格并发 | 通过 | 20 次并发赠送中 1 次成功。 |
| T07 访客配额并发 | 通过 | 4 格并发赠送中 3 次成功，D1 原子执行。 |
| T08 幂等重试 | 通过 | 相同键和内容返回原结果，礼物和统计只写一次。变更内容返回 409。 |
| T09 匿名关闭 | 通过 | 关闭匿名后拒绝匿名提交，署名提交可用。 |
| T10 未授权管理及拆礼 | 通过 | 访客请求返回 401 或 403。公开接口保持最小字段集。 |
| T11 跨站隔离 | 通过 | 站点 B 的 slug、会话和内部请求头在站点 A 无法获得权限。 |
| T12 恢复凭证轮换 | 通过 | 新令牌和会话可用，旧凭证失效，其他日历会话保留。 |
| T13 删除礼物 | 通过 | 格子释放，已消耗的配额保留。 |
| T14 删除日历 | 通过 | 关联格子、礼物和凭证删除，公开页返回 404。 |
| T15 暂停及活动结束 | 通过 | 两种状态都拒绝新赠送。 |
| T16 XSS、CSRF 和伪造头 | 通过 | 浏览器验证文本转义及 CSP，Worker 拒绝跨源写入和伪造站点头。 |
| T17 验证失败及限流 | 通过，供应商模拟 | 拦截缺失、拒绝、过期、动作或主机不匹配、重放和超限。验证服务故障暂停创建与赠送，读取、恢复与管理可用。 |
| T18 举报和运营处理 | 通过 | 举报限定站点，审查操作有审计记录，被隐藏的礼物从阅读路径移除。 |
| T19 移动、分享和键盘 | 通过 | 浏览器检查 320、390、1440 px、焦点、分享与复制降级。 |
| T20 Sitemap、canonical 和索引边界 | 通过 | 回归原始 HTML、单页 canonical、站点 sitemap 和敏感页 noindex。正式域名仍待确认。 |
| T21 第二节日配置 | 通过 | 同站点 Valentine 2027 配置生成 2 月 1–14 日、14 格及独立主题。历史日历沿用原配置。 |
| T22 重复开礼 | 通过 | 首次时间稳定，统计计数为 1。 |
| T23 数据库失败 | 通过 | 注入事务失败后无部分日历、礼物、赠送配额或统计残留。 |
| T24 版本回滚及数据恢复 | 本地恢复和云端应用回滚通过 | 云端 D6 和当前版本通过共享 D1 读写验证。远程 SQL 导出恢复到隔离本地库并检查外键和数据。远程 D1 Time Travel 恢复须单独确认。 |
| T25 私人、错误和未知页广告 | 通过，供应商模拟 | 浏览器观察管理、恢复、用户日历和未知路由无广告脚本或请求。 |
| T26 广告开关、审核及 staging | 通过 | API 要求生产环境、审核、CMP 和白名单。开发配置和远程 staging 均保持广告关闭，staging 的 `/ads.txt` 实测返回 404。 |
| T27 拒绝、撤回及地区同意 | 通过，供应商模拟 | 缺少地区同意、拒绝、撤回、全局隐私控制均暂停广告，发送字段限定公开标识。 |
| T28 广告失败与布局 | 通过，供应商模拟 | 广告加载失败后，移动端教程、创建和隐私设置仍可用。 |
| T29 依赖及网络审计 | 通过 | 生产依赖及锁文件未发现外部 AI 或支付 SDK。验收脚本阻断第三方流量，厂商集成套件显式拦截测试端点。 |
| T30 同域第二节日 | 通过 | Worker 验证独立 SEO 路径、活动归属及主题隔离。广告由当前站点的路由白名单和审批状态决定。 |
| T31 免费礼盒目录 | 通过 | 10 种包装可选，默认免费，赠送和拆礼按配置渲染。 |
| T32 动画与无障碍 | 通过 | 5 种动画可播放并可用键盘跳过，减少动态效果时直接显示内容。 |
| T33 主题目录与切换 | 通过 | 新年 3 套主题，主题切换后原有礼物及到期时间保持。 |
| T34 拆礼权限 | 通过 | 服务端先校验时间和主人会话，随后由前端播放对应动画。 |
| T35 本地分享海报 | 通过 | E2E 下载 SVG，内容限定公开字段，恢复令牌和匿名留言不进入文件。 |
| T36 免费模式权益 | 通过 | FREE 和 ADS_ONLY 无真实结账、积分、会员限制或广告解锁流程。 |
| T37 配置边界 | 通过 | 未配置的礼盒、另一站点主题及活动被拒绝，已配置项目可用。 |
| T38 保留及删除 | 本地通过，云端待验 | 隔离 D1 预览和执行一致，重复执行为 0，主动删除可用。365 天为演练参数，正式保留、云备份到期和调度待确认。 |
| T39 默认模式 | 通过 | 默认 ADS_ONLY、已上线功能免费，广告无审批时保持关闭。 |
| T40 FREE 模式 | 通过 | 切为 FREE 关闭广告与支付，并成功创建、管理和赠送。 |
| T41 收费模式生产门槛 | 通过，生产策略模拟 | 生产逻辑拒绝未就绪的 PAID_ONLY 和 HYBRID，保留现有策略。 |
| T42 四模式策略 | 通过 | 测试免费模式覆盖生效价并保留原价，模拟收费按服务端策略判定。 |
| T43 站点及节日覆盖 | 通过 | 站点隔离，节日配置不能越过站点禁用开关。 |
| T44 服务端权益 | 通过 | 篡改价格、功能键或跨站资源均不能取得权益。新赠送独立检查礼盒和关联动画。 |
| T45 并发配置与回滚 | 通过 | 并发更新只能成功一次，版本冲突拒绝，审计回滚后新请求读取当前策略。 |
| T46 历史权益 | 通过 | 免费转为模拟收费或禁用动画后，既有日历和礼物仍可按原效果打开和管理。 |
| T47 支付禁用 | 通过 | 一期支付适配器返回 PAYMENT_DISABLED，生产不接受模拟权益，依赖无支付 SDK。 |
| T48 降级及隐私 | 通过，供应商模拟 | 配置损坏回退安全权益，私人路由无广告，广告加载失败时核心操作可用。 |

可复核测试位于 [API](../tests/calendar-api.test.ts)、[日历引擎](../tests/calendar-engine.test.ts)、[数据库](../tests/database.test.ts)、[浏览器业务](../tests/e2e/pages.spec.ts)、[Worker](../tests/e2e/worker.spec.ts)、[SEO 与分享](../tests/e2e/publication.spec.ts)、[同意管理](../tests/e2e/consent.spec.ts)及 [Turnstile](../tests/e2e/turnstile.spec.ts)。

## 远程 staging 发布与回滚

### workers.dev 入口与剩余验收

负责人选择 Cloudflare 自带的 [workers.dev 测试入口](https://festival-web-staging.bingkun-zhao.workers.dev)。Cloudflare Access 在该账号尚未启用，使用 staging 专用 Worker 入口，在任何页面、API 或静态资源之前校验 HTTPS 临时口令。Cloudflare 仅存口令校验哈希。登录资料保存在本机忽略目录 `.wrangler/staging/web-credentials.json`，文件权限为 0600。API Worker 的公开地址和两套公开预览保持关闭。 [Cloudflare Basic Auth 示例](https://developers.cloudflare.com/workers/examples/basic-auth/) · [workers.dev 访问控制](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

- Web 当前版本 `0f5c6a54-8813-47ee-891c-18dbd23a73e9`，启动 99 ms。API 当前版本 `2cd22b49-a821-4bd6-bc92-0c109b321856`，启动 50 ms。
- D1 登记该测试域名为该站主域，导入一期 New Year 2027 配置，广告关闭。云端 D1 SQL 导出大小 15,635 字节，在本地 SQLite 验证了主域、活动日期和外键。
- 口令逻辑通过 Vitest 和本地 workerd HTTPS 验证。匿名页面、健康 API、静态分享图均返回 401，合成凭证下均返回 200。完整回归为 Vitest 44 项和 Playwright 20 项，构建、类型和 lint 均通过。
- Cloudflare API 确认 Web workers.dev 已开启，API workers.dev 和两套预览关闭。12 月 4 日本机直连和指定解析的 HTTPS 均出现 TLS 重置或超时。12 月 5 日通过本机代理恢复连接，后续验收见下节。

网络可达后运行 `pnpm smoke:staging` 再运行 `pnpm load:staging`。脚本只访问已配置且受口令保护的专用 staging 域名。版本回滚须使用同样配置了口令入口的可用版本。无域名的初始 Web 版本仅可用于关闭入口后的初始状态复原。

### 2026-12-05 云端功能、回滚与负载

本机通过系统代理接通 HTTPS。公网匿名请求实测返回 401，口令登录通过。测试覆盖静态资源、noindex、默认广告关闭、创建、公开分享、送礼、举报和提前拆礼返回 403。用合成日历的单个格子验证到期拆礼、重复拆礼和恢复链接。首发活动日期保持原配置。

两套 Worker 把 staging 流量切到 D6（`5304420`，附同样的 staging 口令入口）。D6 读取和更新原有测试日历。通过真实 `wrangler rollback` 先恢复 Web，再恢复 API，当前版本均回到先前记录的 100% 流量目标。重新验证了 D6 写入、拆礼记录和恢复能力。导出 21,472 字节的远程 D1 SQL，在本地 SQLite 中检查了 8 格、已打开礼物、有效恢复凭证和外键。远程 D1 保持当前状态。

回读两套 Worker 时确认日志总开关关闭。自动审批拒绝启用，理由是当前缺少额外日志设置的授权，并可能增加留存和成本。调用量和运行错误通过现有的 Workers Analytics 只读检查。

首次测试在本机通过代理访问 Cloudflare，探测请求的 Cloudflare 边缘为 SJC。50 个虚拟访客运行 300 秒，共 3,000 次请求，1,469 次未收到 HTTP 响应，非预期错误率 49.0%。核心 API p95 为 10,002 ms。5 次按计划提前拆礼均返回 403。Cloudflare Workers Analytics 在北京时间 08:16:10–08:22:20 的窗口中记录 1,788 次成功调用和 0 次运行错误。此窗口也包括同期的功能验证访问。 [Cloudflare Workers 指标定义](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

HTTP/2 对照在同一代理下向健康接口发起 5 次串行和 50 次并行请求，均返回 200。使用 HTTP/2 复用重跑 10 秒业务负载，100 次请求无非预期错误，核心 API p95 为 1,277 ms。

完整复测为 50 个虚拟访客持续 300 秒，3,000 次请求，无非预期错误及传输失败，全量 p95 为 1,787 ms。核心 API 2,502 次请求，p95 为 1,522 ms。错误率达到低于 1% 的目标，端到端时延高于 800 ms 的目标。下次验收需在更稳定且代表目标访问地域的网络按相同负载复测，并继续单独审批生产发布。

SJC 同连接串行对照的 8 次口令拦截中位数为 202 ms，8 次认证后的 D1 健康检查中位数为 251 ms。各做两轮 50 并发，口令拦截的 p95 为 232–732 ms，健康检查为 337–421 ms。低开销的健康检查和完整混合负载表现不同，复测应保留按端点采样。演练后已清理本次合成日历，备份留在本机权限受限的忽略目录。

### 2026-12-05 慢接口定位与优化

选取同一合成日历，经同一代理使用 HTTP/2 复用。每条单独路径测两轮 50 并发，正式负载相同的读取组合测六轮 50 并发。共 900 个采样，全部得到预期状态。

| 路径 | 单路 p95 | 混合 p95 |
| --- | ---: | ---: |
| 口令拦截 | 536 ms | — |
| D1 健康检查 | 598 ms | — |
| 日历格 | 598 ms | 944 ms |
| 日历详情 | 956 ms | 1,081 ms |
| 站点配置 | 2,042 ms | 1,501 ms |
| 公开日历 HTML | 6,326 ms | 1,921 ms |

优化将站点配置从每次最多 9 次 D1 调用降为 3 次，公开日历详情从 5 次降为 2 次，日历格从 3 次降为 2 次。这些计数包含原有的站点校验。变更复用 D1 batch 和同站点关联，覆盖历史日历、暂停或禁用状态、缺少格子的旧记录、礼物隐私和商业配置边界。 [D1 batch 文档](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)

lint、类型检查、构建、Vitest 46 项、Playwright 20 项和 Wrangler 打包预检通过。本地 workerd 和隔离 D1 完成 50 并发、5 分钟的复验，3,001 次请求无非预期错误，核心 API p95 为 163 ms。最初的远程操作因自动审核无法确认授权范围而被拦截，当时 staging API 仍运行版本 `2cd22b49-a821-4bd6-bc92-0c109b321856`。

### 2026-12-05 优化版云端复测

负责人明确授权本次 staging 部署和复测后，部署提交 `8baa5d9`，只读确认 staging API 版本 `b2a8893b-9455-4c20-a537-8e9659317428` 承接 100% 流量。复测用现有 Web Worker、口令保护入口和同一隔离 D1。50 个虚拟访客持续 300 秒，最高同时在途 50 次。3,000 次请求均符合预期，传输失败为 0。核心 API p95 为 1,468 ms，高于 800 ms 门槛。

| 端到端 p95 | 优化前完整复测 | 优化后完整复测 |
| --- | ---: | ---: |
| 日历格 | 1,420 ms | 876 ms |
| 日历详情 | 1,533 ms | 985 ms |
| 站点配置 | 1,682 ms | 1,751 ms |
| 公开日历 HTML | 2,025 ms | 1,760 ms |
| 核心 API 汇总 | 1,522 ms | 1,468 ms |
| 全量 | 1,787 ms | 1,583 ms |

这两轮复测使用本机代理和 HTTP/2 连接复用。日历读取两条路径有所改善，站点配置仍是核心读接口中 p95 最高的一项。后续单独分解站点配置的链路与服务端时间，使用能代表目标用户地域的稳定连接复验。压测创建的合成日历已清理。

北京时间 11:02:56–11:08:11 的 Cloudflare 指标窗口内，Web 记录 3,501 次成功调用，API 记录 950 次成功和 2,044 次 `clientDisconnected` 调用，两套 Worker 的运行错误计数均为 0。测试客户侧的 3,000 次请求均收到预期响应。需按内外请求分别核对服务绑定的调用和响应生命周期。 [Cloudflare Worker 调用状态定义](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

### 2026-12-05 站点配置与压测连接数对照

沿用优化后的 staging 版本和本机代理。SJC 边缘的串行请求中，站点配置正常返回 5,035 字节，耗时 303–439 ms，健康检查正常返回 31 字节，耗时 216–429 ms。现有响应未提供 `Server-Timing`。隔离 D1 最近 24 小时高频查询的诊断结果中，站点校验、节日、主题和商业配置的平均 SQL 执行时间均低于 0.3 ms。该指标只覆盖 SQL 执行，不能用于估算 Worker 到 D1 的完整往返。 [Cloudflare D1 诊断指标](https://developers.cloudflare.com/d1/observability/metrics-analytics/)

对每条路由各做两轮单连接和两轮五连接探测，每轮 50 次同时发起，五连接时每条承载 10 次。400 次均返回 200，边缘位置均为 SJC。

| 路径 | 单连接 p95 | 五连接 p95 |
| --- | ---: | ---: |
| 健康检查 | 294–610 ms | 407–412 ms |
| 站点配置 | 1,726–2,147 ms | 817–879 ms |

压测工具增加 `pnpm load:staging --connections 5`。每个虚拟访客在整个测试中复用分配到的连接。默认仍为单连接，便于复现历史结果。两种模式使用相同的业务比例、每轮请求节奏、完整响应体读取、合成数据和验收门槛。

完整复测沿用 staging API `b2a8893b-9455-4c20-a537-8e9659317428` 和同一 Web Worker。北京时间 13:33:50 左右开始，实际用时 300.4 秒。50 个虚拟访客、最高同时在途 50 次，共 3,011 次请求，非预期错误和传输失败均为 0。核心 API 汇总 p95 为 **703 ms**，达到一期低于 800 ms 的目标。提前拆礼的 5 次请求按预期返回 403。本次合成日历已清理。

| 端到端 p95 | 优化版，单连接 | 同一版本，五连接 |
| --- | ---: | ---: |
| 日历格 | 876 ms | 596 ms |
| 日历详情 | 985 ms | 607 ms |
| 站点配置 | 1,751 ms | 847 ms |
| 公开日历 HTML | 1,760 ms | 900 ms |
| 核心 API 汇总 | 1,468 ms | **703 ms** |
| 全量 | 1,583 ms | 735 ms |

Cloudflare Workers Analytics 对应窗口（北京时间 13:33:45–13:38:54）的 Web 和 API 运行错误均为 0。Web 记录 3,549 次成功调用；API 记录 1,147 次成功调用、1,877 次 `clientDisconnected`，外部负载没有传输失败。Web/API 的运行时 wall time p95 约为 349/335 ms，此前单连接窗口约为 319/320 ms。这些是按 Worker 聚合的运行时间。相同版本、相同代理下的对照显示连接分配显著影响客户端时延。验收结论适用于本次测试网络和核心 API 汇总口径。站点配置单项仍为 847 ms，生产地域访问时延和真实用户 INP 留待实测。 [Cloudflare Worker 指标](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

### 2026-12-04 实际资源与验收状态

负责人已授权 staging。Wrangler 在已登录账号下证实同名资源不存在，随后创建独立资源。两套实际绑定配置保存在本机忽略目录 `.wrangler/staging/`，仓库中的配置样板继续保留占位值。

| 项目 | 已验证结果 |
| --- | --- |
| D1 | `festival-staging`，UUID `b33e3292-cf29-4b47-b5db-37be182be66a`，区域 WNAM。四份迁移均已应用，外键检查为零错误，站点与日历表为空。 |
| API Worker | `festival-api-staging`，初始版本 `76c014a9-1e6e-41b7-be00-a9ea5b1e5895`。绑定隔离 D1，已核对 staging 专用限流密钥存在。解压大小 1,332.72 KiB，启动 52 ms。 |
| Web Worker | `festival-web-staging`，初始版本 `24577555-2590-4a97-a23c-e0f6c5995f89`。绑定私有 API，Cloudflare 接收 35 个独立静态资产。解压大小 5,715.89 KiB，启动 222 ms。 |
| 入口与备份 | 两套 Worker 的公开预览和 workers.dev 关闭，无已绑定的域名。初始化前的 D1 Time Travel 书签在本机忽略目录。 |

两套脚本的解压大小均通过 Cloudflare 的现行限制。这些版本是绑定测试域名前的初始记录。 [Workers 平台限制](https://developers.cloudflare.com/workers/platform/limits/) · [Worker 自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

### 待确认的资源

| 项目 | 需提供或核对 |
| --- | --- |
| 授权范围 | 已获本项目 staging 授权。生产部署与任何付费服务另行确认。 |
| Worker | 两套 staging Worker 已在同一账号创建，已记录初始版本。 |
| D1 | 已创建独立数据库并完成迁移。仓库样板中的全零 UUID 是占位值。 |
| 域名 | 用户已选 `workers.dev`，Web 和 D1 的域名一致。本机 HTTPS 连通性待恢复。 |
| 凭证 | Cloudflare 操作凭证和 staging 专用 `RATE_LIMIT_HMAC_KEY` 由本机受控环境或 Cloudflare 管理。 |

### 执行顺序

1. 取得远程 staging 授权和资源标识。确认两套 Worker、隔离的 D1、账号、域名和访问控制。登记与 `SITE_HOSTS` 一致的有效域名映射。通过 Wrangler 管理 staging 专用 `RATE_LIMIT_HMAC_KEY`。确认私有 API 没有公开路由，两套 Worker 的公开预览均关闭。广告和 GA4 保持关闭，Turnstile 按验收目标独立开启。
2. 记录两套 Worker 的当前版本、D1 迁移版本和远程备份位置或 Time Travel 书签。查阅本次与前一 Worker 都能使用的向前兼容 schema。仅对已授权的 staging D1 审阅 `wrangler d1 migrations list DB --remote --config apps/api/wrangler.staging.jsonc`，再以相同参数执行 `migrations apply`。初始化未配置的 staging D1 时，先运行 `pnpm db:seed:staging:sql <已确认的 staging 主机名> > <本地 SQL 文件>`。生成的 SQL 只包含首发站点、域名、活动、主题和默认商业配置。在核对当前记录、目标和内容后，通过 `pnpm exec wrangler d1 execute DB --remote --config apps/api/wrangler.staging.jsonc --file <审阅后的 SQL 文件>` 导入。远程 D1 导出和 Time Travel 恢复分别按 Cloudflare 的命令与流程操作。 [D1 Wrangler 命令](https://developers.cloudflare.com/d1/wrangler-commands/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
3. 运行 `pnpm build` 后检查 `pnpm deploy:staging --dry-run` 的打包结果。核对 Workers 免费计划的现行限制，包括 64 MiB 解压后的脚本大小限制，记录打包工具报告的大小。取得发布授权并完成预检后执行 `pnpm deploy:staging --apply`，依次部署 API 与 Web。脚本验证隔离配置、绑定、已应用的迁移和域名映射。 [Workers 平台限制](https://developers.cloudflare.com/workers/platform/limits/)
4. 验证域名校验、创建与会话、公开链接及 noindex、送礼和解锁、恢复、举报、隐私与 SEO；重跑 T01–T48 中仍待远程验证的项目。记录运行地域、数据量、时延、异常率和供应商兼容性。正式域名、联系邮箱、GA4、Google CMP、Search Console、保留策略与正式调度按负责人提供的资料及批准安排。
5. 需要回滚时，先停止发布，记录失败时间和故障范围。按发布的逆序，使用 `pnpm exec wrangler rollback <VERSION_ID> --config <相应 staging Wrangler 配置>` 回退 Web，再回退 API。核对健康接口、现有日历、写入与拆礼统计。Worker 版本回滚保留 D1 的当前数据和迁移，需要单独评估数据库恢复。 [Cloudflare Worker 回滚](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
6. 库恢复先在隔离演练中核对数据范围、外键及统计差异。远程 Time Travel 恢复会改变整个目标 D1 的状态，执行前由负责人确认目标、恢复点和恢复点之后的写入影响。Cloudflare 免费 D1 当前保留最近 7 天的 Time Travel，项目正式备份保留期限仍待确认。 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

D7 本地验收时，实际 `pnpm deploy:staging` 调用被自动审批拦截，审核指出当时仅授权本地验收。后续用无网络替身验证了预检与部署顺序。取得远程授权后，真实 dry-run 和无域名的初始部署均通过，下一次发布仍须核对真实域名映射和 D1 初始数据。
