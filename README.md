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

`pnpm test` 使用独立、内存中的 D1。E2E 使用已构建的 OpenNext Worker 和已 seed 的本地库，测试会自行启动本地预览。说明见 [D1 验证记录](docs/PROGRESS.md)。

两套 `wrangler.staging.jsonc` 为 staging 配置样板。D7 前补录已获授权的域名、数据库绑定与凭证。当前本地配置和 CI 仅运行本地 Workers 与 D1。
