# Festival With Friends --- 总体开发方案与第一阶段详细需求

版本：V1.3 \| 日期：2026-12-03 \| 状态：可配置商业模式最终开发基线

## 1. 项目目标

面向海外用户的节日社交互动平台：创建倒计时日历、邀请好友赠送匿名或署名祝福、按日期解锁、引导好友创建自己的日历。通过 SEO 和自然分享获客，默认所有已上线功能免费，以 Google AdSense 变现；预留可切换收费模式，详见第20节。不依赖 AI API。参考 Advent With Friends 的业务机制，不复制其品牌、素材或代码。

一套代码、一套业务后台、一套数据库、多主题；首期统一主域名，保留多域名扩展。首期英文、新年主题；情人节和生日随后上线。域名尚未确定，以下 example.com 均为占位符。

## 2. 产品矩阵与节日配置

  产品                                           格子数 默认解锁     优先级
  ----------------------------- ----------------------- ------------ ------------
  New Year With Friends           8（12月25日至1月1日） 每日         P0
  Valentine With Friends                             14 每日         P0，第二节日
  Birthday With Friends                         7/14/30 自定义日期   P1
  Lunar New Year With Friends                         7 每日         P1
  Easter With Friends                                 7 每日/随机    P2
  Mother's Day With Friends                           7 节日当天     P2
  Father's Day With Friends                           7 节日当天     P2
  Friendship With Friends                             7 每日         P2
  Diwali With Friends                                 5 每日         P2
  Halloween With Friends                          13/31 每日         P2
  Thanksgiving With Friends                           7 节日当天     P2
  Christmas With Friends                             24 每日         P2
  Custom Countdown                               可配置 自定义       P2

主题：新年采用午夜蓝、金色、烟花；情人节采用玫瑰、爱心、情书；生日采用气球和蛋糕；春节采用虚拟红包（无现金）；复活节采用彩蛋；万圣节采用南瓜和糖果。使用原创或合法授权素材。

## 3. 总体技术架构

``` text
主域名（预留多域名） → Cloudflare DNS/CDN → Next.js Web（OpenNext）
                                      ↓ 同源 /api/v1
                               Hono / Workers API
                                      ↓
                            D1 + KV（可选）+ R2（后期）
                                      ↑
                              独立运营后台（第二期，含商业模式管理）
```

  模块     选型
  -------- -----------------------------------------------------------
  Web      Next.js、TypeScript、Tailwind CSS、shadcn/ui、Motion
  API      Hono、Cloudflare Workers、Zod
  数据     D1、Drizzle ORM；KV 仅用于非敏感配置缓存
  媒体     R2，第二期图片、第三期音视频
  安全     Turnstile、限流、CSP
  国际化   next-intl，首期英文
  统计     GA4、GSC、内部事件统计
  监控     Sentry（可选）、Workers 日志
  后期     Queues、Cron、Google OAuth（可选）
  工程     pnpm workspace、GitHub Actions、Vitest、Playwright、Codex

Web Worker 通过 service binding 调用 API Worker，浏览器仅访问同源接口。API 不直接信任外部传入的 site_id；Web 根据已登记 hostname 识别站点，并通过内部绑定传递可信站点上下文。未知域名返回 404。先做 OpenNext 与 D1 的部署验证；具体版本由开发时锁定，不假定当前兼容性。

## 4. 阶段范围与计划

第一期：新年站 MVP，8–12个工作日为暂定目标而非承诺（含商业配置与权益测试）；包含创建、分享、文本礼物、匿名、日期解锁、管理权限、举报、基础统计、SEO、广告配置与同意管理、第二主题配置验证，以及第19节免费高级视觉功能。实现商业模式配置及统一权益判定，预留支付、商品、订单及权益接口；一期不接入真实支付、不开发积分；首期不开发登录、媒体上传、AI、聊天、原生 App、完整后台、多语言。

  日程   交付
  ------ ------------------------------------------
  D1     工程初始化、环境、D1 migration、域名配置
  D2     核心引擎、创建 API、权限与测试
  D3     首页、创建页、日历页、主题及礼盒组件
  D4     赠送、解锁、管理、举报
  D5     分享及免费海报、SEO、统计、移动端、广告白名单及同意管理
  D6     限流、安全、并发、第二主题验证
  D7     staging 验收、部署、回滚演练
  D8–D12  视觉素材补齐、动画及无障碍测试、商业模式与权益验收（按需）

第二期：商业模式管理后台（支付对接仅在负责人批准后实施）、运营后台、情人节、生日（含自定义日期）、公开免费工具、多语言及可选登录恢复。第二期同时增加图片祝福、自定义背景和豪华礼盒。第三期：音频/视频、邮件、纪念册下载、更多节日、性能优化。后两期重新估算，不沿用原28天总工期。AdSense 审核时间不计入开发工期。

## 5. 第一阶段业务规则（实施基线）

