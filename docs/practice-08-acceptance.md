# 实践 08：Pi Agent 本地检查功能验收记录

- 小组：第 27 组
- 仓库：https://github.com/RoxyOS-i/pi-hunnu-2026
- 基线：`c3cc91632d0a1950fb122605b190233f2aa0006e`
- 课程版：Pi Agent 1.5.2
- 验收命令：`/handoff-check`、`/env-check`、`/secret-scan`、`/repo-map`

## 1. 交付内容

| 功能 | 文件 | 说明 |
|---|---|---|
| `/handoff-check` | `.pi/extensions/handoff-check.ts` | 检查 `handoff.txt` 的“待办/启动命令” |
| `/env-check` | `.pi/extensions/env-check.ts` | 对比 `.env.example` 与当前环境变量 |
| `/secret-scan` | `.pi/extensions/secret-scan.ts` | 扫描疑似密钥/私钥/Token，结果脱敏 |
| `/repo-map` | `.pi/extensions/repo-map.ts` | 输出目录、scripts 和包结构 |
| 共享实现 | `.pi/extensions/lib/checks.ts` | 路径安全、BOM、解析、扫描、输出 |
| 测试 | `.pi/extensions/lib/checks.test.mjs` | 12 条断言 |

## 2. 验收环境

```text
OS：Windows
Node.js：v24.18.0
Pi：1.5.2
模型：deepseek-flash
项目目录：E:\Pi-Agent\pi-hunnu-2026
Agent 目录：E:\Pi-Agent\pi-agent-home
```

### 2.1 安装、启动与扩展加载

前置：

```text
Node.js >= 22.19
Pi Agent 1.5.2 已构建
DeepSeek 凭据已配置（pi auth login deepseek --api-key 或 DEEPSEEK_API_KEY）
```

安装依赖并构建：

```powershell
cd E:\Pi-Agent\pi-hunnu-2026
npm.cmd install
npm.cmd run build
```

启动：

```powershell
$env:PI_CODING_AGENT_DIR = 'E:\Pi-Agent\pi-agent-home'
node .\packages\coding-agent\dist\cli.js
```

扩展加载方式：

```text
项目级扩展放在 .pi/extensions/*.ts，Pi 启动时自动发现；
本次四个命令无需额外注册或手工 import。
```

示例输入与预期：

```text
/handoff-check
→ 输出待办、启动命令、状态 OK/FAILED

/env-check
→ 输出缺失/为空/未声明变量，状态 OK/FAILED

/secret-scan .pi/extensions/lib
→ 输出扫描文件数、脱敏命中；无命中为 OK

/repo-map
→ 输出顶层目录、package scripts 和 packages
```

## 3. 自动化测试

命令：

```powershell
cd E:\Pi-Agent\pi-hunnu-2026
node --experimental-strip-types .\.pi\extensions\lib\checks.test.mjs
```

结果：

```text
checks: 12 assertions passed
```

覆盖：

- 正常交接单
- BOM + 全角冒号
- 空文件
- 文件不存在
- 项目外路径
- 字段重复/为空
- 环境变量缺失、为空、未声明
- 敏感信息命中与脱敏
- repo-map 的 scripts 和 packages

## 4. RPC 加载与命令验收

通过 `pi --mode rpc --no-session` 实际加载扩展。

### 4.1 命令注册

`get_commands` 返回：

```text
env-check
handoff-check
repo-map
secret-scan
```

### 4.2 `/handoff-check`

输入：

```text
/handoff-check
```

实际输出：

```text
handoff.txt
待办：补充 README 的启动说明
启动命令：npm run demo -- --profile maxuan-731
状态：OK
```

结论：通过。

### 4.3 `/secret-scan`

输入：

```text
/secret-scan .pi/extensions/lib
```

实际输出：

```text
已扫描 2 个文本文件
未发现疑似敏感信息
状态：OK
```

