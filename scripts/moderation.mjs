import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPlatformProxy } from "wrangler";
import { listReports, moderateReport } from "../packages/database/src/moderation.ts";

const { positionals: [action], values } = parseArgs({
  allowPositionals: true,
  options: {
    site: { type: "string" }, report: { type: "string" },
    gift: { type: "string" }, actor: { type: "string" },
  },
});
if (!values.site || !["list", "review", "hide", "dismiss"].includes(action) ||
  (action !== "list" && (!values.report || !values.actor))) {
  throw new Error("Usage: pnpm reports:local <list|review|hide|dismiss> --site <site-key> [--report <id> --actor <operator> --gift <id>]");
}

const platform = await getPlatformProxy({
  configPath: resolve("apps/api/wrangler.jsonc"),
  persist: { path: resolve(process.env.FESTIVAL_LOCAL_STATE_DIR ?? ".wrangler/state", "v3") },
  remoteBindings: false,
});
try {
  const { DB } = platform.env;
  const siteId = await DB.prepare("SELECT id FROM sites WHERE site_key = ?").bind(values.site).first("id");
  if (!siteId) throw new Error("Site not found.");
  const result = action === "list" ? await listReports(DB, siteId) : await moderateReport(DB, {
    siteId, reportId: values.report, giftId: values.gift, actor: values.actor, action,
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await platform.dispose();
}
