import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPlatformProxy } from "wrangler";
import { readCommercialConfig, updateCommercialConfig, validateChange } from "../packages/monetization/src/admin.ts";

const { positionals: [action], values } = parseArgs({
  options: {
    kind: { type: "string" }, site: { type: "string" }, festival: { type: "string" }, feature: { type: "string" },
    version: { type: "string" }, file: { type: "string" }, actor: { type: "string" }, audit: { type: "string" },
    "test-paid": { type: "boolean", default: false },
  },
  allowPositionals: true,
});
if (!["read", "validate", "update", "rollback"].includes(action) ||
    !["mode", "feature", "ads"].includes(values.kind) || !values.site) {
  throw new Error("Usage: pnpm commercial:local <read|validate|update|rollback> --kind <mode|feature|ads> --site <site-key>");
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
  const festivalId = values.festival && await DB.prepare(`
    SELECT id FROM festivals WHERE site_id = ? AND festival_key || '-' || year = ? ORDER BY version DESC LIMIT 1
  `).bind(siteId, values.festival).first("id");
  if (values.festival && !festivalId) throw new Error("Festival not found for site.");

  const target = { kind: values.kind, siteId, festivalId: festivalId || undefined, featureKey: values.feature };
  const input = values.file ? JSON.parse(await readFile(values.file, "utf8")) : undefined;
  const options = { target, actor: values.actor ?? "", expectedVersion: Number(values.version ?? NaN),
    testPaid: values["test-paid"] };

  let result;
  switch (action) {
    case "read": result = await readCommercialConfig(DB, target); break;
    case "validate": result = validateChange(target, input, options.testPaid); break;
    case "update": result = await updateCommercialConfig(DB, { ...options, action, input }); break;
    case "rollback": result = await updateCommercialConfig(DB, { ...options, action, auditId: values.audit }); break;
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await platform.dispose();
}
