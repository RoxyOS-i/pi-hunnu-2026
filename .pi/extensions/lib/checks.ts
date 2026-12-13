import fs from "node:fs/promises";
import path from "node:path";

export type HandoffResult = {
  ok: boolean;
  file: string;
  todo: string;
  command: string;
  errors: string[];
};

export type EnvResult = {
  ok: boolean;
  file: string;
  missing: string[];
  empty: string[];
  undeclared: string[];
  errors: string[];
};

export type SecretHit = {
  file: string;
  line: number;
  kind: string;
  masked: string;
};

export type SecretResult = {
  ok: boolean;
  scanned: number;
  hits: SecretHit[];
  errors: string[];
};

const TEXT_EXT = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".md",
  ".txt", ".yml", ".yaml", ".toml", ".env", ".sh", ".ps1", ".py",
]);
const IGNORE_DIRS = new Set([".git", "node_modules", "dist", "build", "coverage", ".next", ".cache", ".edge-test"]);
const SECRET_PATTERNS: Array<{ kind: string; re: RegExp }> = [
  { kind: "private-key", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { kind: "openai/deepseek-key", re: /\bsk-[A-Za-z0-9_-]{16,}\b/g },
  { kind: "aws-access-key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: "github-token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { kind: "slack-token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: "bearer-token", re: /\bBearer\s+[A-Za-z0-9._-]{20,}\b/g },
  {
    kind: "assignment-secret",
    re: /\b(?:api[_-]?key|token|password|secret)\b\s*[:=]\s*["'][^"'\n]{8,}["']/gi,
  },
];

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function safeResolve(root: string, input = ""): string {
  const base = path.resolve(root);
  const target = path.resolve(base, input || ".");
  const relative = path.relative(base, target);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("路径越界：只允许检查项目目录内的文件");
  }
  return target;
}

export async function readText(file: string): Promise<string> {
  return stripBom(await fs.readFile(file, "utf8"));
}

export function parseHandoff(text: string): { todo: string; command: string; errors: string[] } {
  const todo: string[] = [];
  const command: string[] = [];
  const errors: string[] = [];
  const lines = stripBom(text).split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*(待办|启动命令)\s*[:：]\s*(.*?)\s*$/);
    if (!match) continue;
    const value = match[2].trim();
    if (match[1] === "待办") todo.push(value);
    else command.push(value);
  }
  if (todo.length === 0) errors.push("缺少“待办：”字段");
  if (command.length === 0) errors.push("缺少“启动命令：”字段");
  if (todo.length > 1) errors.push("“待办：”字段重复");
  if (command.length > 1) errors.push("“启动命令：”字段重复");
  if (todo.length === 1 && !todo[0]) errors.push("“待办：”字段为空");
  if (command.length === 1 && !command[0]) errors.push("“启动命令：”字段为空");
  return { todo: todo[0] || "", command: command[0] || "", errors };
}

