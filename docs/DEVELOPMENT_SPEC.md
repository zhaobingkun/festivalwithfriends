# Festival With Friends --- 总体开发方案与第一阶段详细需求

版本：V1.0 \| 日期：2026-12-03 \| 状态：待确认的开发基线

## 1. 项目目标

面向海外用户的节日社交互动平台：创建倒计时日历、邀请好友赠送匿名或署名祝福、按日期解锁、引导好友创建自己的日历。通过 SEO 和自然分享获客，后续以一次性虚拟礼物及主题付费变现。不依赖 AI API。参考 Advent With Friends 的业务机制，不复制其品牌、素材或代码。

一套代码、一套业务后台、一套数据库、多主题、多域名。首期英文、新年主题；情人节和生日随后上线。域名尚未确定，以下 example.com 均为占位符。

## 2. 产品矩阵与节日配置

  产品                                           格子数 默认解锁     优先级
  ----------------------------- ----------------------- ------------ ------------
  New Year With Friends           8（12月25日至1月1日） 每日         P0
  Valentine With Friends                             14 每日         P0，第二站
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
多个域名 → Cloudflare DNS/CDN → Next.js Web（OpenNext）
                                      ↓ 同源 /api/v1
                               Hono / Workers API
                                      ↓
                            D1 + KV（可选）+ R2（后期）
                                      ↑
                              独立运营后台（第二期）
```

  模块     选型
  -------- -----------------------------------------------------------
  Web      Next.js、TypeScript、Tailwind CSS、shadcn/ui、Motion
  API      Hono、Cloudflare Workers、Zod
  数据     D1、Drizzle ORM；KV 仅用于非敏感配置缓存
  媒体     R2，第三期
  安全     Turnstile、限流、CSP
  国际化   next-intl，首期英文
  统计     GA4、GSC、内部事件统计
  监控     Sentry（可选）、Workers 日志
  后期     Queues、Cron、Google OAuth、Creem（待准入审核）
  工程     pnpm workspace、GitHub Actions、Vitest、Playwright、Codex

Web Worker 通过 service binding 调用 API Worker，浏览器仅访问同源接口。API 不直接信任外部传入的 site_id；Web 根据已登记 hostname 识别站点，并通过内部绑定传递可信站点上下文。未知域名返回 404。先做 OpenNext 与 D1 的部署验证；具体版本由开发时锁定，不假定当前兼容性。

## 4. 阶段范围与计划

第一期：新年站 MVP，7个工作日为目标而非承诺；包含创建、分享、文本礼物、匿名、日期解锁、管理权限、举报、基础统计、SEO、第二主题配置验证。不开发支付、登录、媒体上传、AI、聊天、原生 App、完整后台、多语言。

  日程   交付
  ------ ------------------------------------------
  D1     工程初始化、环境、D1 migration、域名配置
  D2     核心引擎、创建 API、权限与测试
  D3     首页、创建页、日历页、主题
  D4     赠送、解锁、管理、举报
  D5     分享、SEO、统计、移动端
  D6     限流、安全、并发、第二主题验证
  D7     staging 验收、部署、回滚演练

第二期约10天：运营后台、多域名完善、Google登录及恢复、支付、高级礼物、情人节、生日、多语言。第三期约11天：图片/音频/视频、邮件、海报、更多节日、性能优化。总计28工作日的初步估算，不含审核和返工。

## 5. 第一阶段业务规则（实施基线）

-   游客无需注册。创建时输入昵称（1--40 Unicode 字符）、标题（可选，最多80）、主题、IANA 时区、是否允许匿名。描述可选，最多200字符。
-   新年 2027 固定为 2026-12-25 至 2027-01-01（含首尾共8格）。创建日期不改变活动日期；节日结束后禁止新建该期日历，历史日历仍可查看。支持 Daily 和 Festival Day 两种模式。自定义日期暂不向用户开放。
-   解锁时间按创建者确认的时区当地零点计算，创建时转换成 UTC 秒并持久化；使用支持 IANA/DST 的日期库，不使用客户端时钟判断。日历创建后不可修改时区及活动日期。
-   分享页只显示昵称、标题、主题、日期、占用情况，不显示礼物内容或赠送者身份；仅管理者可以读取已到期礼物。未到期内容不得出现在 HTML、API、缓存、OG 或日志中。
-   每格最多一个礼物，好友可选任意未占用格子，包括已到期格子（活动结束前）；提交后不可自行修改。主人可删除礼物并释放格子。活动结束后停止赠送。
-   每位访客每个日历最多成功赠送3次（删除不返还次数）。使用随机访客 cookie 标识及 IP 限流；不承诺能精确识别自然人。文本1--500字符，署名1--40字符，匿名时不保存署名；仅纯文本和 emoji，不渲染 HTML。
-   礼物状态分为占用状态 Empty/Filled、解锁状态 Locked/Available、阅读状态 Opened；Premium 是独立的后期属性。重复打开返回同一内容，不重复计数。
-   管理者可修改昵称、标题、描述、主题、匿名开关、暂停赠送、删除礼物及日历；不能修改历史解锁规则。
-   默认建议保留至活动结束后180天，届时删除；首期上线前确认隐私政策与清理任务。用户可主动删除。备份中的数据按备份周期自然过期。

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
  "giftTypes": ["gift-box", "star", "firework", "letter"],
  "maxGiftsPerVisitor": 3,
  "maxMessageLength": 500,
  "enablePayment": false
}
```

