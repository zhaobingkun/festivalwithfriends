# Festival With Friends

面向海外用户的节日日历和祝福网站。首期英文新年站，Valentine 配置用于复用验收。

- [项目说明](AGENTS.md)
- [V1.3 开发基线](docs/Festival_With_Friends_Development_Spec.md)
- [D1–D7 实施计划](docs/IMPLEMENTATION_PLAN.md)
- [开发进度与沟通记录](docs/PROGRESS.md)
- [D7 验收与发布手册](docs/D7_ACCEPTANCE.md)
- [项目经验](memory.md)

## 本地初始化

项目使用 Node.js 24.23.0 LTS 和 pnpm 11.25.0。当前 Mac 已安装仓库专用工具，从仓库根目录启用。

```sh
export PATH="$PWD/.local-tools/node-v24.23.0-darwin-arm64/bin:$PATH"
export COREPACK_HOME="$PWD/.local-tools/corepack"
pnpm install --frozen-lockfile
```

其他机器可用 nvm 安装 `.nvmrc` 标记的 Node 版本，再用 `corepack enable pnpm` 和 `corepack install` 启用项目固定的 pnpm。

各环境变量以 `.env.example` 为开发参考。云端密钥由 Wrangler 或 CI 注入。

## 本地运行

```sh
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

在 `http://localhost:8787` 打开站点。通过 `/api/v1/_health` 验证 Web Worker、私有 API Worker 和本地 D1。开发主机名列在 `configs/sites/development.json`。一条 Wrangler 命令同时启动两套 Worker，只有 Web 监听 HTTP。迁移、seed 和预览共用忽略目录 `.wrangler/state`。重复 seed 保留已写入的配置版本。

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm db:migrate:local
pnpm db:seed:local
pnpm test:e2e
```

`pnpm test` 使用独立、内存中的 D1。E2E 使用已构建的 OpenNext Worker，自动启动隔离的本地 D1 并应用迁移及 seed。首次浏览器测试可执行 `pnpm exec playwright install chromium`，或设置 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 使用已有的 Chromium。说明见 [D1 验证记录](docs/PROGRESS.md)。

两套 `wrangler.staging.jsonc` 与 `wrangler.production.jsonc` 分别为 staging 和生产配置样板。远程验收或发布前补录已获授权的域名、数据库绑定与凭证。当前本地配置和 CI 仅运行本地 Workers 与 D1。

生产发布使用 `pnpm db:seed:production:sql <正式主机名>` 生成免费首发初始化 SQL，通过 `pnpm deploy:production --dry-run` 做本地预检与打包，获得授权并在云端完成资源与迁移准备后使用 `pnpm deploy:production --apply` 依次部署 API 与 Web。API Worker 的 `scheduled()` 处理每日 UTC 03:00 Cron 清理，受 `CLEANUP_MODE`（`off` / `dry-run` / `apply`）与 `CLEANUP_RETENTION_DAYS`（默认 `365`）控制。

## D2 API 与本地运营命令

本地 seed 后，`GET /api/v1/site/config` 提供活动、主题、商业模式和公开功能策略。创建请求发送 `festivalId`、`themeId`、昵称、IANA 时区和匿名开关。写接口要求同源 `Origin`。创建成功时保存首次返回的恢复链接。幂等重试通过已有管理会话返回日历入口，恢复链接通过轮换重新签发。创建成功的共享链接公开可读，描述和管理信息需要对应日历的会话。

```sh
pnpm commercial:local read --kind mode --site new-year
pnpm commercial:local read --kind feature --site new-year --feature theme.midnight-gold
```

本地运营命令还支持 `validate`、`update`、`rollback`，可用 `--festival <public-festival-id>` 选定活动范围。更新提交 `--file <policy.json>`、`--version <当前版本>`、`--actor <操作者>`。回滚提交 `--audit <变更编号>`、当前版本和操作者。冲突返回 `CONFIG_CONFLICT`，每次成功变更原子写入审计。运营命令通过本机文件和 shell 权限保护，使用本地 D1。模拟付费仅供本地测试，首期支付适配器始终返回 `PAYMENT_DISABLED`。


## D3 页面与素材

本地首页、`/create`、`/themes` 和 `/c/[slug]` 已对接 D1。创建成功页分别提供公开链接和私有恢复链接。已创建日历还可通过 `/manage/[slug]` 查看主人信息并轮换恢复链接。恢复页会从地址栏移除恢复令牌片段，再经同源流程提交。

D3 包含 3 套主题和 10 种礼盒预览。活动版本 2 引用这些资源。所有 WebP 及站点图标为本项目原创，由 `scripts/generate-festival-art.py` 使用 Pillow 本地渲染，产物签入仓库。素材生成脚本仅用于创作和复现，常规构建及运行直接读取静态产物。

## D4 送礼、拆礼与举报

从公开日历的空格进入送礼页，选择包装、祝福和署名方式。写作提示来自 `configs/gifts/wishes.en.json`。礼盒的素材与动画跟随创建时的节日版本。赠送由 D1 原子检查占格、每位访客的活动配额、暂停、截止和匿名规则。同一个幂等键与请求内容可安全重试。

主人通过 `/manage/[slug]` 打开到期祝福、编辑设置、暂停赠送、删除祝福或日历。删除礼物会释放格子，已使用的访客额度保留。公开日历可提交日历级举报，主人可在阅读祝福后提交礼物级举报。

具有本地数据与 shell 权限的操作者可以审查举报、隐藏指定礼物或驳回。对日历级举报执行 `hide` 时须提供同一本日历内的礼物 ID。对礼物级举报默认使用该举报关联的礼物。队列列表只显示基本信息，审查及处理均留审计记录。

```sh
pnpm reports:local list --site new-year
pnpm reports:local review --site new-year --report REPORT_ID --actor OPERATOR
pnpm reports:local hide --site new-year --report REPORT_ID --gift GIFT_ID --actor OPERATOR
pnpm reports:local dismiss --site new-year --report REPORT_ID --actor OPERATOR
```

## D5 分享、搜索与同意管理

创建成功页、公开日历和管理页提供原生分享、复制和社交链接。邀请海报由浏览器生成 SVG，下载前可预览。海报接口只提供日历标题、公开昵称、节日和公开日历链接。运营可用 `poster.download` 功能键配置海报权限。分享预览封面使用仓库原有的原创素材，可用 `node scripts/generate-social-card.mjs` 本地重生成。

公开内容包括节日入口、教程、FAQ、主题和信任页面。新年落地页与节日入口针对不同的阅读需求。Canonical 和 sitemap 使用 D1 中该站点的 `site_domains.is_primary` 域名。开发和 staging 的页面保留 noindex，私人及用户日历也始终 noindex。缺少联系邮箱时，联系页仍提供举报和恢复指引，待设置邮箱后纳入 sitemap。

内部统计写入 D1 的 `daily_stats`。创建、赠送、首次打开和从送礼结果引流的成功创建由服务端计数。浏览和分享只接受白名单事件，日期使用 UTC，统计表没有昵称、祝福、令牌或日历标识。

### 正式配置检查

- 经确认后登记正式主域名、联系邮箱和站点配置。每个站点可在 `sites.config_json` 配置 `contactEmail`、`googleSiteVerification` 及 `analytics: { enabled, measurementId }`；值缺失时对应能力关闭。
- GA4 需单独开启 API Worker 的布尔变量 `GA4_APPROVED`。先在数据流关闭增强型衡量及历史记录自动浏览计数，现场验证只在同意后的公开内容页发送白名单页面浏览。在 Search Console 用已提供的方式验证域名、提交 sitemap，再检查首页与节日落地页。
- Google AdSense 实际启用需确认账号审核、真实 publisher 与站点广告白名单。运营设置 `ADS_APPROVED` 后，`/ads.txt` 可提供该账号的记录。确认仅使用手动广告位、关闭 Auto ads 后，发布 Google Privacy & messaging 消息，启用广告用途的 Consent Mode，并验收拒绝、撤回以及适用地区的表现。完成后才设置 `ADS_CMP_READY`。广告引导脚本启动 CMP 时暂停广告请求，只有配置齐全、当前路由合格且三个广告用途均获许可才请求广告。缺失、拒绝、地区无明确信号和浏览器全局隐私控制均保持暂停。
- 开发和 staging 不加载真实广告或 GA4。浏览器内的集成测试使用隔离的本地 Worker、合成账号与拦截后的 Google 响应，覆盖拒绝、允许、撤回及服务失败。上线前需用实际配置在经授权的环境复验。

官方操作参考请见 [Google CMP API](https://developers.google.com/funding-choices/fc-api-docs)、[广告请求暂停说明](https://support.google.com/adsense/answer/9042142)、[GA4 页面浏览设置](https://developers.google.com/analytics/devguides/collection/ga4/views)及 [Search Console sitemap 指南](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)。

## D6 安全和第二节日验证

默认本地 seed 只加入新年。在独立开发状态中运行 `pnpm db:seed:local --validation`，可在新年的同一站点添加情人节演练配置。打开 `/valentine` 可查看 2027 年 2 月 1 日至 14 日的 14 个格子及独立主题。演练活动尚未注册正式内容，因此不加入 sitemap。

Turnstile 默认关闭。需要启用时，在 API Worker 配置布尔开关 `TURNSTILE_ENABLED`、该环境的 `TURNSTILE_SITE_KEY` 和秘密绑定 `TURNSTILE_SECRET_KEY`，在 Cloudflare 注册该环境的确切主机。开启后创建与赠送均验证主机、操作及令牌，D1 将单次令牌哈希与成功写入原子提交。验证失败返回 403，供应商超时或不可用返回可重试的 503。查看、解锁、恢复和管理无需访问验证服务。自动化测试使用模拟响应及本地浏览器替身，不需要真实凭证。 [Cloudflare 验证说明](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)

Web Worker 为 HTML 生成逐请求的 CSP nonce。敏感页面禁用第三方统计和广告，恢复页关闭 referrer，私密数据与非缓存 HTML 使用 `private, no-store`。API 写入检验精确的 Origin，并拒绝浏览器明确标识的跨源写入。日志错误仅输出请求编号、状态码和耗时。第三方实际脚本与 CSP 的兼容性随正式接入按已批准的环境验证。

本地清理默认只预览。演练保留期按活动结束后 365 天计算，幂等记录按 24 小时过期，过期会话和限流记录独立清理。执行仅支持显式指定的隔离本地 D1 目录。先预览候选数量，再决定是否对该隔离副本执行。正式保留和每日调度由负责人在发布前确认。

```sh
pnpm cleanup:local --site new-year
pnpm cleanup:local --site new-year --state-dir /path/to/isolated/local-d1
pnpm cleanup:local --site new-year --state-dir /path/to/isolated/local-d1 --apply
```

## D7 本地发布演练

在仓库根目录构建，分别执行负载和移动性能测试。两项测试均自动创建并清理隔离的本地 D1，性能测试使用与 E2E 相同的 Chromium 安装方式。

```sh
pnpm build
pnpm load:local
pnpm perf:local
pnpm rollback:local --previous-dir /path/to/built/d6-checkout
pnpm smoke:launch:local
```

版本回滚需要在另一个目录构建前一 Git 版本。脚本验证从当前版本切回前一版本、重新前进，以及将回滚前的备份导入全新的本地 D1。新赠送同时校验礼盒与关联动画的配置，历史礼物保留原有拆礼效果。具体结果、远程 staging 前置条件和回滚步骤见 [D7 验收与发布手册](docs/D7_ACCEPTANCE.md)。

`pnpm smoke:launch:local` 使用原始首发日期和全新的隔离 D1，验证初始化 SQL 可重复导入、站点隔离、创建和赠送规则。准备 staging 数据时，可用 `pnpm db:seed:staging:sql <已确认的 staging 主机名>` 生成可审阅的 SQL 文件。此命令只输出 SQL，不访问 Cloudflare。远程导入按发布手册另行授权。

`pnpm smoke:staging` 和 `pnpm load:staging` 仅访问当前项目受口令保护的 `workers.dev` 测试入口，读取本机忽略目录中的地址与凭证。前者使用合成日历和祝福验证核心流程，后者默认用 50 个虚拟访客运行 5 分钟，并在结束后清理本次压测日历。远程入口、凭证位置及当前连通性见 [D7 验收结果](docs/D7_ACCEPTANCE.md#workersdev-入口与剩余验收)。
