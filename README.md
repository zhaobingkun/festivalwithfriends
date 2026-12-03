# Festival With Friends

面向海外用户的节日日历和祝福网站。首期英文新年站，Valentine 配置用于复用验收。

- [项目说明](AGENTS.md)
- [V1.3 开发基线](docs/Festival_With_Friends_Development_Spec.md)
- [D1–D7 实施计划](docs/IMPLEMENTATION_PLAN.md)
- [开发进度与沟通记录](docs/PROGRESS.md)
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

两套 `wrangler.staging.jsonc` 为 staging 配置样板。D7 前补录已获授权的域名、数据库绑定与凭证。当前本地配置和 CI 仅运行本地 Workers 与 D1。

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