配置须经 Zod 校验；日期范围1--31天；主题和包装必须属于站点允许列表。发布配置版本不可覆盖既有日历的解锁时间。第二站验证使用 Valentine 2027（2月1--14日），不要求首期正式上线。未来扩展 Random、Immediate、Custom Date、Countdown 模式。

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

后期表：users、media_files、products、orders、payment_events、audit_logs；订单与站点关联，支付事件 ID 唯一，媒体与礼物关联。首期不创建无业务用途的空表。

## 10. API 合约

统一 `/api/v1`，JSON UTF-8。成功 `{"data": {...}}`，错误 `{"error":{"code":"SLOT_TAKEN","message":"This gift slot is already filled.","requestId":"..."}}`。敏感响应 `Cache-Control: private, no-store`。所有 ID、字符串、枚举在服务端校验。管理接口需要会话；创建及赠送需要访客标识、限流及按风险验证 Turnstile。下列路径相对于前缀。

  -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  方法/路径                                    请求                                                                           成功响应 data                                             权限
  -------------------------------------------- ------------------------------------------------------------------------------ --------------------------------------------------------- -----------------
  GET /site/config                             无                                                                             name, locale, festival, themes, limits                    公开

  GET /festivals                               无                                                                             items\[\]                                                 公开

  GET /themes                                  无                                                                             items\[\]                                                 公开

  POST /calendars                              nickname,title?,description?,themeId,timezone,allowAnonymous,turnstileToken?   slug,shareUrl,manageUrl,recoveryUrl                       游客，201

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
 "nickname":"Alex", "title":"My New Year Calendar",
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

裂变路径：创建 → 分享 → 好友访问 → 赠送 → 创建自己的日历 → 再分享。K = 平均触达好友数 × 访问率 × 创建转化率。例如8×60%×25%=1.2，仅为理想模型。事件：calendar_created、share_clicked、shared_calendar_viewed、gift_sent、gift_opened、create_from_gift_success。统计不上传昵称、留言、恢复令牌；GA4 按适用地区取得必要同意。

## 12. 安全、隐私、运营

-   创建初始限流建议每 IP 10次/小时，赠送30次/小时，恢复5次/15分钟，举报10次/小时；根据实际误伤调整。使用具备一致性的限流机制，不用 KV 非原子计数作为硬配额。Turnstile 服务端验证，失败拒绝写入。
-   XSS：纯文本转义、CSP；禁止 HTML、外部链接自动执行。CSRF：同源检查、cookie 策略。跨站点权限、越权、令牌泄漏均需测试。
-   举报、暂停及删除能力首期必须具备；完整后台后置，先提供受保护的运营脚本或 Cloudflare Access 管理入口，禁止公开管理员接口。举报不自动展示私密礼物；人工访问应最小化并记录。
-   日志仅保留请求 ID、状态码、耗时等必要字段，不记录祝福、令牌或原始 IP；限流标识使用短期 HMAC。禁止广告或分析脚本读取管理链接。恢复页设置 no-referrer。
-   面向全球用户的隐私、儿童安全、UGC 审核和数据保留政策上线前确认；不主动收集儿童个人信息。匿名不等于绝对不可追踪。
-   每日清理过期会话、幂等记录和到期日历；先 dry-run，再执行。备份恢复流程需演练。

## 13. 商业化及后台（第二期）

