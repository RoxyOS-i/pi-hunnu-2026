import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { checkHandoff, formatHandoff } from "./lib/checks.ts";

export default function handoffCheck(pi: ExtensionAPI) {
  pi.registerCommand("handoff-check", {
    description: "检查项目 handoff.txt 的待办和启动命令（只读，不调用模型）",
    handler: async (args, ctx) => {
      const result = await checkHandoff(ctx.cwd, args);
      ctx.ui.notify(formatHandoff(result).join("\n"), result.ok ? "info" : "error");
    },
  });
}