-   游客无需注册。创建时输入昵称（1--40 Unicode 字符）、标题（可选，最多80）、主题、IANA 时区、是否允许匿名。描述可选，最多200字符。
-   新年 2027 固定为 2026-12-25 至 2027-01-01（含首尾共8格）。创建日期不改变活动日期；节日结束后禁止新建该期日历，历史日历仍可查看。支持 Daily 和 Festival Day 两种模式。自定义日期暂不向用户开放。
-   解锁时间按创建者确认的时区当地零点计算，创建时转换成 UTC 秒并持久化；使用支持 IANA/DST 的日期库，不使用客户端时钟判断。日历创建后不可修改时区及活动日期。
-   分享页只显示昵称、标题、主题、日期、占用情况，不显示礼物内容或赠送者身份；仅管理者可以读取已到期礼物。未到期内容不得出现在 HTML、API、缓存、OG 或日志中。
-   每格最多一个礼物，好友可选任意未占用格子，包括已到期格子（活动结束前）；提交后不可自行修改。主人可删除礼物并释放格子。活动结束后停止赠送。
-   每位访客每个日历最多成功赠送3次（删除不返还次数）。使用随机访客 cookie 标识及 IP 限流；不承诺能精确识别自然人。文本1--500字符，署名1--40字符，匿名时不保存署名；仅纯文本和 emoji，不渲染 HTML。
-   礼物状态分为占用状态 Empty/Filled、解锁状态 Locked/Available、阅读状态 Opened；默认所有已上线包装及主题免费；通过统一权益服务判定，不硬编码收费。重复打开返回同一内容，不重复计数。
-   管理者可修改昵称、标题、描述、主题、匿名开关、暂停赠送、删除礼物及日历；不能修改历史解锁规则。
-   默认建议保留至活动结束后365天，届时删除；首期上线前确认隐私政策与清理任务。用户可主动删除。备份中的数据按备份周期自然过期。

## 6. 页面与交互

  ---------------------------------------------------------------------------------------------
  路由                                 页面及验收
  ------------------------------------ --------------------------------------------------------
  /                                    Hero、创建 CTA、示例日历、三步教程、主题、FAQ、页脚

  /create                              表单、时区确认、预览、提交状态、防重复提交

  /c/\[slug\]                          公开分享日历、占用状态、赠送入口、举报、创建自己的日历

  /c/\[slug\]/gift/\[slot\]            选择署名/匿名、祝福、包装、提交、成功后裂变 CTA

  /manage/\[slug\]                     管理日历、打开礼物、分享、删除、暂停赠送

  /recover                             输入或粘贴恢复链接，恢复管理会话

  /themes                              主题预览

  /how-it-works、/faq                  教程及常见问题

  /about、/contact、/privacy、/terms   基础信任与合规页面

  /new-year-countdown-calendar         独立搜索意图落地页

  /robots.txt、/sitemap.xml            按站点生成
  ---------------------------------------------------------------------------------------------

首页文案示例：Countdown to 2027 with your friends. Create your own calendar and receive a little surprise every day. CTA: Create My Calendar.

赠送成功：Your surprise has been delivered! Want to receive surprises from your own friends? Create your own calendar for free.

移动端优先，320px 起无横向滚动，礼物格子自适应，键盘可操作，焦点可见，动画尊重 prefers-reduced-motion。加载、空状态、错误、过期、暂停、格子已被抢占均有明确反馈。分享优先 Web Share API，降级复制链接；WhatsApp、Telegram、X、Facebook 可用分享链接；Instagram/TikTok 仅提供复制或海报，不假设可直接发布。二维码可选。

## 7. 权限与恢复

公开 slug 使用至少128位安全随机数。创建后生成256位随机恢复令牌，仅展示一次，恢复链接使用 URL fragment，客户端 POST 交换会话后清除 fragment。数据库只保存令牌 SHA-256 哈希；不记录明文。管理会话使用 Secure、HttpOnly、SameSite=Lax cookie，服务端存储哈希和过期时间（建议30天）。恢复凭证可轮换并撤销旧会话；丢失凭证且无有效会话时首期无法恢复，创建成功页必须明确提醒保存。所有写接口检查 Origin、站点和权限；管理会话禁止跨站点使用。恢复接口限流。公开链接不是管理凭证。

## 8. 配置引擎

``` json
{
  "siteKey": "new-year",
  "domain": "example.com",
  "locale": "en",
  "festival": "new-year",
  "year": 2027,
  "startDate": "2026-12-25",
  "endDate": "2027-01-01",
  "unlockMode": "daily",
  "unlockTime": "00:00",
  "theme": "midnight-gold",
  "giftTypes": ["gift-box", "star", "firework", "letter", "gold-box", "silver-box", "ribbon-box", "confetti-box", "heart-box", "snow-box"],
  "themeKeys": ["midnight-gold", "fireworks-night", "winter-silver"],
  "maxGiftsPerVisitor": 3,
  "maxMessageLength": 500,
  "adsEnabled": false
}
```

配置须经 Zod 校验；日期范围1--31天；主题和包装必须属于站点允许列表。发布配置版本不可覆盖既有日历的解锁时间。第二节日验证使用 Valentine 2027（2月1--14日），不要求首期正式上线。未来扩展 Random、Immediate、Custom Date、Countdown 模式。

## 9. 数据库设计与首期 SQL

以下为 D1 SQLite 初始 migration 草案，开发时需通过本地及 staging migration 测试。时间戳统一 UTC Unix 秒；日期为 ISO 日期；ID 由服务端生成。外键及唯一约束必须启用并验证。跨站点读取通过站点与日历关联过滤。

