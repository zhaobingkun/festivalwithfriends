# 开发进度与沟通记录

## 2026-12-14 第二批免费目录外链提交、页脚回链补齐与 VibeCodingList 验过

- 继续推进第二批 6 个免费目录（全程零付费，未绕过任何访问控制或代点第三方投票）：
  1. **VibeCodingList**：**已免费提交并通过纯文字回链验证**（`https://vibecodinglist.com/projects/festival-with-friends`），实测不放外部 `<img>` 即通过 `Verify Featured badge`（`1 of 1 verified`），已解锁 **1 个工作日优先审核**、社区反馈与审核后公开页 `dofollow` 外链。
  2. **IndieLineup**：**已免费提交**（目标页 `https://indielineup.com/product/festival-with-friends/`，待平台每 ≤3 天爬虫回检，截止 2027-01-04）。
  3. **SaaSLineup**：**已免费提交**（目标页 `https://saaslineup.com/product/festival-with-friends/`，待平台每 ≤3 天爬虫回检，截止 2027-01-04）。
  4. **TheMicroSaaSDir**：**已免费提交**（目标页 `https://themicrosaasdir.com/product/festival-with-friends/`，待平台每 ≤3 天爬虫回检，截止 2027-01-04）。
  5. **Smol Launch**：已保存 Step 1 产品草稿（`festival-with-friends`），Step 2 要求账号本周给 5 个其他产品点真实 upvote 且免费队列已排至 2027-04-12（850 个排队），留待用户按需手动点赞提交。
  6. **LaunchIt**：跳过（`https://launchit.fast` 存在浏览器访问拦截，且免费排队 378 位至 2027 年 3 月）。
- **页脚纯文字回链补齐与生产发布**：
  - 在 `apps/web/app/layout.tsx` 页脚 `Featured on` 行追加 IndieLineup、SaaSLineup、TheMicroSaaSDir（`rel="noopener dofollow"`，同步补齐 TheSaaSDir 的 `dofollow` 标记）与 VibeCodingList（`rel="noopener"`），维持零外部图片与严格 CSP。
  - 验证通过：`pnpm lint`、`pnpm typecheck`、`pnpm build`、`tests/e2e/publication.spec.ts`（3/3，含 `outsideRequests === []` 与多视口零溢出）。
  - 经用户确认后执行 `scripts/deploy-production.mjs --apply` 部署生产：
    - `festival-api` 版本：`b9bc7949-ed7c-4b20-8ad7-a26c9a8af010`
    - `festival-web` 版本：`3497a87e-9593-4459-b628-9b6b52ad38cf`
  - 实测线上 `https://festivalwithfriends.com/` 原始 HTML 已包含全部 7 条纯文字回链。

## 2026-12-14 首批高 DR 免费目录外链提交、页脚回链上线与验证

- 排查用户反馈的 Ahrefs DR 仍为 0 问题：现有外链多为低质 `.xyz`/`.top` 垃圾目录（单页 800+ 导出链接），权重几乎为 0 且有垃圾外链风险；转而聚焦高 DR 免费产品目录获取干净初始权重。
- **首批 4 个高 DR 目录提交与核验（全程仅选免费方案，零付费）**：
  1. **Twelve Tools (DR 85)**：**验证通过并正式上线**（`https://twelve.tools/festivalwithfriends`，`Verified`、`Productivity` 分类），通过首页/全站页脚纯文字链接 `https://twelve.tools` 一次验过。
  2. **Neeed Directory (DR 76)**：**已免费上线**（`https://neeed.directory/products/festival-with-friends`，`Freemium` / `Community`）；点击 `Verify Badge` 实测纯文字 `<a>` 未能升级为 `dofollow`（提示需完整 `<img>` 徽章片段），当前保持在线 `nofollow`。
  3. **TheSaaSDir (DR 73)**：**已提交保存**（目标页 `https://thesaasdir.com/product/festival-with-friends/`，回链截止 2027-01-04），无手动验证按钮，由平台爬虫每约 3 天自动回检并邮件通知 `support@festivalwithfriends.com`。
  4. **Fazier (DR 86)**：暂缓提交——平台免费发布页硬性要求 Ahrefs DR > 0、3 条社区评论与徽章，待本批目录把 DR 提升至 > 0 后再提交。
- **页脚回链改动与生产发布**：
  - 在 `apps/web/app/layout.tsx` 页脚新增一行纯文字 `Featured on` 回链（零外部图片、零额外客户端 JS，不放宽 CSP、保持 PageSpeed 100/100）。
  - 验证通过：`pnpm lint`、`pnpm typecheck`、`pnpm build`、`tests/e2e/publication.spec.ts`（3/3，含 `outsideRequests === []` 与 320/390/1440 宽度零横向滚动）。
  - 经用户确认后执行 `scripts/deploy-production.mjs --apply` 部署生产：
    - `festival-api` 版本：`faad0348-b9cb-4263-b29b-2ed31277950c`
    - `festival-web` 版本：`86f29b87-6dc6-4e36-bee7-5abe3477bf9e`
  - 线上实测 `https://festivalwithfriends.com/` 原始 HTML 已包含全部 3 条页脚回链。

## 2026-12-09 提交站点至 Bing Webmaster Tools

- 用户从 Google Search Console 导入 `https://festivalwithfriends.com/` 后，已在 Bing Webmaster Tools 完成 Sitemap 与核心公开页提交：
  - **Sitemap**：提交 `https://festivalwithfriends.com/sitemap.xml`，首次抓取即返回 **`Success`**，发现 **10** 个 URL，**0** 错误、**0** 警告。
  - **URL Submission**：批量提交全部 **10 / 10** 个规范公开索引页（`/`、`/new-year`、`/new-year-countdown-calendar`、`/themes`、`/how-it-works`、`/faq`、`/about`、`/contact`、`/privacy`、`/terms`，未提交任何私密路由），均显示提交成功。

## 2026-12-08 升级一键分享体验并同步上线新版无 127.0.0.1 操作视频

- **重录干净版操作视频**：用户指出原版操作视频中出现本地 `127.0.0.1` 地址；升级 `scripts/record-guide-video.mjs` 在网络响应层拦截重写 `/create` Server Action、`/api/v1/calendars/*/poster` 海报数据与 `/manage/*` 页面中的本地地址，重录 27.5 秒 1280×720 MP4（1,682 KiB）与封面/字幕并抽帧确认全片及邀请海报 SVG 全部显示 `https://festivalwithfriends.com`。
- **一键分享体验升级（`apps/web/components/share-tools.tsx`、`apps/web/components/copy-field.tsx`、`apps/web/app/site.css`）**：
  - 将高频发送入口直接外露在分享输入框下方：**WhatsApp**、**Text / SMS**（`sms:?&body=`）、**Email**（`mailto:?subject=&body=`）与 **Copy invite message**（一键复制带自然英文邀请语的完整话术）。
  - 所有聊天、短信、邮件与系统原生 `navigator.share` 均自动预填自然邀请语 + 公开日历链接（绝不含私密备注或恢复链接），Telegram / X / Facebook 与邀请海报继续保留在 `More ways to share` 折叠区。
- **验证与正式发布**：`pnpm lint`、`pnpm typecheck`、`pnpm build` 及 `tests/e2e/publication.spec.ts`（3/3，含 `mailto:`、`sms:`、预填邀请语与 320px 零横向滚动校验）全部通过；经用户确认后执行 `scripts/deploy-production.mjs --apply` 正式上线：
  - `festival-api` 版本：`590010d0-229a-4a67-866f-e59c8932d93b`
  - `festival-web` 版本：`e7495eb5-b330-424c-85a7-403a3b509bb7`（同步上传新版 `/video/how-it-works.mp4`、封面图与 `.vtt` 字幕）

## 2026-12-08 Waffo Pancake 商业资质过审与首批 3 套高级主题正式上线生产

- Waffo Pancake 独立店铺 `Festival With Friends`（`STO_5X0W6lozgvvtloLfHElKHh`，`festival-with-friends-n8u7dtcv`）商业资质审核通过（5/5 支付方式已开通：Visa/Mastercard、Apple Pay、Google Pay、微信支付、支付宝）。
- 经用户明确确认首批 3 套高级新年主题统一定价 **\$2.99 USD** 并授权正式发布，完成全套生产上线（保留原有 3 套基础主题及全部 10 种礼盒、5 种动画、海报共 19 项核心功能免费，广告保持关闭）：
  1. **Waffo Pancake Live Mode 配置**：
     - 创建 3 个正式一次性商品（`US$2.99`，销售中）：
       - **Aurora Frost Theme**：`PROD_3PP0gOHkyvLxQzzaHgqQjS`
       - **Crimson Lantern Theme**：`PROD_15pyHb5MxcLfIVbS3tOJHZ`
       - **Champagne Velvet Theme**：`PROD_5xsZaIpOXXqDvsz1DXVDGF`
     - 注册生产 Webhook `67c81e1e-a700-4740-9f1c-542d0dc93d17`（`https://festivalwithfriends.com/api/v1/payments/webhook`，RAW，21/21 事件）。
     - 创建专属生产密钥 `live_festival_with_friends`（未触碰既有项目密钥），核验 `https://api.waffo.ai` Live `prodEnabled: true` 与 3 个商品均匹配后，将 `WAFFO_MERCHANT_PRIVATE_KEY` 与 `WAFFO_WEBHOOK_PUBLIC_KEY` 直接写入 `festival-api` Wrangler Secrets，并备份至本机忽略权限 `0600` 的 `.wrangler/production/waffo-live.env`。
  2. **生产 D1 `festival-prod` 更新**：
     - 导入 3 套高级主题与 `new-year-2027` v3（老日历沿用 v2 快照不受影响），切换站点模式为 `PAID_ONLY`（保留 19 项免费、广告关闭），写入 3 条付费功能策略及 `audit_logs`。
     - 通过 `scripts/products-ops.mjs upsert --remote` 录入全部 3 条正式 Waffo 商品映射（均生成审计日志）。
  3. **生产双 Worker 发布**：
     - 更新 `.wrangler/production/api.json` 与 `.wrangler/production/web.json` 开启 `PAYMENTS_ENABLED: true` + `WAFFO_MODE: "live"`，经 `scripts/deploy-production.mjs --apply` 全部门禁预检通过后发布：
       - `festival-api` 版本：`cc31ca2f-e9aa-483b-8ed9-c822ef22dfa8`（71 ms 启动）
       - `festival-web` 版本：`cc6915bf-b1a3-482c-914b-3f3d12dd06bb`（85 ms 启动）
  4. **公网生产实测 `https://festivalwithfriends.com` 全部通过（无扣款）**：
     - `/api/v1/site/config`：`monetizationMode: "PAID_ONLY"`、19 项核心免费、3 套高级主题均显示 `$2.99 USD` 付费、广告关闭。
     - `/themes`：正常呈现 3 套免费主题 + **Premium edition themes** 分区及 `$2.99` 价格徽章。
     - `POST /api/v1/payments/webhook`（无签名）返回 `401 INVALID_SIGNATURE`；未付费切换高级主题返回 `403`；创建合成冒烟日历并调 `POST /api/v1/orders` 成功签发真实 `https://pancake.waffo.ai/store/festival-with-friends-n8u7dtcv/checkout/...` Live 托管收银台 URL，随后已删除冒烟日历。

