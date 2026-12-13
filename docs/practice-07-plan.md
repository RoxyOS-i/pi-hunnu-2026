# 实践 07 计划：Pi Agent 四项本地检查功能

- 小组：第 27 组
- 成员：马轩（组长）、陈然、郭鹏
- 组织：RoxyOS-i
- 仓库：https://github.com/RoxyOS-i/pi-hunnu-2026
- 课程版：Pi Agent 1.5.2
- 基线：`c3cc91632d0a1950fb122605b190233f2aa0006e`

## 目标

通过 Pi 扩展接口增加四个只读、无模型依赖的本地命令：

| 编号 | 命令 | 目标 | 负责人 |
|---|---|---|---|
| F1 | `/handoff-check [path]` | 检查交接单的“待办/启动命令” | 马轩 |
| F2 | `/env-check [--example path]` | 检查 `.env.example` 与当前环境变量差异 | 陈然 |
| F3 | `/secret-scan [path]` | 扫描疑似密钥/私钥/Token，脱敏输出 | 郭鹏 |
| F4 | `/repo-map [--depth n]` | 输出目录、脚本、包结构 | 陈然 |

## 共同约束

- 只读：不写文件、不修改会话
- 不联网、不调用模型
- 拒绝项目外路径
- 统一输出 `OK` / `FAILED`
- `secret-scan` 只输出脱敏片段
- 不改 `agent-loop` 和核心工具

## 文件规划

```text
.pi/extensions/
  handoff-check.ts
  env-check.ts
  secret-scan.ts
  repo-map.ts
  command-utils.ts
```

## 三人分工

| 成员 | 主责 | 交叉职责 | 贡献度 |
|---|---|---|---|
| 马轩 | F1、共享工具、集成、Issue/PR | 评审 F2/F3 | 40% |
| 陈然 | F2、F4、测试用例/文档 | 评审 F1/F3 | 30% |
| 郭鹏 | F3、安全规则、测试脚本、演示 | 评审 F2/F4 | 30% |

## 五天计划

| 阶段 | 马轩 | 陈然 | 郭鹏 | 里程碑 |
|---|---|---|---|---|
| D1 | 仓库/分支/Issue/共享工具 | 需求复核/测试设计 | secret-scan 规则调研 | 脚手架、Issue、测试清单 |
| D2 | F1 主体 | F2 主体 | F3 主体 | 三个命令可运行 |
| D3 | F1 边界/错误 | F4 | F3 脱敏/忽略目录/测试 | 四项功能完成 |
| D4 | 集成/回归/文档 | 单测/文档/截图 | 安全测试/回归 | 测试报告、截图 |
| D5 | PR 评审/最终提交 | PPT/演示材料 | 最终验收/演示 | 可提交版本 |

## 分支与 PR

```text
master       原始基线，不直接修改
develop      集成分支
feature/maxuan-handoff
feature/chenran-env-map
feature/guopeng-secret
```

- 每项功能一个 Issue
- PR 至少一位其他成员 review
- 构建、单测、手动验收通过后再合并
- 不提交密钥、`.env`、本地配置

## 验收矩阵

| 编号 | 场景 | 预期 |
|---|---|---|
| T-01 | handoff-check 正常文件 | OK，输出两字段 |
| T-02 | handoff-check 文件不存在/空文件 | FAILED，原因明确 |
| T-03 | handoff-check 缺字段/BOM/越界 | 对应错误；BOM 正常；越界拒绝 |
| T-04 | env-check 齐全 | OK，不输出值 |
| T-05 | env-check 缺失/为空/未声明 | 分别列出，FAILED |
| T-06 | secret-scan 命中假 key/私钥 | FAILED，file:line，脱敏 |
| T-07 | secret-scan 干净/忽略目录 | OK，不扫描 node_modules/.git |
| T-08 | repo-map 普通项目 | 目录、scripts、packages 正确 |
| T-09 | repo-map 空目录/无 package.json | 输出可用信息，不崩溃 |
| T-10 | 回归 read、/session、-c、/new | 行为与基线一致 |
| T-11 | 四项命令无模型请求/无写入 | 日志无模型请求，文件无变化 |
| T-12 | 构建/测试 | 通过 |