``` sql
PRAGMA foreign_keys = ON;
CREATE TABLE sites (
 id TEXT PRIMARY KEY, site_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 locale TEXT NOT NULL DEFAULT 'en', active INTEGER NOT NULL DEFAULT 1,
 config_json TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE site_domains (
 hostname TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id),
 is_primary INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE festivals (
 id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id),
 festival_key TEXT NOT NULL, year INTEGER NOT NULL, start_date TEXT NOT NULL,
 end_date TEXT NOT NULL, unlock_mode TEXT NOT NULL CHECK(unlock_mode IN ('daily','festival_day')),
 config_json TEXT NOT NULL, UNIQUE(site_id,festival_key,year)
);
CREATE TABLE themes (
 id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id),
 theme_key TEXT NOT NULL, config_json TEXT NOT NULL, UNIQUE(site_id,theme_key)
);
CREATE TABLE calendars (
 id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id),
 festival_id TEXT NOT NULL REFERENCES festivals(id), theme_id TEXT NOT NULL REFERENCES themes(id),
 slug TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL, title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL,
 start_date TEXT NOT NULL, end_date TEXT NOT NULL, closes_at INTEGER NOT NULL,
 allow_anonymous INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'active'
 CHECK(status IN ('active','paused','disabled')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX calendars_site_created ON calendars(site_id,created_at);
CREATE TABLE calendar_slots (
 id TEXT PRIMARY KEY, calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
 slot_no INTEGER NOT NULL, local_date TEXT NOT NULL, unlock_at INTEGER NOT NULL,
 UNIQUE(calendar_id,slot_no)
);
CREATE TABLE gifts (
 id TEXT PRIMARY KEY, slot_id TEXT NOT NULL UNIQUE REFERENCES calendar_slots(id) ON DELETE CASCADE,
 visitor_hash TEXT NOT NULL, sender_name TEXT, is_anonymous INTEGER NOT NULL,
 message TEXT NOT NULL, gift_type TEXT NOT NULL,
 moderation_status TEXT NOT NULL DEFAULT 'visible' CHECK(moderation_status IN ('visible','hidden')),
 opened_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE gift_quotas (
 calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
 visitor_hash TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND 3),
 PRIMARY KEY(calendar_id,visitor_hash)
);
CREATE TABLE calendar_access (
 id TEXT PRIMARY KEY, calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('recovery','session')),
 expires_at INTEGER, revoked_at INTEGER, created_at INTEGER NOT NULL
);
CREATE INDEX access_calendar ON calendar_access(calendar_id);
CREATE TABLE reports (
 id TEXT PRIMARY KEY, calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
 gift_id TEXT REFERENCES gifts(id) ON DELETE SET NULL, reason TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL
);
CREATE INDEX reports_status ON reports(status,created_at);
CREATE TABLE daily_stats (
 site_id TEXT NOT NULL REFERENCES sites(id), day TEXT NOT NULL,
 event_name TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(site_id,day,event_name)
);
CREATE TABLE idempotency_keys (
 site_id TEXT NOT NULL REFERENCES sites(id), scope TEXT NOT NULL, key_hash TEXT NOT NULL,
 request_hash TEXT NOT NULL, resource_id TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(site_id,scope,key_hash)
);
```

创建日历及全部格子使用 D1 原子 batch。赠送礼物必须原子完成格子唯一占用和配额更新，推荐使用 SQLite trigger 在插入礼物时校验状态、截止时间、配额并增加计数；任何失败回滚整个语句。不得采用先查询再无条件插入。以下触发器作为实现基线：

``` sql
CREATE TRIGGER gift_guard BEFORE INSERT ON gifts BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM calendar_slots s JOIN calendars c ON c.id=s.calendar_id
  WHERE s.id=NEW.slot_id AND c.status='active' AND c.closes_at>unixepoch()
  AND (NEW.is_anonymous=0 OR c.allow_anonymous=1)
 ) THEN RAISE(ABORT,'CALENDAR_CLOSED') END;
 SELECT CASE WHEN EXISTS (
  SELECT 1 FROM gift_quotas q JOIN calendar_slots s ON s.calendar_id=q.calendar_id
  WHERE s.id=NEW.slot_id AND q.visitor_hash=NEW.visitor_hash AND q.used>=3
 ) THEN RAISE(ABORT,'GIFT_LIMIT') END;
END;
CREATE TRIGGER gift_count AFTER INSERT ON gifts BEGIN
 INSERT INTO gift_quotas(calendar_id,visitor_hash,used)
 SELECT calendar_id,NEW.visitor_hash,1 FROM calendar_slots WHERE id=NEW.slot_id
 ON CONFLICT(calendar_id,visitor_hash) DO UPDATE SET used=used+1;
END;
```

后期表：users、media_files、audit_logs；媒体与礼物关联。广告配置使用 sites.config_json，按需扩展广告配置表。首期增加第20节商业配置表；支付相关表在批准支付实施后迁移，不创建无业务用途的空表。

## 10. API 合约

统一 `/api/v1`，JSON UTF-8。成功 `{"data": {...}}`，错误 `{"error":{"code":"SLOT_TAKEN","message":"This gift slot is already filled.","requestId":"..."}}`。敏感响应 `Cache-Control: private, no-store`。所有 ID、字符串、枚举在服务端校验。管理接口需要会话；创建及赠送需要访客标识、限流及按风险验证 Turnstile。下列路径相对于前缀。

  -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  方法/路径                                    请求                                                                           成功响应 data                                             权限
  -------------------------------------------- ------------------------------------------------------------------------------ --------------------------------------------------------- -----------------
  GET /site/config                             无                                                                             name, locale, festivals, themes, limits, adsConfig                    公开

  GET /festivals                               无                                                                             items\[\]                                                 公开

  GET /themes                                  无                                                                             items\[\]                                                 公开

  POST /calendars                              festivalId,nickname,title?,description?,themeId,timezone,allowAnonymous,turnstileToken?   slug,shareUrl,manageUrl,recoveryUrl                       游客，201

  GET /calendars/:slug                         无                                                                             nickname,title,description,theme,dates,status,slots\[\]   公开

  GET /calendars/:slug/slots                   无                                                                             items\[{id,slotNo,localDate,filled}\]                     公开

  GET /manage/:slug                            无                                                                             calendar,slots\[{id,filled,unlockAt,opened}\]             主人

  PATCH /calendars/:slug                       nickname?,title?,description?,themeId?,allowAnonymous?,status?                 calendar                                                  主人

  DELETE /calendars/:slug                      无                                                                             deleted:true                                              主人

  POST /calendars/:slug/gifts                  slotId,senderName?,anonymous,message,giftType,turnstileToken?                  giftId,slotId                                             游客，201

  POST /calendars/:slug/slots/:slotId/open     无                                                                             message,senderName,anonymous,giftType,openedAt            主人

  DELETE /calendars/:slug/slots/:slotId/gift   无                                                                             deleted:true                                              主人

  POST /reports                                slug,giftId?,reason                                                            reportId                                                  游客，201

  POST /auth/recover                           slug,token                                                                     manageUrl                                                 恢复凭证

  POST /auth/rotate                            slug                                                                           recoveryUrl                                               主人

  POST /events                                 eventName,slug?                                                                accepted:true                                             游客，限流
  -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

