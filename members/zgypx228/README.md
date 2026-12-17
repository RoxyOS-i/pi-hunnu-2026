# 郭鹏（zgypx228）

## 角色

第 27 组成员，负责 F3 `secret-scan` 与安全规则验收。

## 我负责的内容

- `/secret-scan` 命令的验收：扫描范围、命中规则、脱敏输出
- 安全规则与忽略目录（`.git`、`node_modules`、`dist`、`build`、`coverage` 等）的实际表现
- 验收记录：`members/zgypx228/README.md`、`docs/acceptance-guopeng-secret.md`

相关文件：

- `.pi/extensions/secret-scan.ts`（命令注册，只读调用）
- `.pi/extensions/lib/checks.ts`（`scanSecrets`、`formatSecrets`、`TEXT_EXT`、`IGNORE_DIRS`、`SECRET_PATTERNS`）
- `.pi/extensions/lib/checks.test.mjs`（12 条断言）

## 验证

分支：`homework/zgypx228`（从 `origin/main` 6975e98 拉出）

环境：Windows 11 / Node.js v22.23.4 / npm 10.9.9

### 0. 构建

```text
$ npm install --ignore-scripts --no-audit --no-fund
added 335 packages in 53s

$ npm run build
Built packages\coding-agent\dist\bundle (84 files, 9.4 MiB)   exit 0
```

### 1. 自动化测试

```text
$ node --experimental-strip-types ./.pi/extensions/lib/checks.test.mjs
checks: 12 assertions passed
```

### 2. secret-scan

```text
$ node --experimental-strip-types -e "import('./.pi/extensions/lib/checks.ts').then(async m=>{console.log(m.formatSecrets(await m.scanSecrets('.pi/extensions/lib')).join('\n'))})"
已扫描 2 个文本文件
未发现疑似敏感信息
状态：OK
```

### 3. repo-map

```text
$ node --experimental-strip-types -e "import('./.pi/extensions/lib/checks.ts').then(async m=>{console.log((await m.buildRepoMap('.')).lines.join('\n'))})"
pi-hunnu-2026/
top-level:
  dirs: .github, .husky, .pi, apps, docs, members, nix, packages, scripts
  files: .gitattributes, .gitignore, .npmrc, AGENTS.md, CONTRIBUTING.md, LICENSE, README.md, ...
package: pi-monorepo
scripts: build, check, clean, test, ...
workspaces: packages/*, apps/*, packages/chord/test/examples/61-tutorial, ...
packages: agent, ai, chord, codemode, coding-agent, durable, env, evals, mcp, schema, telemetry, tui
apps: p2, p2-mac, p3
```

### 4. 安全场景加测（临时沙箱，未入库）

| 场景 | 输入 | 实际输出 | 结论 |
|---|---|---|---|
| 正常文件 | `clean/app.ts` | 已扫描 1 个文本文件 / 未发现疑似敏感信息 / OK | 通过 |
| 含 token | `token/config.ts`（`sk-`、`ghp_`、`AKIA`、`password=`） | 命中 5 处，输出 `sk-l…CDEF`、`ghp_…1234`、`AKIA…MPLE`、`pass…ord"` | 通过，已脱敏 |
| 私钥片段 | `key/id_rsa.txt`（BEGIN RSA PRIVATE KEY） | 命中 1 处 `private-key` → `<private-key>` | 通过，不输出密钥体 |
| 二进制 | `bin/blob.png`、改名成 `.ts` 的二进制 | 未崩溃，不产生命中 | 通过 |
| 忽略目录 | `node_modules/pkg/`、`dist/` 内放假 token | 从根目录扫描时两处均未命中（`是否触及 node_modules/dist: 否`） | 通过 |

脱敏校验：对上述所有输出做正则回查，完整密钥（`sk-live-…`、`ghp_1234…`、`AKIAIOSFODNN7EXAMPLE`、`hunter2-…`、`MIIEow…`）均未出现在结果中。

### 5. 命令注册（RPC）

```text
$ node packages/coding-agent/dist/cli.js --mode rpc --no-session --approve
get_commands → env-check / handoff-check / repo-map / secret-scan
```

不加 `--approve`（全新克隆未信任该目录）时只返回内置的 `llama`、`mcp`，四个项目命令不出现；这是 Pi 的项目信任机制，不是扩展缺陷。

## 结论

`secret-scan` 的脱敏输出和 `repo-map` 的结构输出符合预期。

## 说明

- 指南中记的「已扫描 4 个文本文件」与当前仓库不符：`.pi/extensions/lib` 在功能合并提交 `776f747` 和当前 `6975e98` 都只有 `checks.ts`、`checks.test.mjs` 2 个文本文件，因此实际输出为 2。已在 `docs/practice-08-acceptance.md` 的 secret-scan 段落更正。
- 全仓库扫描（`scanSecrets('.')`）会命中 `apps/p2/test/**` 里的测试夹具（如 `sk-fixture-SECRET-42`、`one-time-token-123`、`secret-token`），属故意构造的假值，不是真实凭据；扫描上限为 1200 个文件，超过后不再深入。
- 显式把 `node_modules` 作为扫描目标时会照扫（`IGNORE_DIRS` 只过滤遍历过程中的子目录），这是“显式指定即扫”的设计，未按缺陷处理。
