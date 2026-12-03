# 开发进度与沟通记录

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
| D2 配置、创建与权限 | 待开始 | 采用 V1.3 的节日选择与商业权益接口，保留已确认的日期、配额和公开字段规则。 |
| D3 页面与主题 | 待开始 | D2 通过。 |
| D4 礼物、管理与举报 | 待开始 | D3 通过。 |
| D5 分享、SEO 和统计 | 待开始 | D4 通过。 |
| D6 安全与配置复用 | 待开始 | D5 通过。 |
| D7 staging 验收及回滚 | 待开始 | D6 通过，staging 可用并获授权。 |

V1.3 新增业务测试安排在后续相应阶段，最终按 T01–T48 验收。
