# 项目经验与踩坑记录

## 2026-12-03 初次接手

- 原始需求文件含 18 节，已按第 17 节归档为 `docs/DEVELOPMENT_SPEC.md`，正文保留。新工作先按 `AGENTS.md` 读取基线和进度。
- macOS arm64 的原有 Node 24.6.0 属于 v24 进入 LTS 前的版本。项目用 `.nvmrc` 固定 LTS 补丁，用 `packageManager` 固定 pnpm。本机原有 pnpm 包装器会调用自带的 Node 24.22.3，切换 PATH 中的 node 仍可能报版本警告，按 README 使用本地 Node 与 Corepack。Docker CLI 已存在，检查时 daemon 未运行；这套架构使用 Wrangler 本地 Workers 和 D1。
- Next 开发服务器运行于 Node。Cloudflare 验收要用 OpenNext 产物在 workerd 运行，并走真实的本地服务绑定和 D1。SQLite 只能先筛查 SQL 草案。
- 草案将每访客赠送上限 3 写在 CHECK 和触发器里。该上限需要成为活动配置并固化到日历，以保留数据库层原子配额和历史行为。对应设计待确认。
- 创建响应可能在数据库提交后丢失。恢复链接只随首次成功响应返回，通过有效会话进入管理页轮换；明文恢复令牌不能存入幂等记录。
- 提供的 RTF 是另一站的 PSI 样本。这里沿用的经验是核查移动首屏关键资源、按同意策略加载统计、验证真实控件语义及焦点。样本分数和指标只属于被测站。