export async function checkHandoff(root: string, input = ""): Promise<HandoffResult> {
  const file = input.trim().replace(/^["']|["']$/g, "") || "handoff.txt";
  try {
    const target = safeResolve(root, file);
    const text = await readText(target);
    const parsed = parseHandoff(text);
    return { ok: parsed.errors.length === 0, file, todo: parsed.todo, command: parsed.command, errors: parsed.errors };
  } catch (error) {
    return {
      ok: false,
      file,
      todo: "",
      command: "",
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

export function parseEnvKeys(text: string): Set<string> {
  const keys = new Set<string>();
  for (const line of stripBom(text).split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match) keys.add(match[1]);
  }
  return keys;
}

async function scanEnvReferences(root: string): Promise<Set<string>> {
  const found = new Set<string>();
  let files = 0;
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files > 800) return;
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) await walk(path.join(dir, entry.name));
        continue;
      }
      const file = path.join(dir, entry.name);
      if (!TEXT_EXT.has(path.extname(entry.name).toLowerCase())) continue;
      try {
        const stat = await fs.stat(file);
        if (stat.size > 1_000_000) continue;
        const text = await fs.readFile(file, "utf8");
        files += 1;
        for (const match of text.matchAll(/process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g)) found.add(match[1]);
        for (const match of text.matchAll(/process\.env\[["']([A-Za-z_][A-Za-z0-9_]*)["']\]/g)) found.add(match[1]);
      } catch {
        // Ignore unreadable files; the command is a best-effort local check.
      }
    }
  }
  await walk(root);
  return found;
}

export async function checkEnv(root: string, exampleArg = ""): Promise<EnvResult> {
  const file = exampleArg.trim().replace(/^["']|["']$/g, "") || ".env.example";
  try {
    const target = safeResolve(root, file);
    const keys = parseEnvKeys(await readText(target));
    const missing: string[] = [];
    const empty: string[] = [];
    for (const key of keys) {
      const value = process.env[key];
      if (value === undefined) missing.push(key);
      else if (!value.trim()) empty.push(key);
    }
    const referenced = await scanEnvReferences(root);
    const undeclared = [...referenced].filter((key) => !keys.has(key)).sort();
    return {
      ok: missing.length === 0 && empty.length === 0,
      file,
      missing: missing.sort(),
      empty: empty.sort(),
      undeclared,
      errors: [],
    };
  } catch (error) {
    return {
      ok: false,
      file,
      missing: [], empty: [], undeclared: [],
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

export function maskSecret(value: string): string {
  const text = value.trim();
  if (text.length <= 8) return `${text.slice(0, 2)}****`;
  return `${text.slice(0, 4)}…${text.slice(-4)}`;
}

export function scanTextForSecrets(text: string, file: string): SecretHit[] {
  const hits: SecretHit[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    for (const pattern of SECRET_PATTERNS) {
      const re = new RegExp(pattern.re.source, pattern.re.flags);
      let match;
      while ((match = re.exec(lines[i])) !== null) {
        const raw = match[0];
        hits.push({
          file,
          line: i + 1,
          kind: pattern.kind,
          masked: raw.includes("PRIVATE KEY") ? "<private-key>" : maskSecret(raw),
        });
        if (match.index === re.lastIndex) re.lastIndex += 1;
      }
    }
  }
  return hits;
}

export async function scanSecrets(root: string, input = ""): Promise<SecretResult> {
  const target = input.trim().replace(/^["']|["']$/g, "") || ".";
  try {
    const start = safeResolve(root, target);
    const hits: SecretHit[] = [];
    let scanned = 0;
    async function walk(dir: string): Promise<void> {
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (hits.length >= 80 || scanned > 1200) return;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!IGNORE_DIRS.has(entry.name)) await walk(full);
          continue;
        }
        if (!TEXT_EXT.has(path.extname(entry.name).toLowerCase())) continue;
        try {
          const stat = await fs.stat(full);
          if (stat.size > 1_000_000) continue;
          const text = await fs.readFile(full, "utf8");
          scanned += 1;
          hits.push(...scanTextForSecrets(text, path.relative(root, full) || entry.name));
        } catch {
          // Ignore unreadable/binary files.
        }
      }
    }
    await walk(start);
    return { ok: hits.length === 0, scanned, hits, errors: [] };
  } catch (error) {
    return { ok: false, scanned: 0, hits: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}

export async function buildRepoMap(root: string): Promise<{ lines: string[]; errors: string[] }> {
  try {
    const entries = await fs.readdir(root, { withFileTypes: true });
    const dirs = entries.filter((e) => e.isDirectory() && !IGNORE_DIRS.has(e.name)).map((e) => e.name).sort();
    const files = entries.filter((e) => e.isFile()).map((e) => e.name).sort();
    const lines = [`${path.basename(root)}/`, "top-level:"];
    lines.push(`  dirs: ${dirs.join(", ") || "-"}`);
    lines.push(`  files: ${files.slice(0, 18).join(", ") || "-"}`);
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8")) as {
        name?: string; scripts?: Record<string, string>; workspaces?: string[];
      };
      lines.push(`package: ${pkg.name || "-"}`);
      lines.push(`scripts: ${Object.keys(pkg.scripts || {}).sort().join(", ") || "-"}`);
      if (pkg.workspaces?.length) lines.push(`workspaces: ${pkg.workspaces.join(", ")}`);
      for (const group of ["packages", "apps"]) {
        if (!dirs.includes(group)) continue;
        try {
          const children = (await fs.readdir(path.join(root, group), { withFileTypes: true }))
            .filter((e) => e.isDirectory()).map((e) => e.name).sort();
          if (children.length) lines.push(`${group}: ${children.join(", ")}`);
        } catch { /* optional */ }
      }
    } catch {
      lines.push("package: 未找到或无法解析 package.json");
    }
    return { lines, errors: [] };
  } catch (error) {
    return { lines: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}

export function formatHandoff(result: HandoffResult): string[] {
  if (!result.ok) {
    return [result.file, ...result.errors.map((e) => `错误：${e}`), "状态：FAILED"];
  }
  return [result.file, `待办：${result.todo}`, `启动命令：${result.command}`, "状态：OK"];
}

export function formatEnv(result: EnvResult): string[] {
  if (result.errors.length) return [result.file, ...result.errors.map((e) => `错误：${e}`), "状态：FAILED"];
  const lines = [result.file];
  if (result.missing.length) lines.push(`缺失：${result.missing.join(", ")}`);
  if (result.empty.length) lines.push(`为空：${result.empty.join(", ")}`);
  if (result.undeclared.length) lines.push(`未在示例中声明：${result.undeclared.join(", ")}`);
  if (lines.length === 1) lines.push("所有声明的环境变量都已设置");
  lines.push(`状态：${result.ok ? "OK" : "FAILED"}`);
  return lines;
}

export function formatSecrets(result: SecretResult): string[] {
  if (result.errors.length) return [...result.errors.map((e) => `错误：${e}`), "状态：FAILED"];
  if (result.ok) return [`已扫描 ${result.scanned} 个文本文件`, "未发现疑似敏感信息", "状态：OK"];
  const lines = [`发现 ${result.hits.length} 处疑似敏感信息：`];
  for (const hit of result.hits) lines.push(`${hit.file}:${hit.line}  ${hit.kind}  ${hit.masked}`);
  if (result.hits.length >= 80) lines.push("结果已截断（最多 80 条）");
  lines.push("状态：FAILED");
  return lines;
}
