import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { formatSecrets, scanSecrets } from "./lib/checks.ts";

export default function secretScan(pi: ExtensionAPI) {
  pi.registerCommand("secret-scan", {
    description: "扫描项目中的疑似密钥、私钥和 Token（只读，结果脱敏）",
    handler: async (args, ctx) => {
      const result = await scanSecrets(ctx.cwd, args);
      ctx.ui.notify(formatSecrets(result).join("\n"), result.ok ? "info" : "error");
    },
  });
}