创建与赠送支持 Idempotency-Key，重复请求不重复写入；相同 key 不同 payload 返回409。创建重试若原始恢复令牌已无法返回，则通过仍有效的管理会话进入管理页并轮换恢复令牌；不得为重试而明文保存恢复令牌。无会话且响应丢失时提示重新创建。幂等记录清理建议24小时。统计事件仅接受白名单，关键创建/赠送/首次打开由服务端记录，不信任客户端计数。

### 10.1 创建示例

``` json
{
 "festivalId":"new-year-2027", "nickname":"Alex", "title":"My New Year Calendar",
 "themeId":"midnight-gold", "timezone":"America/Los_Angeles",
 "allowAnonymous":true
}
```

``` json
{"data":{"slug":"opaque-random-slug","shareUrl":"https://example.com/c/opaque-random-slug","manageUrl":"https://example.com/manage/opaque-random-slug","recoveryUrl":"https://example.com/recover#token=opaque-token&slug=opaque-random-slug"}}
```

### 10.2 赠送与解锁示例

``` json
{"slotId":"slot-id","anonymous":true,"message":"Happy New Year!","giftType":"star"}
```

解锁成功：`{"data":{"message":"Happy New Year!","senderName":null,"anonymous":true,"giftType":"star","openedAt":1798185600}}`。首次打开时间仅为示例值。

  HTTP   错误码                              场景
  ------ ----------------------------------- --------------------------
  400    INVALID_INPUT                       字段或时区不合法
  401    AUTH_REQUIRED / INVALID_TOKEN       缺少权限或恢复凭证错误
  403    GIFT_LOCKED / FORBIDDEN             未到解锁时间或权限不足
  404    NOT_FOUND                           不存在或跨站点资源
  409    SLOT_TAKEN / IDEMPOTENCY_CONFLICT   格子冲突或重复请求不一致
  410    CALENDAR_CLOSED                     活动结束
  409    CALENDAR_PAUSED                     暂停赠送
  429    GIFT_LIMIT / RATE_LIMITED           配额或限流
  503    SERVICE_UNAVAILABLE                 暂时故障

## 11. SEO 与增长

首页及内容页 SSR/SSG，独立 title、description、canonical、OG、Twitter Card、适用 JSON-LD、站点 sitemap、robots、GSC 和 GA4。后续多语言 hreflang。用户日历、管理、恢复页面 noindex，不进入 sitemap；不要用 robots 禁止抓取来替代 noindex。私人页面不缓存，OG 不含留言。避免多个域名仅替换节日名形成低价值门页。

候选词：new year with friends、new year countdown calendar、new year wishes calendar、valentine advent calendar、valentine countdown calendar、birthday countdown calendar、virtual easter egg hunt、halloween advent calendar、secret message box。上线前通过 Ahrefs/GSC 验证搜索意图和竞争，不承诺排名。

裂变路径：创建 → 分享 → 好友访问 → 赠送 → 创建自己的日历 → 再分享。K = 平均触达好友数 × 访问率 × 创建转化率。例如8×60%×25%=1.2，仅为理想模型。事件：calendar_created、share_clicked、shared_calendar_viewed、gift_sent、gift_opened、create_from_gift_success。统计不上传昵称、留言、恢复令牌；GA4 按适用地区取得必要同意；私人及管理页面不加载第三方统计脚本。

## 12. 安全、隐私、运营

-   创建初始限流建议每 IP 10次/小时，赠送30次/小时，恢复5次/15分钟，举报10次/小时；根据实际误伤调整。使用具备一致性的限流机制，不用 KV 非原子计数作为硬配额。Turnstile 服务端验证，失败拒绝写入。
-   XSS：纯文本转义、CSP；禁止 HTML、外部链接自动执行。CSRF：同源检查、cookie 策略。跨站点权限、越权、令牌泄漏均需测试。
-   举报、暂停及删除能力首期必须具备；完整后台后置，先提供受保护的运营脚本或 Cloudflare Access 管理入口，禁止公开管理员接口。举报不自动展示私密礼物；人工访问应最小化并记录。
-   日志仅保留请求 ID、状态码、耗时等必要字段，不记录祝福、令牌或原始 IP；限流标识使用短期 HMAC。禁止广告或分析脚本读取管理链接。恢复页设置 no-referrer。
-   面向全球用户的隐私、儿童安全、UGC 审核和数据保留政策上线前确认；不主动收集儿童个人信息。匿名不等于绝对不可追踪。
-   每日清理过期会话、幂等记录和到期日历；先 dry-run，再执行。备份恢复流程需演练。

## 13. 可配置商业模式、AdSense 与运营后台

### 13.1 强制商业约束

- 默认 ADS_ONLY，全部已上线功能、主题、虚拟礼物免费；首期实现统一权限判定和模式配置，不接入支付 SDK，不开发积分或订阅。支付相关模块按第20节预留。
- 首发唯一商业变现渠道为 Google AdSense；未来可经批准开启一次性收费。广告未审核通过或被限制时，核心功能仍正常运行。
- 核心业务禁止依赖外部 AI API；祝福语采用本地模板，素材使用原创或合法授权资源，海报采用 Canvas/SVG，内容审核采用规则、举报及人工处理。未经负责人批准不得接入收费第三方服务；可选服务必须可关闭。