## 2026-12-08 新增首批 3 套高级新年主题与公网 Waffo Test Mode 全链路验收

- 在等待 Waffo 商业资质审核期间，按用户确认连续完成两项高价值交付（线上生产 `https://festivalwithfriends.com` 与 `festival-prod` 保持全站免费未受影响）：
  1. **首批 3 套高级新年限定主题（零图片、零额外客户端 JS，保留原 3 套为基础免费款）**：
     - 扩展 `packages/festival-config/src/index.ts` 与目录接口，为 `themeConfig` 新增可选 `style`（`classic` / `aurora` / `lantern` / `velvet`）。
     - 新增 3 套纯 CSS 氛围质感高级主题：`configs/themes/aurora-frost.json`（**Aurora Frost**，极光冰韵）、`configs/themes/crimson-lantern.json`（**Crimson Lantern**，朱红灯笼）、`configs/themes/champagne-velvet.json`（**Champagne Velvet**，香槟丝绒）；更新 `configs/festivals/new-year-2027.json` 至 `version: 3`（老日历沿用原快照，新日历自动获得 6 套主题能力）与 `scripts/seed-local.mjs`。
     - 升级 `apps/web/components/theme-cards.tsx`、`apps/web/components/calendar-board.tsx`、`apps/web/app/themes/page.tsx` 与 `apps/web/app/site.css`：在 `FREE` 模式下全部 6 套主题均可直接试用；切至 `HYBRID`/`PAID_ONLY` 后，收费主题自动归入 `/themes` 页的 **Premium edition themes** 分区并展示价格徽章与升级引导。
  2. **公网隔离 staging 环境 Waffo Test Mode 全链路真卡与退款验收**：
     - 升级 `apps/web/staging-worker.ts`（并补充 `tests/staging-worker.test.ts`）：仅在 `PAYMENTS_ENABLED=true` 时放行 `POST /api/v1/payments/webhook` 穿透 Basic Auth 直达 API RSA 验签，其余页面、资产和 API 维持 Basic Auth 保护。
     - 修复实战发现的两处细节：`packages/monetization/src/products-admin.ts` 改为自包含正则校验以原生兼容 Node 24 CLI 执行；`packages/monetization/src/waffo-runtime.ts` 补齐 Waffo 实际拒付事件名 `chargeback.filed`。
     - 对隔离 `festival-staging` D1 应用 `0004` / `0005` 迁移，注入 Test Mode Secrets，并通过 `scripts/products-ops.mjs upsert --remote` 实测录入 `Winter Silver`（`PROD_0Ksm33UDkwzLZNWAltSuIn`，\$2.99 USD，商品 ID `a4817250-db7d-4b41-beed-b80688c8955b`，审计 ID `6497517b-1cd7-4e50-ae80-e7deb6ab8cfd`）。
     - 部署隔离测试双 Worker（`festival-api-staging` `a4e03685-0d35-486d-8b78-83e04b11fa17`，`festival-web-staging` `6d62947c-5246-4437-ae73-f17bce58582a`），在 Waffo Test Mode 登记测试 Webhook `5cf21e4a-3604-4176-8ba7-14e3433aa5b5`（`https://festival-web-staging.bingkun-zhao.workers.dev/api/v1/payments/webhook`）。
     - 完成真实全链路验收：创建 `aurora-frost` 测试日历 `dYMv7nZUOT2M38dgZDg3Zg` → 调 Waffo 签发真实 Test Mode 收银台 → 用户完成测试付款 → Waffo `order.completed`（`PAY_3gHsYX0WcWWDCjQhVooiia`）**1 次投递返回 HTTP 200**，订单 `ee51e04d-2fa4-40eb-972c-dd1be4cea426`（渠道号 `ORD_7hrsTbqYeAbSLUbGuKDWD6`）自动变为 `paid` 并解锁切换 `winter-silver`（200 OK）→ Waffo Test Mode 后台发起全额退款 → `refund.succeeded`（`REF_5Q3ixbEA6QJtGIVnGyP3Kl`）**1 次投递返回 HTTP 200**，订单变为 `refunded`、保留历史公开展示、切回免费主题后再选已退款主题被拒（`403 PAYMENT_DISABLED`），最后清理测试日历。
- 回归验证：`pnpm lint`、`pnpm typecheck`、`pnpm build`、**84 / 84 Vitest**、**22 / 22 Playwright E2E（`--retries=0`）** 及 `pnpm smoke:launch:local` 全部通过。

## 2026-12-07 补齐阶段 3 付费、退款与支付隐私条款文案

- 按用户要求补齐面向 Waffo Pancake 商户商业资质审核与用户透明披露的站内合规条款（保持当前全站免费态不受影响、无新增客户端 JS）：
  1. **`/terms`（`apps/web/app/terms/page.tsx`）**：新增 `#purchases` 与 `#refunds` 区块，明确核心功能免费、可选付费项目为单次买断（无订阅/无自动续费）、结账/税费/收据由 **Waffo Pancake** 作为 Merchant of Record 处理、权益绑定对应日历及恢复链接、改价仅影响新订单，以及 14 天内可申请全额退款情形（重复扣款、未到账、技术故障及法定消费者权利）、5 个工作日内审核、退款/争议后撤销付费主题权益但保留朋友们已送出的祝福。
  2. **`/privacy`（`apps/web/app/privacy/page.tsx`）**：新增 `#payments` 区块并扩展数据保留说明，明确仅向 Waffo 发送创建结账会话所需的最小商品与价格快照（祝福正文、私密备注、会话 Cookie 与私密恢复链接绝不发送给支付商），站内不收集/不存储完整卡号，且订单收据与支付审计记录可独立于已删除日历内容按税务、防欺诈与争议合规需要保留。
  3. **`/faq`（`apps/web/app/faq/page.tsx`）**：新增 3 条覆盖一次性付费/无订阅、14 天退款流程与更换浏览器/遗失恢复链接后权益规则的问答（同步写入 `FAQPage` JSON-LD）并增加 `/terms#refunds` 链接。
  4. **`/contact`（`apps/web/app/contact/page.tsx`）**：补齐账单与退款联系说明，提示附带 Waffo 订单号与公开日历链接、切勿发送私密恢复链接，并链接至 `/terms#refunds`。
- 扩展 `tests/e2e/publication.spec.ts` 校验上述条款关键字与 `/terms#refunds` 站内互链。`pnpm lint`、`pnpm typecheck`、`pnpm build` 与 `tests/e2e/publication.spec.ts` 全部通过。
- 经用户确认后执行生产发布（保持全站 `FREE` 模式、`PAYMENTS_ENABLED` 关闭）：
  - 对生产 D1 `festival-prod`（`3bcbcf83-5806-4f76-bd17-f26e908adfc8`）应用前向兼容迁移 `0005_waffo_payments.sql`（7.18 ms）。
  - 通过 `scripts/deploy-production.mjs --apply` 完成预检与发布：`festival-api` 版本 `7ed69110-0309-4039-8dc6-ee06ee492be7`（49 ms 启动），`festival-web` 版本 `803a0911-b9fb-4b13-a83a-f391b1f8b13a`（137 ms 启动）。
  - 公网实测 `https://festivalwithfriends.com` 通过：`/terms`（`#purchases` / `#refunds` / Waffo Pancake / 14 天 / 5 个工作日）、`/privacy`（`#payments` / 最小化共享 / 不存卡号）、`/faq`（含 `FAQPage` JSON-LD 与 `/terms#refunds`）、`/contact` 均返回 200 并呈现完整条款；19 项功能全部免费可用，`POST /api/v1/orders` 与 `POST /api/v1/payments/webhook` 保持 404。
- **Waffo Pancake 独立店铺验证与审核提交**：已在 `Festival With Friends` 店铺（`STO_5X0W6lozgvvtloLfHElKHh`）完成客服邮箱 `support@festivalwithfriends.com` 与官网域名 `https://festivalwithfriends.com` 双验证绑定，填妥商业资质资料（`软件 / SaaS`、产品与退款/隐私条款说明），并由用户本人确认费率（3.9% + \$0.50）与 5 项合规声明后完成商业资质提交，等待 Waffo 审核结果。

## 2026-12-07 Waffo Pancake Test Mode 真实沙箱建店与签名结账联调（阶段 2）

- 经用户登录 Waffo Pancake 控制台并确认，在商户账号 `MER_2tFm1FztgFa4UiZVt2QFUB` 下为 **Festival With Friends** 新建了独立隔离店铺，避免与既有线上项目 `AI SVG & GIF Generator` 混用账单、商品与 Webhook：
  - **独立测试店铺**：`Festival With Friends`（Store ID `STO_5X0W6lozgvvtloLfHElKHh`，Slug `festival-with-friends-n8u7dtcv`，`prodEnabled: false`，未提交生产商业资质审核）。
  - **测试一次性商品**：`Winter Silver Theme`（Product ID `PROD_0Ksm33UDkwzLZNWAltSuIn`，\$2.99 USD，Active）。
  - **测试模式密钥**：新建托管测试密钥 `test_festival_with_friends`，与新店铺 Test Mode Webhook 公钥及店铺/商品标识一并写入本机 Git 忽略的 `.wrangler/waffo-test.env`（权限 `0600`，私钥未输出至日志或文档）。
