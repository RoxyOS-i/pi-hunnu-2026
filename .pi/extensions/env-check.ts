import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { checkEnv, formatEnv } from "./lib/checks.ts";

export default function envCheck(pi: ExtensionAPI) {
  pi.registerCommand("env-check", {
    description: "检查 .env.example 与当前环境变量差异（只读，不输出变量值）",
    getArgumentCompletions: (prefix) => {
      const items = [".env.example", "docs/.env.example"];
      return items.filter((item) => item.startsWith(prefix)).map((value) => ({ value, label: value }));
    },
    handler: async (args, ctx) => {
      const example = args.trim().replace(/^--example\s+/, "");
      const result = await checkEnv(ctx.cwd, example);
      ctx.ui.notify(formatEnv(result).join("\n"), result.ok ? "info" : "error");
    },
  });
}