### 13.2 广告页面白名单与隐私

| 页面 | 广告策略 |
|---|---|
| 首页、公开节日落地页 | 内容充分且审核通过后手动广告位，建议1–2处 |
| 原创教程、祝福语、礼物创意、公开免费工具 | 内容充分且审核通过后手动广告位，建议1–3处 |
| 创建、私人日历、好友留言、解锁、成功页、恢复、管理、错误页 | 禁止加载广告脚本及广告位 |

默认关闭广告；生产环境按站点及明确路由白名单启用，未知路由默认禁止。广告不得紧贴礼物格子、分享、提交等交互控件，不诱导点击、不自动刷新广告、不使用全站自动广告。预留广告空间防止布局跳动；广告被拦截或加载失败不影响功能。不得将昵称、留言、私人链接、令牌传给广告或统计服务。

接入 Google 认证且适用的 CMP，按地区及适用规则处理同意、拒绝和撤回；在满足广告加载条件前不请求广告。开发及 staging 不加载真实广告。配置 ads.txt（仅使用实际账号提供的记录）、隐私政策、Cookie 说明和同意设置入口。上线前核对 Google 最新政策及审核要求，不保证审核通过。

广告配置使用站点级开关、publisher ID、slot ID、路由白名单；默认关闭，可紧急停用。监控异常来源、机器人流量、广告页面 PV 与 AdSense 报告；不购买低质流量、不自行点击广告、不要求用户点击。异常时停用相关广告并排查。广告收入以实际报告为准；假设每日10万全站 PV、30%可投放页面、页面 RPM $3，则约 $90/日，仅为情景测算。

### 13.3 主域名与公开工具

主域名采用 /new-year、/valentine、/birthday 等独立节日入口，保留原首页和 /c/[slug] 私人分享路由；日历创建按已验证的 festivalId 选择节日，服务端校验其属于当前站点。首期正式开放新年，情人节用于配置验收，生日后续开放。候选公开工具：新年/生日/情人节倒计时、祝福语模板随机生成、在线贺卡、虚拟红包、Secret Santa 抽签、邀请函；首期优先新年倒计时及原创祝福语，其余后置。工具不得依赖 AI，私人交互结果不投广告。

### 13.4 运营后台

首期使用受保护的配置及运营脚本；第二期后台包括商业模式与功能定价管理、数据看板、站点/域名、节日、主题、日历、举报审核、SEO、广告配置及流量异常监控、管理员权限和操作日志。数据按站点及节日筛选。第二期图片及第三期音视频上传采用 R2、大小与类型限制、内容审核、签名访问；通知和邮件须用户授权。

## 14. 代码目录

``` text
festival-with-friends/
  apps/web/           # app, components, features, messages, public
  apps/api/           # routes, services, middleware, validators
  apps/admin/         # 第二期
  packages/database/
  packages/calendar-engine/
  packages/theme-engine/
  packages/festival-config/
  packages/seo/
  packages/ui/
  packages/shared/
  packages/types/
  configs/sites/
  configs/festivals/
  configs/themes/
  migrations/
  tests/
  scripts/
  docs/
  .github/workflows/
  pnpm-workspace.yaml
  README.md
  AGENTS.md
  .env.example
```

## 15. 测试与验收

  编号   用例                        预期
  ------ --------------------------- ------------------------------------
  T01    游客创建新年日历            8格、随机 slug、管理会话和恢复链接
  T02    非法时区/超长昵称           400，无写入
  T03    公开页查看已填格子          无留言、署名、管理凭证
  T04    解锁前1秒/恰好零点          前者403，后者成功
  T05    洛杉矶/东京及 DST 测试      UTC 转换正确
  T06    20个请求同时赠送同一格      仅1个成功
  T07    同一访客并发赠送4个不同格   最多3个成功
  T08    重试相同幂等键              无重复礼物及计数
  T09    匿名关闭后匿名提交          拒绝
  T10    公开访客调用管理及解锁      401/403，无数据泄露
  T11    A站访问B站 slug/会话        404或拒绝
  T12    恢复令牌轮换                旧令牌及旧会话失效
  T13    删除礼物                    格子释放，赠送配额不返还
  T14    删除日历                    关联数据删除，公开页不可访问
  T15    暂停/活动结束后赠送         拒绝
  T16    XSS、CSRF、伪造站点头       无执行、无越权
  T17    Turnstile失败/超限          拒绝写入
  T18    举报及运营处理              可追踪、可隐藏违规内容
  T19    手机320/390px、桌面         无溢出，分享及键盘交互正常
  T20    sitemap/canonical/noindex   站点正确，私人页不索引
  T21    第二主题配置                不改核心业务代码即可渲染14格
  T22    重复打开                    首次时间不变，统计不重复
  T23    数据库失败                  无部分创建或配额残留
  T24    回滚及恢复演练              应用恢复，数据完整

新增广告与成本验收：

| 编号 | 用例 | 预期 |
|---|---|---|
| T25 | 私人、管理、错误及未知路由 | 不加载广告脚本、不请求广告 |
| T26 | 广告开关关闭、未审核或 staging | 无真实广告请求，核心功能正常 |
| T27 | 同意拒绝、撤回及地区规则 | 按适用规则停止或限制请求，不泄露私人信息 |
| T28 | 广告加载失败及移动端布局 | 核心功能可用，无误点击布局 |
| T29 | 依赖与网络请求审计 | 无 AI API、支付 SDK 或未经批准的收费服务 |
| T30 | 同一主域名切换节日 | 节日归属校验正确，独立 SEO URL，广告白名单正确 |