- 真实 `https://api.waffo.ai` 联调验证通过：
  - 使用 Web Crypto 版 `signWaffoMerchantRequest` 发起签名 GraphQL 查询 `store(id: "STO_5X0W6lozgvvtloLfHElKHh")` 返回 HTTP 200，确认 `prodEnabled: false`、商品 ID 与 \$2.99 USD 标价完全匹配。
  - 使用运行时函数 `createWaffoCheckoutSession` 真实调用 `POST /v1/actions/checkout/create-session` 成功创建 Test Mode 结账会话（订单 UUID `5acff980-2e00-49a7-80a9-ac4927630b26`，会话 `cs_71b68ea0-fb60-0396-3cdf-65ef7754ebb9`），返回的 `https://pancake.waffo.ai/store/festival-with-friends-n8u7dtcv/checkout/...` 一次性通过托管域名白名单校验。
- 顺手增强 `packages/monetization/src/waffo-runtime.ts` 的 `pemToDer`，兼容 Waffo 控制台直接复制的纯 Base64 SPKI 公钥（无需手动补齐 `BEGIN/END PUBLIC KEY` 头尾），并补充单测。
- 下一步（如需在 staging/线上验证真实 Webhook 自动到账并上线小批量付费项目）：
  1. 部署测试环境（或确认公网 Webhook 接收地址）并在新店铺 Test Mode `设置 -> Webhooks` 中登记 `POST /api/v1/payments/webhook`，用测试卡完成一次支付验收自动解锁与退款撤销。
  2. 阶段 3：更新 `/terms`、`/privacy`、`/faq` 中的付费/退款/恢复凭证丢失规则，确定首批小批量付费主题列表与定价，再为 `STO_5X0W6lozgvvtloLfHElKHh` 提交商业资质审核并在明确授权后开启生产支付。

## 2026-12-07 Waffo Pancake 运行时支付接入与小批量商品运营（阶段 1）

- 用户确认推进分阶段 Waffo Pancake 支付接入，目标支持后续小批量上线付费项目；当前生产站点 `https://festivalwithfriends.com` 保持全站 `FREE` 模式且默认关闭支付入口（未变更任何线上生产资源）。
- 完成阶段 1 全部代码交付：
  1. **前向兼容数据库迁移（`migrations/0005_waffo_payments.sql`）**：为 `products` 新增 `provider`（默认 `'local'`）与 `provider_product_id`；为 `orders` 新增 `provider`、`provider_order_id`（站点级部分唯一索引 `orders_provider_order`）、`checkout_session_id`、`checkout_url`、`checkout_expires_at`、`charged_minor`，兼容已有 `0004` 测试数据。
  2. **纯 Web Crypto 版 Waffo 运行时适配器（`packages/monetization/src/waffo-runtime.ts`）**：零 `node:*` 依赖、兼容 Cloudflare `workerd`（无需 `nodejs_compat`），实现商户 RSA-SHA256 请求签名、Webhook RSA-SHA256 验签与 45 分钟防重放窗口、托管收银台白名单校验、多币种小数位金额校验及 `order.completed` / `cancelled` / `refunded` / `disputed` 事件解析。
  3. **API 支付路由与安全门禁（`apps/api/src/local-payments.ts`、`apps/api/src/routes/local-payments.ts`、`apps/api/src/routes/calendars.ts`、`apps/api/src/monetization.ts`、`apps/api/src/app.ts`）**：
     - 严格环境/模式隔离：`production` 仅允许 `WAFFO_MODE="live"`，`development`/`staging` 仅允许 `WAFFO_MODE="test"`，配置缺失或错配自动回退关闭（404）。
     - `POST /api/v1/orders` 先原子落盘订单再调 Waffo `create-session`，上游失败自动释放 `pending` 订单防锁死，支持幂等重放与过期会话（>60s）自动释放重下单。
     - `POST /api/v1/payments/webhook` 验签原始字节，校验模式、商店、商品、税前标价与含税实付，单次 D1 `batch` 原子去重并授予/撤销权益。
     - `GET /api/v1/manage/:slug` 在 Waffo 模式下返回 `payments: { mode, offers, orders }`，保留本地演示模式 `testOffers`/`testOrders` 零回归。
  4. **管理页结账 UI 与 Web Worker 安全策略（`apps/web/app/manage/[slug]/payment-panel.tsx`、`apps/web/worker.ts`、`apps/web/response-security.ts`）**：
     - 仅在 `PAYMENTS_ENABLED=true` 时对 `/api/v1/payments/webhook` 放行无 `Origin` 请求，并对 `/manage/[slug]` 放行 `form-action` 至官方 Waffo 托管域与 `Referrer-Policy: same-origin`；公共页零额外客户端 JS 与 CSS 性能影响。
     - 管理页提供 `PaymentPanel`（Server Action 严格校验白名单后跳转 Waffo 收银台，支持待支付订单继续结账、状态刷新及回跳提示，绝不轻信回跳 URL 授予权益）。
  5. **小批量商品运营工具与生产部署门禁（`packages/monetization/src/products-admin.ts`、`scripts/products-ops.mjs`、`scripts/deploy-production.mjs`）**：
     - 新增 `pnpm products:local`（同时支持 `--remote --config`）执行 `list` / `upsert` / `deactivate` 并写入 `audit_logs`。
     - 生产部署预检禁止明文 Waffo 私钥/公钥与自定义支付源，校验 API 与 Web `PAYMENTS_ENABLED` 一致性，仅在 `WAFFO_MODE="live"` 且两个 Wrangler Secret（`WAFFO_MERCHANT_PRIVATE_KEY`、`WAFFO_WEBHOOK_PUBLIC_KEY`）就绪时允许生产切换 `HYBRID`/`PAID_ONLY`。
- 自动化验证全部通过：
  - `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm deploy:production --dry-run`（API 包 1,384.01 KiB / gzip 255.05 KiB，Web 包 5,746.95 KiB / gzip 1,207.04 KiB）全部通过。
  - **84 / 84 Vitest** 通过（含新增 `tests/waffo-runtime.test.ts` 与扩展的 `tests/production-command.test.ts`）。
  - **22 / 22 Playwright E2E（`--retries=0`）** 通过（含新增真实 `workerd` Waffo 托管收银台 + RSA-SHA256 签名 Webhook 闭环测试 `tests/e2e/waffo-payments.spec.ts`）。
  - `pnpm smoke:launch:local` 免费发布态冒烟通过（支付端点 404，`owner.payments === undefined`）。
- 下一阶段（阶段 2）待办：用户在 Waffo Pancake Test Mode Dashboard 获取测试店铺与商户凭证并填入本机忽略文件 `.wrangler/waffo-test.env`，即可开展真实 Waffo 沙箱联调；正式开启生产收款前仍需补全退款/收费条款、商户审核及用户明确授权。

## 2026-12-07 PSI 移动端性能优化（目标 100 分）

- 根据用户提供的 `https://festivalwithfriends.com/` PageSpeed Insights 报告（桌面 100/100/100/100，移动性能 93、LCP 3.2s、TBT 70ms），经用户确认按 P0→P1→P2 实施全套前端性能优化：
  1. **Hero LCP 图片重构与移动响应式裁剪**：将 `.home-hero` 背景图从 CSS `background-image` 改为原生 `<picture class="hero-backdrop">` + `fetchPriority="high" decoding="sync"`，消除「发现 LCP 请求」红灯；重压缩桌面版 `midnight-sky.webp`（53.8 KB → 35.2 KB）并新增移动端 `midnight-sky-mobile.webp`（720×440，14.7 KB）。
  2. **消除首屏渲染阻塞 CSS**：在 `apps/web/next.config.ts` 开启 `experimental: { inlineCss: true }`，将全站唯一 6 KB CSS 直接内联进 HTML `<style>`，彻底消除 152 ms 阻塞样式表请求。
  3. **压缩 10 张礼盒图标 WebP**：统一缩放至 128×128（适配 64px 2x 渲染）并重编码为有损 WebP，10 张合计从 107.5 KB 降至 37.2 KB（直省 70.3 KB），并在 `CalendarBoard` 首页示例日历标记 `loading="eager"`。
  4. **首屏延迟加载 GTM 与 `pvuv.ai`**：在 `apps/web/app/layout.tsx` 改用约 550 字节带逐请求 CSP `nonce` 的极简引导脚本，在用户首次交互（点击/滚动/按键）或 `load` 后 2.5 秒兜底触发动态加载 `GTM-TKWSKKHM` 与 `pvuv.ai`（`tYYmgQCZ`），私密页隔离不变。
  5. **现代 `browserslist`**：在 `apps/web/package.json` 明确现代浏览器基线，减少旧版 JS polyfills。
- 本地验证通过：`pnpm lint`、`pnpm typecheck`、`pnpm build`、**21 / 21 Playwright E2E（`--retries=0`）**；在相同慢 4G 移动节流条件（390×844 / 4x CPU / 150ms RTT）下实测 `pnpm perf:local`：
  - 首页 LCP 从 **1,904–1,912 ms** 骤降至 **540–544 ms**（-71.5%），CLS 保持 **0**，交互耗时从 56 ms 降至 **32 ms**；
  - 创建页 LCP 降至 **316–340 ms**，共享日历页 LCP 降至 **316–344 ms**，CLS 均为 **0**。
- 生产部署：`festival-api` 版本 `40086772-d683-40fa-8ab1-c2aca2feb40e`，`festival-web` 版本 `ab400a99-91db-4a06-819e-a342a337664c`。公网实测确认无阻塞样式表、`<style>` 内联、`hero-backdrop` + `fetchpriority="high"`、延迟统计脚本带有效 `nonce` 且 `/create`/`/recover` 隔离。
- **线上复测达成**：用户随后在 PageSpeed Insights 复测 `https://festivalwithfriends.com/`，确认**桌面端与移动端均已达到 100 满分**（无需关闭 Cloudflare RUM 注入即达成满分）。

## 2026-12-07 录制并上线使用帮助视频

