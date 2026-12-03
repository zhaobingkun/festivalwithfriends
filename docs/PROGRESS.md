# 开发进度与沟通记录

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
| D1 工程与数据 | 待开始 | 确认实施计划中的首批决策。交付应用脚手架、锁定依赖、D1 migration 和 workerd 全链路验证。 |
| D2 配置、创建与权限 | 待开始 | D1 通过。 |
| D3 页面与主题 | 待开始 | D2 通过。 |
| D4 礼物、管理与举报 | 待开始 | D3 通过。 |
| D5 分享、SEO 和统计 | 待开始 | D4 通过。 |
| D6 安全与配置复用 | 待开始 | D5 通过。 |
| D7 staging 验收及回滚 | 待开始 | D6 通过，staging 可用并获授权。 |

本轮检查初始化环境与原始 SQL 草案。应用 lint、typecheck、test、build 和 T01–T24 暂无可执行的应用代码，应用验收从对应阶段开始逐项记录。