性能初步验收目标：staging 以50并发虚拟用户运行5分钟，非预期错误率低于1%，核心 API p95 低于800ms（记录测试地域及负载），不代表百万用户容量保证。移动端目标 LCP≤2.5s、CLS≤0.1、INP≤200ms；上线后以真实用户数据验证。

## 16. 部署及运维

本地 Mac 使用 Node LTS、pnpm、Wrangler。提供 `pnpm dev`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm test:e2e`、`pnpm build`、`pnpm db:migrate:local`、`pnpm deploy:staging` 等脚本（由 Codex 实现）。开发、staging、production 使用独立 D1、密钥和域名。密钥通过 Wrangler secrets/CI secrets 注入，禁止提交。先执行 staging migration 和 smoke test，再人工批准 production；破坏性迁移需备份及单独审批。回滚使用前一 Worker 版本，数据库采用向前兼容 migration，不盲目回滚数据库。

成本预算：域名 \$10--20/年/个，Workers \$0--5/月起，D1/KV 初期可尝试免费额度，R2 首期不需要，AI API \$0。日1千PV预算 \$0--5/月，1万PV \$5--15，10万PV \$10--50，百万PV \$50--300+。这些不是实时官方报价或容量承诺，实际费用取决于请求、CPU、数据库行读写、缓存及媒体。上线前核对 Cloudflare 当前价格和限制。

## 17. Codex 执行指令

将本文件放在仓库 `docs/DEVELOPMENT_SPEC.md`。以下可直接作为 Codex 首次任务：

``` text
阅读 docs/DEVELOPMENT_SPEC.md，先检查现有仓库、Node/pnpm 环境和 Cloudflare 部署兼容性。
不要覆盖已有代码，不要自行扩大一期范围，不要使用真实生产密钥。
先输出实施计划、技术版本、风险和待确认项，再按 D1-D7（必要时 D8-D12）顺序实现。
默认 ADS_ONLY；实现第20节模式配置及统一权益服务，首期不接入真实支付；禁止积分、外部 AI API 及未经批准的收费服务。
广告默认关闭，仅公开内容白名单允许加载，私人页面严禁广告；实现同意管理及紧急停用。
按第19节实现高级功能，默认免费；收费策略仅由第20节统一服务判定；媒体上传严格按阶段执行。
每个阶段提交可运行代码、migration、测试、README 和变更记录。
核心业务必须服务端鉴权，日期解锁必须服务端校验，赠送必须原子处理。
先完成本地测试及 staging，不得未经批准部署生产或购买域名、开通付费服务。
每阶段执行 lint、typecheck、test、build；失败先修复，不得通过跳过测试掩盖问题。
最后按 T01-T48 输出验收矩阵、实际测试结果、未完成事项、部署与回滚步骤。
```

阶段交付：D1 提交工程和 schema；D2 提交 API/权限及单测；D3 提交移动端页面；D4 提交赠送、解锁、管理及并发测试；D5 提交 SEO、统计、广告白名单及同意管理；D6 提交安全和第二节日验证；D7 提交 staging 验收报告。每阶段保留 Git commit，更新 docs/PROGRESS.md，记录决策与偏差。

## 18. 待确认决策与限制

-   正式品牌、域名、Logo、主题素材尚未确定；统一主域名已确定为首期策略，保留多域名扩展。
-   首期无真实支付、无强制注册；后期支付渠道、价格、退款规则及购买权益恢复机制待批准；恢复令牌丢失的限制需接受。365天保留期、匿名规则、每人3次、500字符、8格及结束后停止赠送为本方案补充的默认决策，可调整。
-   首期只正式上线新年站；情人节用于第二节日配置验证。原总体方案中生日自定义日期及随机解锁明确后置。
-   SQL、接口、工期、成本和性能目标均为设计基线，尚未实际运行或验证；Codex 必须进行 migration、兼容性、并发及部署测试。
-   参考产品的用户量和收入不作为本项目预测依据。域名注册状态、关键词搜索量、AdSense 审核结果及实时云服务价格尚未核验。

**一期完成定义：** 新年日历创建、分享、赠送、定时解锁、管理、举报、SEO、统计、广告配置及隐私同意管理全部可用，T01--T48 通过或有经确认的例外，第二节日配置可复用，staging 可部署且具备回滚方案。


## 19. V1.3 高级功能专项需求（强制实施基线）

高级功能完整保留，默认全部免费；未来通过第20节配置一次性收费。无积分、订阅或观看广告换权益。首发仅 AdSense 变现，私人互动页面禁止广告。下表免费要求均指默认 FREE/ADS_ONLY 模式。

| 功能 | 阶段 | 交付要求 |
|---|---|---|
| 普通及高级礼物包装 | P0 / 一期 | 10–20种，最低10种，含金色、丝带、星光等 |
| 拆礼物动画 | P0 / 一期 | 5–10种，最低5种：烟花、彩带、星光、爱心、飘雪 |
| 节日主题 | P0 / 一期 | 新年3–5套，最低3套；后续每个正式上线节日同样提供3–5套 |
| 标题、祝福语、匿名留言 | P0 / 一期 | 免费编辑及赠送，遵守原字符和配额限制 |
| 分享海报 | P0 / 一期 | Canvas/SVG 本地生成，可下载，不包含私人留言或管理凭证 |
| 豪华礼盒、自定义背景及日历日期 | P1 / 二期 | 免费开放；生日等支持自定义日期，背景上传遵循图片限制 |
| 图片祝福 | P1 / 二期 | 每条最多1张、2MB；校验真实文件类型，清除EXIF |
| 语音及视频祝福 | P2 / 三期 | 语音最长30秒且最多1MB；视频最长15秒且最多5MB；每条礼物最多一个媒体附件 |
| 纪念日历与备份 | P2 / 三期 | 免费下载已解锁祝福；默认活动结束后365天删除，不承诺永久在线保存 |
| 音乐礼物 | P2 / 三期可选 | 仅原创或合法授权的预置音频，不接入AI生成歌曲 |

### 19.1 实现约束

- 礼盒与动画通过配置目录关联：每个 giftType 对应静态素材、可访问名称和 animationKey；动画由礼盒配置决定，首期不增加数据库字段。主题使用现有 themes 表及 config_json；种子数据和站点允许列表必须覆盖最低数量。API 沿用 themeId 和 giftType，服务端拒绝未配置或跨站点值。公开配置只包含非敏感素材信息。
- 动画只在主人成功通过服务端解锁后播放；重复打开仍可查看内容。支持跳过动画、键盘操作和 prefers-reduced-motion，动画失败不得影响阅读。
- 海报仅包含经用户确认的公开昵称、标题、节日、公开分享链接及可选二维码；不加载第三方生成服务。
- 素材采用原创或合法授权资源，记录授权来源；不复制竞争对手素材。禁止外部AI API、收费素材服务及未经批准的第三方服务。
- 后期媒体使用私有 R2、鉴权读取、短期签名链接、上传配额、限流、类型及大小校验、举报与删除机制；未解锁媒体不得公开访问。媒体功能默认关闭，待成本及审核方案确认后上线。365天为建议保留期，首期应实现到期清理及主动删除；三期提供下载备份。
- 首期不实现媒体上传、自定义日期或上传背景。新增视觉工作量使一期目标调整为8–12个工作日，实际以素材准备及测试结果为准。

### 19.2 新增验收用例

| 编号 | 用例 | 预期 |
|---|---|---|
| T31 | 礼盒目录 | 至少10种可选择，全部免费，提交后正确渲染 |
| T32 | 动画目录 | 至少5种可播放，支持跳过及减少动态效果 |
| T33 | 主题目录 | 新年至少3套，切换不影响已有礼物和解锁时间 |
| T34 | 解锁安全 | 动画不能绕过服务端时间及权限校验 |
| T35 | 分享海报 | 可本地下载，仅含公开信息，无令牌或私人留言 |
| T36 | 默认免费权益 | FREE/ADS_ONLY 无支付入口、积分、会员限制或广告换解锁 |
| T37 | 配置校验 | 非法礼盒及跨站主题被拒绝，合法配置正常 |
| T38 | 保留与删除 | 到期清理及主动删除有效，备份按周期过期 |

后期媒体功能另行增加上传、鉴权、配额、删除和成本验收，不纳入一期完成条件。


## 20. V1.3 可配置商业模式与支付扩展（强制实施基线）

### 20.1 模式及优先级

| 模式 | 广告资格 | 收费资格 |
|---|---|---|
| FREE | 否 | 否 |
| ADS_ONLY | 是 | 否 |
| PAID_ONLY | 否 | 是 |
| HYBRID | 是 | 是 |

默认 ADS_ONLY，但广告实际加载仍受第13节审核、环境、同意、白名单及紧急开关约束。配置优先级为平台安全开关 > 站点 > 节日覆盖；节日覆盖不得绕过站点禁止广告或禁止支付的安全开关。未知站点拒绝访问；配置缺失或无效时回退免费、无广告、无支付并报警。功能未上线或媒体开关关闭时，不因免费模式而开放。

首期允许 FREE/ADS_ONLY 切换；PAID_ONLY/HYBRID 可在测试环境使用模拟支付能力验证，生产环境必须在支付、权益恢复、退款、审核和运营审批全部就绪后才允许启用。禁止真实扣款及模拟成功授予生产权益。首期使用受保护运营脚本，无需提前开发完整后台。

### 20.2 功能策略与统一权限服务

每个高级功能使用稳定 featureKey（如 gift.golden、animation.fireworks、theme.newyear.gold、calendar.custom_background）。配置包含 enabled、accessMode（free/paid）、priceMinor、currency、productKey；价格用整数最小货币单位，USD 99 表示 $0.99。默认免费模式覆盖收费策略，但保留原价和收费配置，不批量改写商品。示例价格仅供未来运营评估，不是正式定价。

| 功能 | 候选一次性价格 USD | 默认实际价格 |
|---|---:|---:|
| 黄金礼盒 | 0.99 | 0 |
| 高级动画 | 1.99 | 0 |
| 豪华礼盒 | 4.99 | 0 |
| 高级主题 | 2.99 | 0 |
| 自定义背景 | 1.99 | 0 |
| 视频祝福 | 2.99 | 0 |
| 纪念日历下载 | 4.99 | 0 |

服务端统一 `resolveMonetization(siteId, festivalId)`、`checkFeatureAccess(context, featureKey)`，返回 enabled、allowed、reason、effectivePrice、configVersion。先验证站点、资源归属、身份权限、功能上线及配额，再判断商业权益；免费不能绕过解锁日期或安全限制。创建、修改主题、赠送礼物、导出等所有相关写入接口均调用该服务；前端只负责显示有效策略，不能自行决定价格或授权。已合法创建或赠送的内容在恢复收费后仍可正常阅读、解锁及管理；不得追溯收费。收费权益范围（单礼物、单日历或账号）必须在商品定义中明确。

### 20.3 数据结构与迁移

一期实际 migration：

- `monetization_configs`：id、site_id、scope_key（site 或 festival:<id>）、mode、version、updated_at；UNIQUE(site_id,scope_key)，mode CHECK 四种枚举。
- `feature_configs`：site_id、scope_key、feature_key、enabled、access_mode、price_minor、currency、product_key、version、updated_at；联合唯一键，金额非负，校验节日归属。
- `ad_configs`：site_id、enabled、publisher_id、slots_json、route_allowlist_json、version；广告开关默认 false。
- `audit_logs`：id、site_id、actor_id、action、target_key、before_json、after_json、created_at；不得保存密钥、留言或支付敏感信息。

上述为逻辑 schema，Codex 按现有 ID 类型、外键及 D1 迁移规范实现并测试。配置更新使用版本比较和原子写入；配置缓存必须有明确失效机制，紧急关闭支付和广告不得依赖长期缓存。所有站点隔离，管理员权限最小化。

后期支付获批后新增 migration：

| 表 | 关键字段及约束 |
|---|---|
| products | site_id、product_key、feature_key、scope_type、price_minor、currency、provider_product_id、active；站点内唯一商品键 |
| orders | id、site_id、buyer_subject_id、product_id、target_id、price_minor、currency、config_version、status、provider_order_id、idempotency_key、created_at；供应商订单号及幂等键唯一 |
| payment_events | provider、event_id、order_id、status、received_at、processed_at；provider/event_id 唯一 |
| entitlements | site_id、subject_id、feature_key、scope_type、target_id、order_id、status、granted_at、revoked_at；防重复授予 |

订单金额、币种及商品快照不可因后续改价而修改。购买主体必须具备可靠身份及权益恢复方式；游客 cookie 不能作为唯一长期购买凭证。付费阶段需确认登录或安全恢复方案，不影响免费用户免注册。

### 20.4 API 与支付适配层

一期：`GET /site/config` 增加有效商业模式及公开功能策略；`GET /features` 返回当前节日可用功能和有效价格，不暴露内部配置；受保护运营命令支持读取、校验、更新、回滚配置并记录审计。二期后台提供 `GET/PATCH /admin/monetization`、`GET/PATCH /admin/features`，更新需版本号、管理员鉴权及 CSRF 防护。模式修改失败不产生部分生效状态。

预留 `PaymentProvider` 接口：createCheckout、verifyWebhook、queryPayment、refund（按渠道支持）；首期使用 DisabledPaymentProvider，任何真实支付请求返回 PAYMENT_DISABLED，不加载 SDK。后续支付渠道选用 Waffo Pancake，经负责人批准并验证渠道资格后实现 `POST /orders`、`GET /orders/:id`、`POST /payments/webhook`、`GET /entitlements`。支付金额由服务端读取，禁止信任客户端价格。Webhook 验签、金额币种校验、幂等处理；仅确认支付成功后原子更新订单及权益。回跳页面不得直接授予权益。退款、拒付、失败和重复事件需有状态机及对账流程。

### 20.5 模式切换与历史数据

- 收费转免费：停止新建 checkout，关闭或按渠道能力取消未支付会话；所有已上线功能立即按免费策略开放，保留原价、订单、权益和审计数据。
- 对切换前已创建且随后付款的订单，继续验签及对账，按原合同履行或依已确认退款规则处理；不得吞掉回调或重复扣款。切换前提示运营者处理未结订单。
- 免费转收费：需确认支付就绪、价格、用户告知及历史内容兼容性；仅影响新收费操作，保留已购买权益和既有内容。不得自动扣款。
- 广告开关与支付开关独立，私人页面永远禁止广告。配置变更可回滚，不删除历史数据；退款和数据保留遵守适用规则。
- 完整支付与后台上线后，四种模式可通过配置切换，无需重新部署业务代码；一期尚未接入支付，不能仅靠配置开启真实收费。

### 20.6 工程及验收

新增 `packages/monetization`（策略、权益接口、配置校验）及后期 `packages/payments`（渠道适配）；Web/API 共用类型，服务端为唯一授权来源。首期不引入真实支付依赖。以下用例纳入一期，涉及支付的部分仅用 mock 验证策略或禁用行为；真实支付另行验收。

| 编号 | 用例 | 预期 |
|---|---|---|
| T39 | 默认模式 | ADS_ONLY，全部已上线功能免费；广告未获批时不加载 |
| T40 | FREE 切换 | 无广告、无支付，核心功能正常 |
| T41 | 收费模式未就绪 | 生产拒绝 PAID_ONLY/HYBRID，不产生真实订单 |
| T42 | 四模式策略单测 | 广告及收费资格正确，免费模式覆盖原价但不修改原价 |
| T43 | 站点与节日覆盖 | 配置隔离，节日不能绕过站点安全开关 |
| T44 | 服务端权限 | 篡改前端价格、功能键或跨站资源均不能绕过校验 |
| T45 | 配置并发与回滚 | 版本冲突拒绝，变更审计完整，紧急关闭及时生效 |
| T46 | 历史内容兼容 | 模拟免费转收费后既有礼物仍能正常解锁和管理 |
| T47 | 支付禁用 | 无真实 checkout、SDK、外部支付请求或生产模拟权益 |
| T48 | 故障与隐私 | 无效配置回退安全模式，私人页面无广告，功能不因广告失败中断 |

后期真实支付上线前必须额外验证：验签、重复及乱序 webhook、金额篡改、退款拒付、历史权益恢复、切换期间在途订单、对账及回滚。未通过不得开启收费。新增工作量使一期暂估8–12个工作日；二期支付工期须在渠道确定后另行估算。

### 20.7 版本决策

V1.3 取代 V1.2 的永久禁止收费约束；其余安全、SEO、视觉功能、媒体限制和隐私要求继续有效。默认 ADS_ONLY 不代表广告已获审核；不保证广告收入。外部 AI API 成本仍为零，云资源和未来支付手续费不为零。任何付费服务或真实支付上线须负责人批准。