一次性付费优先：高级包装 \$0.99、动态礼物 \$1.99、豪华礼物 \$4.99、专属主题 \$2.99、高级日历 \$4.99、自定义背景 \$1.99、纪念保存 \$4.99、视频礼物 \$2.99、全主题 \$9.99。均为待验证建议价格。支付服务商准入、税务、退款、支付签名、回调幂等、权益发放需单独设计。首期不实现支付。

后台：数据看板、站点/域名、节日、主题、日历、用户、举报审核、商品、订单、SEO、管理员权限、操作日志。数据按站点筛选。第三期媒体上传采用 R2、大小与类型限制、内容审核、签名访问；通知和邮件须用户授权。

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

性能初步验收目标：staging 以50并发虚拟用户运行5分钟，非预期错误率低于1%，核心 API p95 低于800ms（记录测试地域及负载），不代表百万用户容量保证。移动端目标 LCP≤2.5s、CLS≤0.1、INP≤200ms；上线后以真实用户数据验证。

## 16. 部署及运维

本地 Mac 使用 Node LTS、pnpm、Wrangler。提供 `pnpm dev`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm test:e2e`、`pnpm build`、`pnpm db:migrate:local`、`pnpm deploy:staging` 等脚本（由 Codex 实现）。开发、staging、production 使用独立 D1、密钥和域名。密钥通过 Wrangler secrets/CI secrets 注入，禁止提交。先执行 staging migration 和 smoke test，再人工批准 production；破坏性迁移需备份及单独审批。回滚使用前一 Worker 版本，数据库采用向前兼容 migration，不盲目回滚数据库。

成本预算：域名 \$10--20/年/个，Workers \$0--5/月起，D1/KV 初期可尝试免费额度，R2 首期不需要，AI API \$0。日1千PV预算 \$0--5/月，1万PV \$5--15，10万PV \$10--50，百万PV \$50--300+。这些不是实时官方报价或容量承诺，实际费用取决于请求、CPU、数据库行读写、缓存及媒体。上线前核对 Cloudflare 当前价格和限制。

## 17. Codex 执行指令

将本文件放在仓库 `docs/DEVELOPMENT_SPEC.md`。以下可直接作为 Codex 首次任务：

``` text
阅读 docs/DEVELOPMENT_SPEC.md，先检查现有仓库、Node/pnpm 环境和 Cloudflare 部署兼容性。
不要覆盖已有代码，不要自行扩大一期范围，不要使用真实生产密钥。
先输出实施计划、技术版本、风险和待确认项，再按 D1-D7 顺序实现。
每个阶段提交可运行代码、migration、测试、README 和变更记录。
核心业务必须服务端鉴权，日期解锁必须服务端校验，赠送必须原子处理。
先完成本地测试及 staging，不得未经批准部署生产或购买域名、开通付费服务。
每阶段执行 lint、typecheck、test、build；失败先修复，不得通过跳过测试掩盖问题。
最后按 T01-T24 输出验收矩阵、实际测试结果、未完成事项、部署与回滚步骤。
```

阶段交付：D1 提交工程和 schema；D2 提交 API/权限及单测；D3 提交移动端页面；D4 提交赠送、解锁、管理及并发测试；D5 提交 SEO 和统计；D6 提交安全和第二站验证；D7 提交 staging 验收报告。每阶段保留 Git commit，更新 docs/PROGRESS.md，记录决策与偏差。

## 18. 待确认决策与限制

-   正式品牌、域名、Logo、主题素材及是否采用多域名或统一主站尚未确定。
-   首期无支付、无注册；恢复令牌丢失的限制需接受。180天保留期、匿名规则、每人3次、500字符、8格及结束后停止赠送为本方案补充的默认决策，可调整。
-   首期只正式上线新年站；情人节用于第二站配置验证。原总体方案中生日自定义日期及随机解锁明确后置。
-   SQL、接口、工期、成本和性能目标均为设计基线，尚未实际运行或验证；Codex 必须进行 migration、兼容性、并发及部署测试。
-   参考产品的用户量和收入不作为本项目预测依据。域名注册状态、关键词搜索量、支付准入及实时云服务价格尚未核验。

**一期完成定义：** 新年日历创建、分享、赠送、定时解锁、管理、举报、SEO 和统计全部可用，T01--T24 通过或有经确认的例外，第二节日配置可复用，staging 可部署且具备回滚方案。