- 按用户确认（方案 A），新增全自动演示视频录制与编码脚本 `scripts/record-guide-video.mjs`（`pnpm video:record`）及 macOS 原生 H.264 编码脚本 `scripts/encode-mp4.swift`，在隔离本地 workerd 上使用本机 Chrome CDP 无损录帧，生成 27.4 秒全流程操作视频：
  - `apps/web/public/video/how-it-works.mp4`（1,734 KB / 1280×720 / 24fps / H.264 Main Profile / `faststart`）
  - `apps/web/public/video/how-it-works-poster.jpg`（99 KB 封面图）
  - `apps/web/public/video/how-it-works.en.vtt`（6 条精确时间轴英文字幕）
- 新增无客户端 JS 开销的 `apps/web/components/guide-video.tsx` 组件（原生 `<video controls playsInline preload="none">`、显式 `16:9` 尺寸与英文字幕 `<track>`），集成至 `/how-it-works`（附带 `VideoObject` JSON-LD）与首页 “How it works” 区块，并更新 `apps/web/app/site.css` 响应式样式与 `tests/e2e/publication.spec.ts` 校验。
- 本地验证通过：`pnpm lint`、`pnpm typecheck`、`pnpm build`、生产 dry-run、**21 / 21 Playwright E2E（`--retries=0`）**。
- 生产部署：`festival-api` 版本 `1c1a9289-13c6-4867-9a64-9b1c31fc6bcc`，`festival-web` 版本 `5cb9d9f4-d531-4efb-8f46-fac36bf9eac6`（45 份干净静态资产）。公网实测 `/`、`/how-it-works` 渲染视频组件与 `VideoObject` JSON-LD，`/video/how-it-works.mp4`（`video/mp4`）、封面图及 `.vtt` 字幕均返回 200。

## 2026-12-06 接入 pvuv.ai 统计脚本（仅公开页）

- 按用户要求将 `pvuv.ai` 统计脚本（`data-site="tYYmgQCZ"`、`data-api="https://in.pvuv.ai"`）以配置化字段 `pvuvSiteId` 接入 `apps/api/src/routes/publication.ts`、`apps/web/lib/publication.tsx`、`apps/web/app/layout.tsx` 及 `scripts/seed-local.mjs`，并在 `apps/web/response-security.ts` 放行公开页 `https://www.pvuv.ai` 与 `https://in.pvuv.ai`。
- 保持私密安全红线：仅全部 10 个公开信息页加载带逐请求 CSP `nonce` 的脚本，`/create`、`/c/*`、`/manage/*`、`/recover` 严格不加载任何第三方统计脚本；开发与 staging 环境不发真实请求。
- 本地验证通过（`lint`、`typecheck`、`tests/production-command.test.ts`、`build`、生产 dry-run）。已更新生产 D1 `sites.config_json` 并通过 `scripts/deploy-production.mjs --apply` 完成部署：`festival-api` 版本 `f5d12fd2-f4b4-4248-88c2-39bd980e0680`，`festival-web` 版本 `dd8e2d5d-270e-43f7-8249-2ba282439ef8`。公网实测通过。

## 2026-12-06 品牌名统一、GTM 接入与只读日统计脚本

- 结合用户分享的 SEO / 流量诊断报告及后续指令，完成三项上线优化：
  1. **品牌名统一**：将 `configs/sites/development.json` 与生产 D1 `sites.name` 从 `"New Year With Friends"` 统一更新为 `"Festival With Friends"`，在 `apps/web/app/c/[slug]/page.tsx` 补齐 `openGraph.siteName`，并在 `tests/e2e/publication.spec.ts` 增加 `og:site_name` 断言。
  2. **Google Tag Manager (`GTM-TKWSKKHM`) 接入**：在 `apps/api/src/routes/publication.ts`、`apps/web/lib/publication.tsx`、`scripts/seed-local.mjs` 新增站点配置项 `gtmContainerId`（仅生产环境且 `GA4_APPROVED=true` 时返回）；在 `apps/web/app/layout.tsx` 的 `<head>` 中仅为公开内容页白名单（`/`、`/new-year`、`/new-year-countdown-calendar`、`/themes`、`/how-it-works`、`/faq`、`/about`、`/contact`、`/privacy`、`/terms`）注入带逐请求 CSP `nonce` 的 `gtm.js?id=GTM-TKWSKKHM` 与 `dataLayer` 初始化脚本，同步更新 `apps/web/response-security.ts` 放行公开页统计域，**私密与交互敏感页（`/create`、`/c/*`、`/manage/*`、`/recover`）继续严格隔离不加载任何第三方脚本**。
  3. **只读转化漏斗看板**：新增 `scripts/stats-report.mjs`（`pnpm stats:local`、`pnpm stats:production`），按 UTC 日汇总 `daily_stats` 的创建、分享、打开、送礼、拆礼和裂变转化数据，不含任何用户内容。
- 本地验证：`pnpm lint`、`pnpm typecheck`、`pnpm build`、`tests/production-command.test.ts`、21 项 Playwright E2E（`--retries=0`）全部通过。
- 生产更新：已更新 `festival-prod` D1 的 `sites.name` 与 `config_json`（写入 `gtmContainerId: "GTM-TKWSKKHM"`），并通过 `scripts/deploy-production.mjs --apply` 完成发布：`festival-api` 版本 `8c718ce9-7927-4ce7-ab6a-2b3babc3c079`，`festival-web` 版本 `67d9d2fb-dc0c-4004-a1a8-ec017457b532`。
- 公网实测通过：`https://festivalwithfriends.com` 公开页 `og:site_name` 与 JSON-LD `WebSite.name` 均已统一为 `"Festival With Friends"`、`<head>` 带匹配 CSP `nonce` 的 `GTM-TKWSKKHM` 脚本，`/create` 与 `/recover` 不加载任何第三方统计脚本；`pnpm stats:production` 只读查询正常。

## 2026-12-06 www 301 规范域跳转上线与邮箱转发完成

- 用户确认已在 Cloudflare Email Routing 配置 `support@festivalwithfriends.com` 转发，并要求配置 `www.festivalwithfriends.com` → `https://festivalwithfriends.com` 的 301 永久重定向。
- 在 `apps/web/worker.ts` 新增 `REDIRECT_HOSTS` 规范主机 301/308 重定向支持（限定仅允许跳往 `SITE_HOSTS` 中已登记的规范主机，防开放重定向与循环），同步扩展 `scripts/deploy-production.mjs` 与 `tests/production-command.test.ts` 预检。
- 为 `.wrangler/production/web.json` 绑定 `www.festivalwithfriends.com` 自定义域名并配置 `REDIRECT_HOSTS`，通过 `scripts/deploy-production.mjs --apply` 完成真实生产预检与部署：`festival-api` 版本 `57dfd221-f3ff-4e6e-8197-31ade901f41a`，`festival-web` 版本 `6b6d16d0-480c-4891-837e-6fc709d99076`。
- 公网实测通过：`https://www.festivalwithfriends.com/` 与 `https://www.festivalwithfriends.com/new-year?from=www` 均返回 HTTP 301 并保留路径与查询参数指向 `https://festivalwithfriends.com`，根域名返回 200。

## 2026-12-06 生产正式上线（festivalwithfriends.com）

- 用户确认 `festivalwithfriends.com` 已在当前 Cloudflare 账号托管，并授权创建独立生产资源与正式发布；联系邮箱为 `support@festivalwithfriends.com`。
- 在当前 Cloudflare 账号创建隔离生产 D1 `festival-prod`（区域 `WNAM`，UUID `3bcbcf83-5806-4f76-bd17-f26e908adfc8`），应用全部 5 份迁移 `0000`–`0004`，导入免费首发生产 SQL（`festivalwithfriends.com`、`support@festivalwithfriends.com`、New Year 2027、3 套主题、10 种礼盒、全站 `FREE` 模式、广告关闭），记录初始化后 Time Travel 书签 `00000001-00000008-00005139-b69c54f4c9c4a9087cce05144d015b9c`。
- 部署独立生产双 Worker（私有配置存于本机忽略目录 `.wrangler/production/`）：
  - `festival-api`：版本 `a113a677-4671-43f0-aa0b-35ac86490da7`（启动 97 ms，1,356.14 KiB / gzip 248.63 KiB），无公网入口，绑定生产 D1，注入独立随机 `RATE_LIMIT_HMAC_KEY` secret，配置每日 UTC 03:00 Cron 清理（先以 `CLEANUP_MODE="dry-run"`、`CLEANUP_RETENTION_DAYS=365` 运行），`ADS_APPROVED=false`、`GA4_APPROVED=true`、`TURNSTILE_ENABLED=false`。
  - `festival-web`：版本 `216c2d05-7c22-4f6c-a2f1-ddb2e5c25289`（启动 126 ms，5,724.20 KiB / gzip 1,200.21 KiB，35 份静态资产），经私有 Service Binding 调用 `festival-api`，绑定自定义域名 `festivalwithfriends.com`。
- 公网端到端冒烟测试 `https://festivalwithfriends.com` 全部通过：
  - `/api/v1/_health`、`/api/v1/site/config`（`FREE` 模式、19 项免费、广告关闭）、`/api/v1/site/publication`（`index: true`、`contactEmail: support@festivalwithfriends.com`）均符合预期。
  - `robots.txt`、`sitemap.xml` 及 10 个公开索引页均返回 200、精确 `canonical`、页脚与 `/about` 含 `Advent With Friends` 链接、`/contact` 含联系邮箱、`/privacy`/`/terms`/`/faq` 含 365 天保留期说明；`/ads.txt`、`/valentine`、`/api/v1/orders`、`/api/v1/payments/webhook` 均返回 404。
  - 完成合成冒烟日历创建（8 格、`__Host-ff_manage_` Cookie）、公开页与管理页 `X-Robots-Tag: noindex` 及无私密描述泄漏校验、免费赠送金色礼盒、提前拆礼返回 403 `GIFT_LOCKED`、海报接口、恢复链接换会话，以及主人删除冒烟日历（删后 404）。
- 后续待办：在 Cloudflare Email Routing 配置 `support@festivalwithfriends.com` 转发、按需补充 `www.festivalwithfriends.com` 301 跳转与 GA4 Measurement ID / Turnstile / Search Console，并在观察首日 Cron dry-run 日志正常后将 `CLEANUP_MODE` 切为 `"apply"`。

## 2026-12-06 正式主域名、联系邮箱与 GitHub 仓库确认