说明：`scanned` 只统计扩展名在 `TEXT_EXT` 内且能按 UTF-8 读出的文件，`.pi/extensions/lib` 目前只有 `checks.ts`、`checks.test.mjs` 两个文本文件，因此计数为 2（原记录的 4 与仓库实际不符，已由 F3 负责人更正）。

结论：通过。另用临时文件写入假 key 验证：

```text
命中，输出 file:line 和脱敏片段；完整 key 不出现在结果中
```

### 4.4 `/env-check`

输入：

```text
/env-check
```

在 Pi 仓库中没有 `.env.example`，实际输出：

```text
.env.example
错误：ENOENT: no such file or directory ...
状态：FAILED
```

结论：失败信息明确，符合边界预期。临时目录测试中验证了缺失、为空、未声明三类结果。

### 4.5 `/repo-map`

输入：

```text
/repo-map
```

实际输出包含：

```text
pi-hunnu-2026/
top-level:
  dirs: .github, .husky, .pi, apps, docs, nix, packages, scripts
  files: ...
package: pi-monorepo
scripts: build, test, lint, ...
workspaces: packages/*, apps/*
```

结论：通过。

## 5. 回归检查

| 检查项 | 结果 |
|---|---|
| `/session` 仍可用 | `/print "/session"` 会进入交互等待，未作为自动验收项；RPC `get_session_stats` 返回 success |
| `-c` 恢复会话 | 通过：输出 `CONT_OK` |
| `/new` 新建会话 | RPC `new_session` 调用通过 |
| `read` 工具读取普通文件 | 通过：返回 README 第一行 `` `<p align="center">` `` |
| 现有构建/测试 | 通过：`npm.cmd run build` 退出码 0 |
| 命令执行无模型请求 | 通过：RPC 命令返回 `handled`，无 agent run |
| 命令执行不写入文件 | 通过：实现只使用读取 API |

### 5.1 回归命令与结果

```powershell
node .\packages\coding-agent\dist\cli.js -c `
  --provider deepseek --model deepseek-flash `
  --print "只回复：CONT_OK"
```

```text
CONT_OK
```

```powershell
node .\packages\coding-agent\dist\cli.js `
  --provider deepseek --model deepseek-flash --tools read `
  --print "请用 read 工具读取当前目录的 README.md，只返回文件第一行。"
```

```text
`<p align="center">`
```

```powershell
npm.cmd run build
```

```text
Built packages\coding-agent\dist\bundle (84 files, 9.4 MiB)
exit code: 0
```

### 5.2 说明

- `/session` 是交互式 TUI 命令；`--print "/session"` 会进入交互等待，不适合自动化。
  本轮用 RPC `get_session_stats` 验证会话信息接口，返回 `success: true`。
- 构建过程中会访问模型目录源，但构建本身通过；结束后工作区没有新增构建改动。
- `agent-loop.ts` 的 P4 调试补丁已保存到
  `E:\Pi-Agent\report\agent-loop-p4-debug.patch`，源码已还原到 HEAD，避免把调试日志带进交付。

## 6. 安全与边界

- 四个命令只读，不写入文件。
- `safeResolve` 拒绝项目外路径。
- `secret-scan` 只输出脱敏片段，不输出完整密钥。
- `env-check` 只输出变量名，不输出变量值。
- 不联网、不调用模型。
- 扫描忽略 `.git`、`node_modules`、`dist`、`build`。

## 7. 已知限制

- `/repo-map` 只输出顶层和 `packages/apps` 一层，不做完整递归。
- `/env-check` 的“未在示例中声明”基于源码中的 `process.env.*` 引用，可能有少量误报。
- `/secret-scan` 是规则扫描，不替代专业密钥扫描服务。
- 当前命令输出使用 Pi 的通知接口；RPC 客户端需要读取 `extension_ui_request` 才能显示。

## 8. 结论

```text
四个功能已实现，并通过本地自动化测试、RPC 实际调用和全量构建验证。
```

回归补充：

```text
-c 恢复会话：通过
read 工具：通过
全量构建：通过
/session：改用 RPC get_session_stats 验证，TUI 自动化未纳入本轮
```
