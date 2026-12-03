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
