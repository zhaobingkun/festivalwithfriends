import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPlatformProxy } from "wrangler";
import { cleanupSite } from "../packages/database/src/cleanup.ts";

const { values } = parseArgs({
  options: {
    site: { type: "string" },
    "state-dir": { type: "string" },
    "retention-days": { type: "string", default: "365" },
    apply: { type: "boolean", default: false },
  },
});
const usage = "Usage: pnpm cleanup:local --site <key> [--retention-days 365] [--state-dir <isolated-local-state> --apply]";
if (!values.site || !/^\d+$/.test(values["retention-days"]) || (values.apply && !values["state-dir"])) {
  throw new Error(usage);
}
const standardState = resolve(".wrangler/state");
const state = await realpath(resolve(values["state-dir"] ?? standardState));
const standardRealPath = await realpath(standardState).catch(() => standardState);
if (values.apply && state === standardRealPath) {
  throw new Error("Apply requires an isolated local state directory.");
}
const platform = await getPlatformProxy({
  configPath: resolve("apps/api/wrangler.jsonc"), persist: { path: resolve(state, "v3") }, remoteBindings: false,
});
try {
  const { DB } = platform.env;
  const siteId = await DB.prepare("SELECT id FROM sites WHERE site_key = ?").bind(values.site).first("id");
  if (!siteId) throw new Error("Site not found.");
  const result = await cleanupSite(DB, {
    siteId, now: Math.floor(Date.now() / 1000), retentionDays: Number(values["retention-days"]), apply: values.apply,
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await platform.dispose();
}
