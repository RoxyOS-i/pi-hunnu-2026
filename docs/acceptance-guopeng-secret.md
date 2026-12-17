# 郭鹏（zgypx228）- secret-scan 验收记录

## 基本信息

- 分支：`homework/zgypx228`（`git switch -c homework/zgypx228 origin/main`）
- 提交：`6975e980a17dc50053cc331eb9ec8e7a01abcf1f`（当前 main）
- 环境：Windows 11 / Node.js v22.23.4 / npm 10.9.9
- 仓库：https://github.com/RoxyOS-i/pi-hunnu-2026
- 负责功能：F3 `/secret-scan` 与安全规则

## 验收命令

```powershell
node --experimental-strip-types .\.pi\extensions\lib\checks.test.mjs

node --experimental-strip-types -e "import('./.pi/extensions/lib/checks.ts').then(async m=>{console.log(m.formatSecrets(await m.scanSecrets('.pi/extensions/lib')).join('\n'))})"
```

```powershell
node --experimental-strip-types -e "import('./.pi/extensions/lib/checks.ts').then(async m=>{console.log((await m.buildRepoMap('.')).lines.join('\n'))})"
```

## 实际输出

### 0. 安装与构建

```text
$ npm install --ignore-scripts --no-audit --no-fund
added 335 packages in 53s

$ npm run build
> tsc -p tsconfig.build.json
...
Built packages\coding-agent\dist\bundle (84 files, 9.4 MiB)
BUILD_EXIT=0
```

构建通过，`packages/coding-agent/dist/cli.js` 可用。`npm install` 会改动 `package-lock.json`，已还原，未纳入提交。

### 1. 自动化测试

```text
checks: 12 assertions passed
```

退出码 0，耗时约 0.1 s，未依赖 Android/浏览器环境。

### 2. `/secret-scan .pi/extensions/lib`

```text
已扫描 2 个文本文件
未发现疑似敏感信息
状态：OK
```

> 与指南记录的「4 个文本文件」不一致，已核实：`scanned` 只统计命中 `TEXT_EXT`（`.ts/.js/.mjs/.json/.md/...`）且能按 UTF-8 读出的文件，`.pi/extensions/lib` 在 `776f747`（功能合并）和当前 `6975e98` 都只有 `checks.ts`、`checks.test.mjs` 两个文件，实际计数 2 才正确。已更正 `docs/practice-08-acceptance.md` 4.3 节。

### 3. `/repo-map`

```text
pi-hunnu-2026/
top-level:
  dirs: .github, .husky, .pi, apps, docs, members, nix, packages, scripts
  files: .gitattributes, .gitignore, .npmrc, AGENTS.md, CONTRIBUTING.md, LICENSE, README.md, SECURITY.md, biome.json, flake.lock, flake.nix, package-lock.json, package.json, pi-test.bat, pi-test.ps1, pi-test.sh, test.sh, tsconfig.base.json
package: pi-monorepo
scripts: build, build:offline, check, check:ts-imports, clean, test, test:scripts, version:patch, ...
workspaces: packages/*, apps/*, packages/chord/test/examples/61-tutorial, packages/coding-agent/examples/extensions/with-deps, packages/coding-agent/examples/extensions/custom-provider-anthropic, packages/coding-agent/examples/extensions/gondolin
packages: agent, ai, chord, codemode, coding-agent, durable, env, evals, mcp, schema, telemetry, tui
apps: p2, p2-mac, p3
```

首行取 `path.basename(root)`：在仓库内以 `.` 为根调用时输出 `./`，在父目录以 `pi-hunnu-2026` 为根调用时输出 `pi-hunnu-2026/`；两者结构行一致。

### 3.1 命令注册（RPC `get_commands`）

全新克隆下未信任项目目录时，`.pi/extensions` 不会被加载：

```text
$ node packages/coding-agent/dist/cli.js --mode rpc --no-session
→ get_commands: llama, mcp
```

加 `--approve`（等价于交互运行时选择「信任该目录」）后四个命令全部注册：

```text
$ node packages/coding-agent/dist/cli.js --mode rpc --no-session --approve
→ get_commands:
  env-check      检查 .env.example 与当前环境变量差异（只读，不输出变量值）
  handoff-check  检查项目 handoff.txt 的待办和启动命令（只读，不调用模型）
  repo-map       输出项目目录、package scripts 和包结构（只读）
  secret-scan    扫描项目中的疑似密钥、私钥和 Token（只读，结果脱敏）
```

`secret-scan` 的 `sourceInfo` 为 `<repo>\.pi\extensions\secret-scan.ts`，`scope: project`。

> `/secret-scan` 是交互式 slash 命令；`--print` 模式需要模型凭据（本机未配置，报 `No API key found for the selected model`）。因此命令层用「RPC 注册检查」验证，行为层直接调用 `checks.ts` 的 `scanSecrets`/`formatSecrets`（与命令 handler 同一条代码路径）。

### 4. 安全场景加测（临时沙箱，未入库）

| 场景 | 构造 | 实际输出 | 结果 |
|---|---|---|---|
| 正常文件 | `clean/app.ts`（普通源码） | 已扫描 1 个文本文件 / 未发现疑似敏感信息 / OK | 通过 |
| 含 token | `token/config.ts`，写入 `sk-live-…`、`ghp_1234…`、`AKIAIOSFODNN7EXAMPLE`、`password = "…"` | 发现 5 处：`openai/deepseek-key sk-l…CDEF`、`assignment-secret API_…DEF"`、`github-token ghp_…1234`、`aws-access-key AKIA…MPLE`、`assignment-secret pass…ord"`，状态 FAILED | 通过，全部脱敏 |
| 私钥片段 | `key/id_rsa.txt`（`-----BEGIN RSA PRIVATE KEY-----`） | 发现 1 处 `private-key <private-key>` | 通过，不输出密钥体 |
| 二进制 | `bin/blob.png`，以及复制成 `.ts` 的二进制 | 不崩溃、不误报，仅计 1 个文本文件 | 通过 |
| 忽略目录 | `node_modules/pkg/index.ts`、`dist/bundle.ts` 内放假 token | 从沙箱根扫描时命中文件只有 `key\id_rsa.txt`、`token\config.ts`、`run.mjs`，`node_modules`/`dist` 未触及 | 通过 |

脱敏回查：对上述全部输出用正则匹配完整密钥（`sk-live-abcdef0123456789ABCDEF`、`ghp_1234567890abcdefghijABCDEFGHIJ1234`、`AKIAIOSFODNN7EXAMPLE`、`hunter2-is-not-a-real-password`、`MIIEowIBAAKCAQEA…`），命中数 0。

## 日志

以上输出为本机真实执行结果，可用上述两条命令在任何机器上复现（只需 Node.js ≥ 22.19，无需 `npm install` / 构建）。

## 结论

通过。

- `secret-scan` 能识别 OpenAI/DeepSeek key、GitHub token、AWS access key、私钥、`Bearer` 与赋值型密钥六类规则，输出统一为 `文件:行  类型  脱敏片段`，完整密钥不出现在结果中。
- `repo-map` 输出顶层目录、`package.json` 的 scripts、workspaces，以及 `packages`、`apps` 子包，结构完整。
- 12 条自动化断言全绿。