- 用户确认已注册正式主域名 **`festivalwithfriends.com`**，并指定联系邮箱 **`support@festivalwithfriends.com`**。
- 已绑定远程 GitHub 仓库 `https://github.com/zhaobingkun/festivalwithfriends.git` 并推送 `main` 分支。
- 扩展 `scripts/seed-local.mjs` 支持 `--contact-email`、`--ga4-id`、`--gsc-verification` 写入站点 `config_json`，已通过 `tests/production-command.test.ts` 与 `pnpm lint` / `pnpm typecheck` 验证。
- 待确认域名 Cloudflare 托管状态、是否启用 GA4 / Turnstile 凭证及正式生产部署授权后，再创建生产 Cloudflare 资源并上线。

## 2026-12-06 合规文案、每日定时清理与生产部署预检准备

- 经用户确认，在不依赖正式域名且不触碰云端资源的前提下，落地三项正式上线前准备：
  1. **合规与保留政策补全**：更新 `/privacy`、`/terms` 和 `/faq`，明确活动结束后 **365 天**数据保留与定时删除规则、备份自然过期、13 岁及以上（或当地法定数字同意年龄）儿童隐私声明、匿名边界（短期哈希限流/访客标识与举报审核）及 Turnstile 防滥用说明。
  2. **API Worker 每日定时清理调度**：在 `packages/database/src/cleanup.ts` 新增跨站点原子清理 `cleanupAllSites`，在 `apps/api/src/scheduled.ts` 与 `apps/api/src/index.ts` 接入 `scheduled()` 处理器（支持 `CLEANUP_MODE` 为 `off` / `dry-run` / `apply` 与 `CLEANUP_RETENTION_DAYS`，非法配置安全回退 `off`，日志仅记录站点与行数统计、不含敏感内容），在 staging 与生产配置样板配置每日 UTC 03:00 Cron Trigger（默认 `dry-run`）。
  3. **生产配置样板与部署预检**：新增 `apps/api/wrangler.production.jsonc`、`apps/web/wrangler.production.jsonc` 和 `scripts/deploy-production.mjs`（`pnpm deploy:production`），以及 `pnpm db:seed:production:sql` 免费首发 SQL 生成别名。生产样板默认 `APP_ENV="production"`、关闭 `workers_dev` 与 `preview_urls`、关闭广告与测试支付、保留 `GA4_APPROVED=true`（待配置站点 `measurementId` 且访客同意后才在公开页加载）并预留 Turnstile 开关。预检脚本默认 `--dry-run`，`--apply` 会拦截占位符、非公网域名、staging 入口、测试支付开关、未配置 Cron、缺失 `RATE_LIMIT_HMAC_KEY`/`TURNSTILE_SECRET_KEY`、未应用迁移、未注册主域及未授权付费模式。
- 新增 `tests/scheduled-cleanup.test.ts` 与 `tests/production-command.test.ts`，并在 `tests/e2e/publication.spec.ts` 补充 `/privacy`、`/terms`、`/faq` 的 365 天保留期与 13+ 文案校验。
- 验证通过：`pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm deploy:production --dry-run`（生产 API 包 1,355.84 KiB / gzip 248.61 KiB，生产 Web 包 5,723.93 KiB / gzip 1,200.17 KiB）、**79 项 Vitest** 和 **21 项 Playwright（`--retries=0`）**。未创建或修改任何云端生产资源。

## 2026-12-06 启发说明链接与 GA4 首发策略调整

