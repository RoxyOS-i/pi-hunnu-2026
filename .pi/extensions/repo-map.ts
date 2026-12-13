import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { buildRepoMap } from "./lib/checks.ts";

export default function repoMap(pi: ExtensionAPI) {
  pi.registerCommand("repo-map", {
    description: "输出项目目录、package scripts 和包结构（只读）",
    handler: async (_args, ctx) => {
      const result = await buildRepoMap(ctx.cwd);
      const lines = result.errors.length ? result.errors.map((e) => `错误：${e}`) : result.lines;
      ctx.ui.notify(lines.join("\n"), result.errors.length ? "error" : "info");
    },
  });
}
