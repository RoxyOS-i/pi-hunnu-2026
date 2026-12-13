import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildRepoMap,
  checkEnv,
  checkHandoff,
  parseHandoff,
  scanSecrets,
} from "./checks.ts";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-checks-"));

try {
  // handoff: normal
  await fs.writeFile(path.join(root, "handoff.txt"), "待办：补充文档\n启动命令：npm test\n", "utf8");
  const good = await checkHandoff(root);
  assert.equal(good.ok, true);
  assert.equal(good.todo, "补充文档");
  assert.equal(good.command, "npm test");

  // handoff: BOM + full-width colon
  await fs.writeFile(path.join(root, "bom.txt"), "\uFEFF待办：A\n启动命令：B\n", "utf8");
  assert.equal((await checkHandoff(root, "bom.txt")).ok, true);

  // handoff: missing / empty / outside
  await fs.writeFile(path.join(root, "empty.txt"), "", "utf8");
  assert.equal((await checkHandoff(root, "empty.txt")).ok, false);
  assert.equal((await checkHandoff(root, "missing.txt")).ok, false);
  assert.equal((await checkHandoff(root, "../outside.txt")).ok, false);

  // parser duplicate / empty
  assert.equal(parseHandoff("待办：\n启动命令：x").errors.length > 0, true);

  // env: missing, empty, undeclared
  await fs.writeFile(path.join(root, ".env.example"), "A=1\nB=\nC=3\n", "utf8");
  await fs.mkdir(path.join(root, "src"), { recursive: true });
  await fs.writeFile(path.join(root, "src", "app.ts"), "process.env.A; process.env.D;", "utf8");
  process.env.A = "set";
  process.env.B = "";
  delete process.env.C;
  delete process.env.D;
  const env = await checkEnv(root);
  assert.equal(env.ok, false);
  assert.deepEqual(env.missing, ["C"]);
  assert.deepEqual(env.empty, ["B"]);
  assert.deepEqual(env.undeclared, ["D"]);

  // secret scan: fake key must be masked, not printed in full
  const fake = "sk-" + "a".repeat(24);
  await fs.writeFile(path.join(root, "secret.ts"), `const key = "${fake}";\n`, "utf8");
  const secrets = await scanSecrets(root);
  assert.equal(secrets.ok, false);
  assert.equal(secrets.hits.length >= 1, true);
  assert.equal(JSON.stringify(secrets.hits).includes(fake), false);

  // repo map: package scripts and workspace dirs
  await fs.mkdir(path.join(root, "packages", "demo"), { recursive: true });
  await fs.writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "demo",
    scripts: { test: "vitest", build: "vite build" },
    workspaces: ["packages/*"],
  }), "utf8");
  const map = await buildRepoMap(root);
  assert.equal(map.lines.some((line) => line.includes("build, test")), true);
  assert.equal(map.lines.some((line) => line.includes("packages: demo")), true);

  console.log("checks: 12 assertions passed");
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
