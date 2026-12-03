# Festival With Friends

面向海外用户的节日日历和祝福网站。首期英文新年站，Valentine 配置用于复用验收。

- [项目说明](AGENTS.md)
- [开发基线](docs/DEVELOPMENT_SPEC.md)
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

本轮提供工作区和配置样板。D1 增加 Web/API、Wrangler、本地 D1 migration、CI 及运行和测试命令。D1 全链路在本地 workerd 验证。各环境变量以 `.env.example` 为开发参考，云端密钥由 Wrangler 或 CI 注入。