- 用户确认免费首发阶段 **GA4 先不关**（开发与 staging 继续不加载真实 GA4；生产首发关闭广告和支付，但保留按同意策略启用 GA4 的路径，待正式域名与 GA4 Measurement ID 到位后开启）。已同步更新 [D7 验收与发布手册](D7_ACCEPTANCE.md#全站免费首发)。
- 用户要求在站内写明本项目受 “Advent With Friends” 启发而独立打造，并为 “Advent With Friends” 添加指向 `https://adventwithfriends.com/` 的链接。已在关于页（`apps/web/app/about/page.tsx`）新增 Inspiration 小节，并在全站页脚（`apps/web/app/layout.tsx`、`apps/web/app/site.css`）添加简明启发说明与带 `rel="noopener noreferrer"` 的外链。
- 补充 E2E 校验（`tests/e2e/publication.spec.ts`）验证 `/about` 与页脚的链接地址及 `rel` 属性。
- `pnpm lint`、`pnpm typecheck`、`pnpm build`、75 项 Vitest、21 项 Playwright（`--retries=0`）和 `pnpm smoke:launch:local` 均通过。

## 2026-12-06 全站免费首发准备

- 用户提出暂停支付接入，已上线功能全部免费并优先上线。首发候选选择站点级 `FREE`，广告与 GA4 同步关闭，继续使用内部 D1 汇总统计。Waffo 资料、回调和正式支付继续后置。
- 用户进一步确认，每个收费候选项目都要关闭收费，同时保持对应功能可用。将此规则同步至项目说明和实施计划。首发验收逐项比较配置和 API 目录，覆盖 3 套主题、10 种礼盒、5 种关联动画和海报，并实际使用每套主题创建日历、赠送每种礼盒。
- 初始化命令新增 `--free`，仅为新配置写入免费模式。在隔离本地 D1 两次应用生成的 SQL，验证原始活动日期、3 套主题、10 种礼盒、免费权益、广告关闭、支付下单和回调返回 404。洛杉矶和东京时区均可用 Winter Silver 创建日历、赠送金色礼盒、读取海报数据，提前拆礼被拒绝。
- lint、类型检查、构建、免费首发冒烟、75 项 Vitest 和 21 项 Playwright 均通过。
- 按用户确认的逐项可用要求复跑以上检查，全部通过。19 项生效价格均为零，支付入口关闭。
- 正式主机名、生产发布授权及正式隐私与保留设置待确认。本轮仅进行本地发布准备，生产 Worker、D1 和 DNS 未变更。见 [全站免费首发](D7_ACCEPTANCE.md#全站免费首发)。

## 2026-12-05 Waffo Pancake 商户测试结账

- 用户要求继续 Waffo 沙箱。新增 `waffo:sandbox merchant-checkout`，将本地测试订单 UUID 传给托管结账，锁定 USD 2.99 税前标价，并以同一 UUID 生成稳定幂等键。商户请求签名复用只读对账逻辑。
- 创建会话前核对商店的生产收款批准状态和商品，再向公开测试目录核对商品、币种与价格。商户结账仅适用于 `prodEnabled` 明确为 `false` 的店铺。命令只输出站内订单引用、会话编号和托管地址。实际回调与站内订单权益仍待联调。
- lint、类型检查、构建、75 项 Vitest 和 21 项 Playwright 通过。使用本地 API 替身实测 CLI 创建签名会话、固定幂等键与阻止已具备生产收款能力的商店。空配置在联网前退出，本机仍缺测试店铺和商品标识及商户测试凭证，未发起真实沙箱请求。见 [Waffo Pancake 沙箱操作](PAYMENT_SANDBOX_PLAN.md#waffo-pancake-沙箱操作)。

## 2026-12-05 Waffo Pancake 只读订单对账

- 用户要求继续联调。本机尚缺测试商店与商品标识，已创建权限为 0600 的空配置模板。
- `waffo:sandbox reconcile` 根据签名回调中的站内订单 UUID 发起商户签名查询，核对唯一完成订单、币种、标价及实付金额。命令只报告匹配结果，站内订单和权益授予待商户测试会话及真实回调联调。
- 类型检查、lint、构建、68 项 Vitest 和 21 项 Playwright 通过。用合成签名及替身接口实测 CLI 对账，确认金额摘要、买家信息脱敏及正文篡改时拒绝。空配置上的预检在发出请求前止步，并列出所缺字段。

## 2026-12-05 切换到 Waffo Pancake

- 用户指定改用 Waffo，并确认账户属于 Pancake。后续支付基线及联调文档已切换，原渠道专用命令退出当前工作树。历史评估记录保留。
- 新增 Waffo 测试商品校验、独立托管结账和离线验签。使用 Store Slug 并固定测试环境，按 USD 2.99 核对商品。Waffo 实际测试商店和商品尚未配置到本机，应用订单关联、沙箱退款和权益联调待验证。见 [Waffo Pancake 沙箱操作](PAYMENT_SANDBOX_PLAN.md#waffo-pancake-沙箱操作)。
- 类型检查、lint、构建、61 项 Vitest 和 21 项 Playwright 通过。命令行另用合成签名复验缺少配置、验签、正文变更和买家数据脱敏。浏览器复跑使用本机已安装的 Chrome。

## 2026-12-05 Creem 沙箱联调准备

- 用户要求继续推进官方沙箱。核对当前 Creem OpenAPI，并新增本地命令，用于测试商品校验、创建测试结账、查看付款结果及验签观察测试回调。CLI 转发可以在本机接收通知，现有 staging 入口保持原配置。
- 使用合成响应验证环境隔离、价格、币种、结账引用及税前和实付金额。临时回环观察器验证签名、重复及篡改请求。实际渠道联调未执行。此步历史代码与文档见 Git 提交 `182965d`。
- 类型检查、lint、构建、76 项 Vitest 和 21 项 Playwright 通过。命令行观察器实测有效签名、重复、篡改、超限及错误路径，输出只含结账与金额摘要。

## 2026-12-05 本地支付闭环

- 用户确认继续。按渠道评估方案，在隔离本地 D1 用 Winter Silver 主题和 USD 2.99 测试价演练一次性购买。本次用合成付款与退款通知，收款主体和 Creem 官方测试账户留待联调确认。
- 管理页支持创建测试订单和查看结果。价格、币种及商品从服务端配置读取并写入订单快照。有效通知在同一批次去重、更新订单和授予或撤销该日历的主题权益。恢复日历后可查看原订单并使用有效权益。
- 验证同源限制、跨日历和跨站访问、并发下单、签名或金额不匹配、重复及乱序通知、切换免费后的在途订单、退款与拒付。退款保留当前主题展示，切换后重新选用需有效权益。预览命令及本地付款、退款命令完成实测。
- 构建、类型检查、lint、49 项 Vitest 和 21 项 Playwright 均通过。浏览器回归覆盖禁用 JavaScript 的下单和状态刷新。迁移生成复查无漂移，本次仅使用临时本地测试库。见 [本地支付操作](PAYMENT_SANDBOX_PLAN.md#本地操作)。

## 2026-12-05 支付渠道评估与测试方案

- 用户确认继续评估真实收款的渠道和测试环境方案。基于官方文档比较 Creem、Paddle 和 Stripe Checkout，建议先在 Creem 测试模式验证一个按日历授权的主题购买。已列出价格、主体审核、恢复及回调的待决策项。
- 核对现有 Cloudflare staging 的入口保护及站点权限，记录本地合成回调与远程沙箱的分步验收方案。评估期间只变更文档，未创建渠道账户、商品或远程回调。见 [支付渠道评估与测试方案](PAYMENT_SANDBOX_PLAN.md)。
- 临时本地 workerd 的三个原始字节验签兼容性用例通过。采用合成请求体验证正确签名、重序列化和缺失签名。

## 2026-12-05 支付功能状态核对

- 用户询问是否已具备支付。一期已支持按站点或节日配置功能免费、收费、金额和币种，使用本地运营命令更新和回滚。完整管理后台与真实收款属于后续阶段。
- 当前支付适配器返回 `PAYMENT_DISABLED`。收费模式只在显式启用的本地测试中验证策略。首期默认 `ADS_ONLY`，已上线功能按免费策略运行。复跑商业配置和发布检查共 9 项，全部通过。
- 真实收款需确认支付阶段、渠道和首个收费项目。订单、渠道结账及回调、退款和购买权益恢复按 V1.3 第 20 节验收。

## 2026-12-05 D7 压测连接对照及达标复验

- 用户要求继续定位性能。只读检查 staging D1，站点校验、节日、主题和商业配置的高频 SQL 平均执行时间均低于 0.3 ms。同一代理到 SJC 的 50 并发短测中，站点配置 p95 在单连接时为 1,726–2,147 ms，分到五条连接后为 817–879 ms。
- 压测命令新增 `--connections`，默认保留一条。用 `pnpm load:staging --connections 5` 在同一应用版本和隔离 D1 上按原业务组合跑 50 人、5 分钟。3,011 次请求无非预期错误，核心 API 汇总 p95 为 703 ms，全量 p95 为 735 ms。本次合成日历已清理。
- lint、类型检查、构建、Vitest 46 项、Playwright 20 项均通过。50 人本地短回归运行 10 秒，100 次请求无非预期错误，核心 API p95 为 157 ms。
- 一期 staging 性能达到错误率低于 1% 和核心 API 汇总 p95 低于 800 ms 的目标。站点配置单项 p95 为 847 ms。应用未重新部署，生产发布仍待单独审批。详见 [D7 验收与发布手册](D7_ACCEPTANCE.md)。

## 2026-12-05 D7 性能定位与 D1 读取优化

- 用户要求继续完成性能排查并在验收后通知。以同一 Cloudflare staging 和 HTTP/2 连接，分别对口令拦截、健康检查、日历、日历格、站点配置和分享页进行单独及混合采样。单独 50 并发时，日历 p95 为 956 ms、站点配置为 2,042 ms、分享 HTML 为 6,326 ms。
- 将公开日历摘要和格子读取合并为一组 D1 batch，日历格端点改为单次查询。站点配置批量读取活动与主题，站点级商业配置与默认节日覆盖共用一次 D1 batch。站点过滤、公开字段及商业配置实时生效继续由现有逻辑控制。
- lint、类型检查、构建、Vitest 46 项和 Playwright 20 项均通过。真实 Wrangler 的 staging API 打包预检通过。
- 本地 workerd 与隔离 D1 按 50 并发持续 5 分钟，3,001 次请求无非预期错误，核心 API p95 为 163 ms。
- 将优化部署到 staging 和复测的组合执行被自动审核拦截，理由是未能确认对本次远程变更及并发测试的授权范围。已请求确认这两项操作，远端仍运行原版。
- 用户随后明确授权部署本次优化并在现有 staging 做 50 人、5 分钟复测。提交 `8baa5d9` 已部署到 `festival-api-staging`，新版本为 `b2a8893b-9455-4c20-a537-8e9659317428`。复测沿用现有 Web Worker、受口令保护的 HTTPS 入口和隔离 D1。
- 复测完成，50 并发、5 分钟、3,000 次请求，非预期错误 0。核心 API p95 从 1,522 ms 降至 1,468 ms，仍高于 800 ms 门槛。日历格由 1,420 ms 降至 876 ms，日历详情由 1,533 ms 降至 985 ms，站点配置 p95 为 1,751 ms。下一项是单独定位站点配置的剩余耗时。

## 2026-12-05 测试入口网络交接

- 用户询问如何切换网络。建议用 Mac 连接手机热点或另一条 Wi‑Fi，再打开 staging 地址。浏览器弹出口令框或终端收到 HTTP 401 可确认入口可达，云端验收仍待连通。
- 用户确认看到登录弹窗，按本机凭证文件登录成功。终端经本机代理恢复了 staging HTTPS 连通性。
- 云端合成日历通过创建、分享、赠送、锁定、举报和恢复。仅对本次测试日历的单个格子调整解锁时间，验证首次拆礼与重复拆礼。
- 将两套 staging Worker 切到保留同一入口保护的 D6，验证读取和修改已有日历，再通过 Wrangler 回滚命令恢复当前两个版本。当前版本读到了 D6 写入。回滚后导出的 21,472 字节 SQL 在本地 SQLite 验证了日历、礼物、恢复凭证和外键。
- 首次云端 5 分钟压测收到 1,469 次客户端无响应，3,000 次请求的非预期错误率 49.0%，核心 API p95 为 10,002 ms。Cloudflare 同一观测窗记录 1,788 次成功调用和 0 次 Worker 运行错误。复核采用同一代理的 HTTP/2 连接复用。
- 完整复测用 50 个虚拟访客运行 5 分钟，3,000 次请求无非预期错误；核心 API p95 为 1,522 ms，超过 800 ms 门槛。云端流程、应用回滚和隔离数据恢复均已验证，仍需复测性能。新版压测工具的本地短回归、lint、类型检查和 Vitest 44 项通过。
- 50 并发的轻量健康检查 p95 为 337–421 ms，需结合混合负载和测试链路排查。自动审批拒绝额外开启可观测性总开关，理由是该改动可能影响日志留存与成本。分析使用现有的只读指标。本轮合成日历已清理。
- 用户询问下一步。建议先对日历读取、日历格和站点配置做单独与混合负载对照，定位 Web、API、D1 与测试链路的耗时。针对实测热点优化后按原标准复验，性能达标后再评审正式发布。

## 2026-12-04 受保护的 workers.dev 测试入口

- 用户选择第 2 种方案，使用 Cloudflare 自带的 `workers.dev`。账号尚未启用 Cloudflare Access，采用仅供 staging Web Worker 的临时 HTTPS 口令。Cloudflare 上只保存 SHA-256 校验值，明文凭证留在本机权限受限的忽略目录。
- 已导入一期数据并部署 `https://festival-web-staging.bingkun-zhao.workers.dev`。Cloudflare API 回读确认 Web 入口已启用，API Worker 和两套预览仍关闭。Staging 广告关闭，模版日期保留原值。
- 本地回环 HTTPS 通过真实 Worker 验证，首页、健康 API 和静态分享图无凭证返回 401，有凭证返回 200。lint、类型检查、Vitest 44 项、Playwright 20 项及 Worker 构建通过。远程 D1 的 15,635 字节 SQL 备份已在本地 SQLite 中验证域名、活动日期和外键。
- 本机通过 DNS 与直接指定解析地址的 HTTPS 测试均未收到远程 HTTP 响应，IPv4、IPv6 出现 TLS 重置或超时。远程端到端验收、负载和版本回滚待连接恢复。已请用户切换到可访问 `workers.dev` 的网络，或确认可用的自定义 staging 子域名。生产资源和套餐未变更。

## 2026-12-04 远程 staging 资源准备

- 用户授权使用 Cloudflare staging。Wrangler 确认可用账号后，查明仓库样板的两套 Worker 和同名 D1 尚不存在，随后在该账号内创建了项目专用的 `festival-staging` D1，区域 WNAM。
- 已应用四份迁移，复查无待执行项。远程外键检查为空，站点和日历表均为空。初始化前的 Time Travel 书签保存到本机忽略目录。
- 上传了 `festival-api-staging` 和 `festival-web-staging` 的初始版本。Cloudflare 验证了 D1、私有 API 和静态资源绑定。两套 Worker 的 workers.dev 和公开预览均关闭，尚未绑定域名。API 的 staging 限流密钥已单独设置。
- 已向用户请求确认 staging 子域名。收到后登记域名、导入一期配置、绑定 Web 入口，再完成云端功能、负载和回滚验收。生产资源未变更，未升级套餐。
- 用户询问是否需要注册域名。Staging 可以复用同一 Cloudflare 账号下的现有子域名。若没有可用域名，可在用户确认后为 Web Worker 使用 Cloudflare 自带的 `workers.dev` 测试入口并配置访问控制。测试入口方案和正式域名待确认。

## 2026-12-04 首发配置空库演练

- 用户要求继续推进。在本地补齐 staging 初始数据准备，以已有配置生成可审阅的 SQL，再在隔离 D1 应用。初始数据只纳入新年一期，不带开发域名、Valentine 演练或供应商配置。生成 SQL 时不连接 Cloudflare。
- 用仓库原始日期演练 Los Angeles 与 Tokyo 两个时区。新年 2027 均创建 8 格，有礼物时公开页不显示正文，主人提前拆礼返回 403；UTC 解锁和关闭时间逐项核对。
- lint、类型检查、构建、Vitest 43 项及 Playwright 20 项通过。原负载入口短回归运行 10 秒，100 次请求无非预期错误。
- 合成 staging 域名及 noindex 通过。正式 staging 资源与操作授权仍待确认，远程初始化、部署和验收尚未执行。生成及演练步骤见 [D7 验收与发布手册](D7_ACCEPTANCE.md)。
- 用户询问下一步。建议下一步进入独立 Cloudflare staging 验收。先确认账号、Web/API Worker、D1 与主机名及可操作范围，完成云端回归、压测和回滚后再单独评审生产发布。

## 2026-12-04 D7 发布前复查

- 用户要求继续推进。按已确认的本地验收范围复查发布设置及 staging 预检，远程 staging 的操作许可和隔离资源待确认。
- 在本地按生产设置逐页检查 sitemap 中的 10 个公开 URL。禁用 JavaScript 时可读正文，页面 canonical 与 sitemap 一致，站内链接返回 200。用户日历、创建、管理和恢复页继续返回 noindex。Valentine 演练页通过 HTML meta 保留 noindex。应用配置中的联系邮箱和 Search Console 验证值使用合成数据。
- 用无网络的 Wrangler 替身验证，待应用迁移和域名不符均会在部署前阻断，预检通过后先调用 API 部署、再调用 Web 部署。远程资源未变更。
- lint、类型检查、构建通过，Vitest 43 项及 Playwright 20 项通过。结果和所需资源见 [D7 验收与发布手册](D7_ACCEPTANCE.md)。

## 2026-12-04 D7 本地验收与发布演练

- 用户确认 D7 先做本地验收。用户确认新赠送同时校验礼盒和关联动画的配置，已送出的礼物保留原有拆礼效果。API 已按配置校验并更新公开权益目录，未增加一期之外的业务。
- lint、类型检查、构建通过。Vitest 42 项和 Playwright 19 项通过。移动实验覆盖首页、创建页和共享日历各 3 次，LCP 最大 1.912 秒，CLS 为 0，预定交互最大 56 ms。真实用户 INP 待后续验证。
- 完成 50 个虚拟访客持续 5 分钟的本地负载演练。共 3,000 次请求，非预期错误 0，核心 API p95 为 192 ms。
- 在隔离 D1 应用四份迁移并重跑，确认两套本地 Worker 可从当前版本切回 D6，再切回当前版本。用导出 SQL 在独立空库恢复，验证格子、礼物、首次拆礼统计、管理和恢复凭证。
- 自动审批拦截了实际 `pnpm deploy:staging` 调用，理由是当前仅授权本地验收，缺少远程授权及资源标识。命令参数用无网络替身验证。远程打包、部署、供应商实测和云备份保留待后续确认。
- T01–T48 的实测和待验项、发布与回滚步骤见 [D7 验收与发布手册](D7_ACCEPTANCE.md)。

## 2026-12-04 D6 安全加固与节日复用

- 用户确认继续 D6。Turnstile 开启后验证故障时暂停创建和赠送，保留 D1 原子限流。清理默认预览，执行限于指定的隔离本地 D1，365 天仅用于演练。正式保留期限、调度和云资源仍待发布前确认。
- 创建和赠送使用可独立关闭的 Turnstile，验证主机、动作、令牌和响应状态。明确拒绝返回 403，超时、服务错误或凭证配置异常返回 503。D1 将令牌哈希与业务写入原子提交，拦截供应商重复通过的并发写入。读取、恢复、解锁及管理独立于验证服务。
- Web Worker 提供逐请求 CSP nonce，并对 HTML 和私密响应禁用共享缓存。API 确认写入的 Origin，拒绝明确跨源的 Fetch Metadata。继续使用主机限定的安全 Cookie，访客打开公开日历时即建立身份，删除日历后清除其管理 Cookie。恢复页无广告、统计和验证脚本。应用错误只输出请求编号、状态码和耗时。
- 本地演练 seed 在同一新年站点加入 Valentine 2027，日期为 2 月 1–14 日，包含独立的节日入口与 Rose Letter 主题。演练入口保留 noindex。分站访问无法读取其他站点的日历。
- 清理支持过期会话、幂等记录、限流记录及活动保留期届满的日历，删除在一个 D1 批处理中完成。测试发现 D1 的写入变化数包含级联删除，改用直接删除返回的行数使预览与执行报告口径一致。

### D6 验收结果

- `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test`（37 项）和 `pnpm test:e2e --retries=0`（19 项）通过。Drizzle 检查无 schema 变更。
- T06–T08、T10–T12、T16–T18、T21、T23 在本地回归。覆盖模拟验证通过、缺失、失败、过期、动作或主机不匹配、并发重放、超限和供应商故障。浏览器验证 CSP nonce 与恢复页隔离、普通文本转义、访客 Cookie、已启用验证的表单以及同域 14 格。
- 在隔离测试库运行预览、执行和重复执行。预览与首次执行均报告 1 个到期日历和 1 条到期限流记录，第二次执行报告 0。测试验证关联礼物和凭证删除、其他站点不被清理，以及旧日历保留活动旧版本的日期和配额。
- 本次验收使用模拟供应商和本地数据库。真实 Turnstile、Google 脚本与 CSP 的兼容性需在授权环境复验。D7 的远程 staging、负载和备份回滚演练等候环境及授权。

## 2026-12-04 D5 分享、SEO、统计和同意管理

- 用户确认继续 D5，正式广告采用 Google AdSense 的 Privacy & messaging。先按本地配置验收，正式域名、GA4、Search Console 和联系邮箱稍后提供，真实启用需审核与负责人批准。
- 创建成功、公开日历和管理页接通原生分享、复制及 WhatsApp、Telegram、X、Facebook 分享链接。邀请海报按 `poster.download` 权益策略读取公开字段，浏览器生成 SVG，预览后可下载。送礼成功 CTA 仅在新的日历创建成功时计入转化。
- 新增独立节日入口、教程、FAQ、信任页和新年搜索落地页。Meta、canonical、OG、Twitter Card、结构化数据、robots 和 sitemap 从当前站点及配置生成。私人和用户日历保留 noindex。联系页在提供邮箱前仅提供内置的举报和恢复指引。
- 内部统计按站点及 UTC 日存储聚合计数。事件接口只接受浏览和分享，创建、送礼、首次拆礼和成功转化由服务器写入。GA4 与广告独立审批和配置。Google CMP 初始化时暂停广告请求，只在已审核、明确白名单且取得广告用途许可时请求手动广告位。缺失信号、拒绝、撤回和全局隐私控制均保持暂停。
- 浏览器回归发现文档导航后若先输入再加载脚本，创建预览可能丢失输入。表单初始化时同步已填字段，并新增延迟脚本加载的回归覆盖。
- 本轮在本地验收。生产账号、地区政策和实际 CMP 消息、GA4 数据流及 Search Console 提交，在正式资料齐备及独立授权后验证。真实域名与广告政策另设发布门槛。

### D5 验收结果

- `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test`（30 项）及 `pnpm test:e2e --retries=0`（15 项）通过。Drizzle 检查无 schema 变化。
- T19、T20 和 T35 验证 320px、390px、1440px 无横向溢出。检查公开页原始 HTML 的标题、描述、canonical、分享图和 sitemap 隔离，并检查 17 个导航目标均可访问。分享在模拟平台 API 和剪贴板受限情况下可用，海报内容仅含公开字段。
- T25–T29 及 T39、T40、T48 的 D5 部分通过本地配置及合成 Google 响应验证。覆盖广告审批和白名单、默认关闭、禁止在敏感及未知页面加载、拒绝、允许、撤回、地区缺少明确同意、全局隐私控制、统计独立同意和广告加载失败。相关请求均在浏览器测试中拦截。
- 本机 Chromium 的回环样本中，冷加载首页 LCP 约 0.69 秒，检查的 6 个公开页面 CLS 为 0。记录针对本地预览，正式站点的移动网络与真实广告性能仍需上线前复验。第二节日的完整同域验证安排在 D6。

## 2026-12-04 D4 送礼、解锁、管理与举报

- 用户确认继续 D4。按 V1.3 接通署名及匿名送礼、10 种配置化包装和本地祝福模板。当前包装和主题策略由统一权益服务判定，已送出的礼物仍可按创建时的配置解锁和阅读。
- 送礼使用 D1 原子写入，包含格子、访客配额、赠送统计和幂等记录。主人在服务端校验到期时间和会话后可读取祝福。首次打开的 UTC 时间与统计写入一次。迁移 `0003_gift_activity.sql` 为送礼和首次打开添加统计触发器。
- 主人可修改日历资料、主题和匿名设置，暂停或恢复赠送，复制公开链接，并确认删除礼物或日历。公开访客可举报日历，主人可举报其中的礼物。举报审查和隐藏通过使用本地 D1 的运营命令执行，限定站点并记录审计。
- 首次浏览器回归发现，送礼提交后新渲染会将已占用格子显示为不可用。修正后表单能保留本次成功反馈，直接重新访问已占用格子显示不可用。

### D4 验收结果

- `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test`（27 项）、`pnpm test:e2e --retries=0`（10 项）通过。本地 D1 迁移重跑无待应用项目，Drizzle 无 schema 漂移，举报队列命令可运行。
- T03、T04、T06–T10、T13–T15、T18、T22、T23 已在隔离的本地 D1 验证。同格 20 请求只有 1 个成功，同一访客并行送往 4 格只有 3 个成功。删除不退配额，幂等重试和首次打开均只计数一次。故意使幂等记录写入失败时，礼物、配额和统计回滚。
- Chromium 验证署名及匿名送礼、未到期留言不进入主人页 HTML、修改主题后待解锁日程仍有效、确认删除、举报、恢复和分享链接。键盘可跳过五种动画，开启减少动态效果时直接阅读。禁用脚本时仍可创建日历和提交署名祝福。检查 320px、390px 和 1440px 无横向溢出，审看桌面送礼页和 390px 拆礼界面。
- 本次验收限本地环境。D5 计划处理原生分享、海报、SEO、统计与广告同意，Turnstile 仍安排在 D6。

## 2026-12-04 D3 页面和主题

- 延续 V1.3，实现英文首页、创建表单、公开日历和主题目录。首页及公开日历采用原始 HTML 输出。预览、日期和可选主题来自已有站点及活动配置。
- 活动版本 2 增加 3 套主题和 10 种礼盒，素材与动画键逐项关联。原创 WebP、背景与图标均为本地资源，生成脚本记录在 README。既有活动版本与已创建日历的日期保持可读。
- 用户可用本地创建、公开预览、私有管理查看、恢复与凭证轮换流程。公开页不呈现主人备注或祝福内容。D3 的空位入口展示当日礼盒预览，送礼、拆礼物、举报和管理修改属于 D4。
- 依照移动和表单指引，创建页使用原生控件、时区确认、同源 POST、幂等键和忙碌状态。首页无须浏览器脚本便可读取正文。创建页使用 `same-origin` 引荐策略来支持原生 POST，恢复页保留 `no-referrer`，用浏览器脚本清除私密片段。
- 核心视觉采用午夜蓝、金色、系统字体和原创倒计时版式。生产域名及索引策略仍按计划在 D5–D7 检查。本轮在本地运行。

### D3 验收结果

- `pnpm lint`、`pnpm build`、`pnpm typecheck`、`pnpm test`（19 项）和 `pnpm test:e2e`（8 项）通过。无重试运行通过。
- 使用本机 Chromium 验证 320px、390px 和 1440px 无横向溢出、可见键盘焦点、减少动画设置、主题和礼盒数量。检查桌面、移动首页及创建页截图。首页服务端正文含 FAQ 共 669 个英文词。
- 用独立 D1 验证选主题、填写表单、成功结果、公开页和礼盒入口。禁用 JavaScript 后创建仍可完成。恢复流清除地址片段，替换恢复链接后旧链接返回 401。SSR 忽略客户端伪造的内部站点头。
- T03 的公开隐私与 T19 的布局和键盘行为通过对应验收。分享能力和实际礼物写入、解锁动画仍按 D4–D5 验收。主题历史兼容保留了 D2 的配置快照。

## 2026-12-03 D2 配置、创建、恢复与商业策略

- 接续用户确认的 V1.3。站点、节日和主题用 Zod 验证。活动日期、模式、赠送上限和 UTC 解锁时间在创建时入库。服务端通过 Temporal 处理 IANA 时区、跨年及 DST。创建截止条件在写事务中复核。
- 本地 API 已实现活动、主题、站点配置、功能策略、创建、公开读取、主人读取、恢复和凭证轮换。创建、权限哈希、统计和幂等记录在 D1 batch 中原子写入。重复请求不会重发恢复令牌，响应丢失且没有有效管理会话时返回 `RECOVERY_UNAVAILABLE`。同一浏览器可用按日历命名的 host-only 会话 Cookie 分别管理多个日历。
- 新增 `0002_calendar_operations.sql`。商业配置含站点及活动范围、模式、功能价格和广告列表，并支持本地运营命令的版本检查、审计、原子更新及回滚。支付适配器禁用，生产配置遇到测试支付模式回退免费，既有日历的读取不引用当前价格。创建与恢复采用 D1 固定时间窗，保存短期 HMAC 标识。
- 验证通过 `pnpm lint`、`pnpm typecheck`、`pnpm test`（19 项）、`pnpm build`、`pnpm test:e2e`（5 项）。本地迁移及 seed 通过。另用隔离临时库，经 Web Worker、API Worker 和 D1 验证实际 HTTP 创建 8 格、幂等重试、恢复、轮换及旧凭证失效，以及运营命令更新和回滚。
- T01、T02、T05、T10–T12 和 T23 在对应测试中通过。T03、T16 的公开摘要与同源防护，以及 T39–T48 中的 D2 商业配置、支付禁用、故障回退和历史日历可读性已覆盖相应部分。礼物打开、广告脚本与同意流程、完整跨节日演练及清理调度安排在后续阶段。未部署远程环境。
- 首期继续使用临时开发域名。staging 和生产环境的限流 HMAC 由运营注入，真实 Turnstile 与供应商故障降级待 D6。

## 2026-12-03 V1.3 规格更新

- 用户提供 [V1.3 最终开发规格](Festival_With_Friends_Development_Spec.md)，明确所有收费项目必须能由后台逐项配置为免费或收费。V1.0 保留为历史基线。
- 首期以默认免费、受保护脚本配置、服务端统一权益判定及模拟策略验收为准。完整版后台和获批准后的真实扣款按第 20 节后置。候选商品定价未获确认。
- 同时纳入一期的新增项目为单一主域名、节日路由、广告白名单与同意管理、本地分享海报、至少 10 种礼盒、5 种动画和 3 套新年主题。建议保留期为 365 天，正式政策与清理调度待上线前确认。验收范围调整为 T01–T48。

## 2026-12-03 D1 开发与决策

- 用户在提供 V1.3 之前曾确认延续 V1.0。
- 用户确认活动版本和日历配额快照、活动配置选择解锁模式及当地截止边界、日历描述仅主人可见。暂停、关闭和不允许匿名分别提供明确错误。
- 用户补充外部服务与成本要求。已写入项目规则和实施计划，适用于后续阶段。Turnstile 的故障降级待 D6 前确认。

### D1 验收结果

- 根据 Drizzle schema 生成初始 migration，匹配 12 张表；赠送守卫和计数使用单独的 SQL migration。重复运行 Drizzle 生成检查未发现 schema 漂移。
- 在 SQLite 验证跨站外键、重复占格回滚、配置配额以及删除礼物后配额保留。同样的约束随后在 workerd 本地 D1 中复验。
- 版本锁已生成。Next 16.4.5 满足 OpenNext 的 peer 范围，采用 ESLint 10.16.0 和 TypeScript ESLint 8.74.0，保持 pnpm 依赖发布时间校验。npm 三个大包触发默认下载超时，经分段获取并与正式完整性校验值匹配后临时走回环缓存安装；恢复默认源配置后的冻结离线安装通过。

- `pnpm lint`、`pnpm typecheck`、`pnpm test`（4 项）、`pnpm build`、`pnpm test:e2e`（3 项）通过。测试和预览使用本地 workerd 与本地 D1。
- `pnpm db:migrate:local` 首次成功应用 0000 和 0001，第二次无待迁移；`pnpm db:seed:local` 连续两次成功。D1 batch 验证创建回滚、触发器回滚、配置配额和拒绝原因。
- 本地 E2E 验证 Next.js SSR、静态资源、Web → Hono 私有 RPC → D1、两站读取及未知 host/伪造站点头。覆盖 T11/T16/T23 的 D1 基础，完整业务用例在业务阶段复验。同一主域名下两节日切换按 V1.3 在后续阶段验证。
- 两个 Wrangler dry-run 仅在本地生成 Worker 包，Web 为 855.83 KiB gzip，API 为 51.21 KiB gzip。本轮没有远程部署、真实广告或收费服务调用。

## 2026-12-03 项目初始化

| 用户确认或要求 | 已落实及后续 |
| --- | --- |
| 完整读取规格，以 V1.0 为开发基线 | 阅读第 1–18 节。将唯一原稿 `docs/Festival_With_Friends_Development_Spec.md` 改为规格要求的 `docs/DEVELOPMENT_SPEC.md`。保留原文和原始文件哈希。 |
| 先做需求分析、本地检查、项目初始化并给出具体实施计划 | 初始化本地 `main`、pnpm 工作区、一期目录、Node/pnpm 版本约束、环境变量样板及忽略规则。见 [实施计划](IMPLEMENTATION_PLAN.md)。 |
| 记录项目沟通、协作规则与经验；遵守 SEO 建站手册 | 已建立 [AGENTS.md](../AGENTS.md)、[memory.md](../memory.md) 和本进度文档。读取提供的 RTF 性能案例，纳入移动首屏、第三方脚本与可访问性验收。 |
| 按 D1–D7 分阶段推进，测试后更新进度，节日配置化 | 已分解阶段任务、通过标准与 T01–T24 的覆盖。记录 SQL 草案的配额硬编码、日期模式、API 字段及 Cron 差异，待用户确认。 |
| 限定一期；重要技术决策先确认；生产和付费需授权 | 本次仅修改本地项目，无远程仓库、云资源、生产部署或付费操作。 |

### 本地检查

| 检查 | 结果 |
| --- | --- |
| 主机及工具 | macOS 26.6.2 arm64，Git 2.39.3，原有 Node 24.6.0、npm 11.6.2、pnpm 11.25.0、Corepack 0.34.0。原有 Node 安装保留。 |
| 仓库专用运行时 | Node 官方 macOS arm64 包通过 SHA-256，已安装至忽略目录 `.local-tools/`。Corepack 已固定 pnpm 11.25.0；`pnpm install --offline --frozen-lockfile` 通过，`pnpm exec node` 返回 v24.23.0 arm64。 |
| 本地数据库依赖 | Docker 29.5.2 和 Compose 5.1.4 在 PATH，daemon 未运行。Wrangler 尚未加入项目，D1 使用其 workerd 模拟环境。Docker、PostgreSQL、Redis 无需启动。 |
| npm 兼容性 | 授权后从 npm 官方注册表读取依赖版本及 peer 范围。Next 16.5.0 与 Wrangler 4.170.0 落入 OpenNext 1.20.19 的 peer 范围。D1 以真实构建及 workerd smoke test 确认运行时兼容性。 |
| 规格完整性 | 18 节，SHA-256 为 `6b2464f5f3774ebf9450e026aa59e99e220a186d3dade9615505ebeee0fce939`。 |
| SQL 草案预检 | SQLite 3.51.0 内存库创建 12 张表和 2 个 trigger，`PRAGMA foreign_keys` 返回 1，`foreign_key_check` 无结果。这次仅加载草案，D1 migration、并发和回滚在后续阶段验证。 |
| 项目保护 | Git 忽略规则已覆盖 `.env.local`、`.dev.vars`、本地工具、构建产物和测试会话文件。 |

### 阶段状态

| 阶段 | 状态 | 交接条件 |
| --- | --- | --- |
| 需求分析与初始化 | 已完成 | 保留本次初始 Git 提交。 |
| D1 工程与数据 | 已完成 | 应用脚手架、依赖锁、D1 migration 和 workerd 全链路已验证。 |
| D2 配置、创建与权限 | 已完成 | 配置、创建、公开与管理读取、恢复、权益策略及本地运营命令已通过本地验收。 |
| D3 页面与主题 | 已完成 | 本地页面、主题和礼盒目录通过浏览器验收。 |
| D4 礼物、管理与举报 | 已完成 | 送礼、解锁、管理、举报和并发通过本地验收。 |
| D5 分享、SEO 和统计 | 已完成 | 本地验收通过；正式域名和账号接入待确认。 |
| D6 安全与配置复用 | 已完成 | 本地安全、同域 14 格、配置快照和隔离清理均通过。 |
| D7 staging 验收及回滚 | 云端功能、回滚和汇总性能目标通过 | 50 人、5 分钟，3,011 次请求无非预期错误，核心 API 汇总 p95 为 703 ms。生产发布待单独审批。 |

V1.3 的 T01–T48 验收证据与待办见 [D7 验收与发布手册](D7_ACCEPTANCE.md)。
