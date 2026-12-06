import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    site: { type: "string", default: "new-year" },
    days: { type: "string", default: "14" },
    remote: { type: "boolean", default: false },
    config: { type: "string" },
  },
});

if (!/^[a-z0-9-]+$/.test(values.site) || !/^\d+$/.test(values.days)) {
  throw new Error("Usage: node scripts/stats-report.mjs [--site new-year] [--days 14] [--remote --config .wrangler/production/api.json]");
}
const days = Math.min(365, Math.max(1, Number(values.days)));
const config = resolve(values.config ?? (values.remote ? ".wrangler/production/api.json" : "apps/api/wrangler.jsonc"));
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
const sql = `SELECT day, event_name, count FROM daily_stats WHERE site_id = '${values.site}' ORDER BY day DESC, event_name ASC LIMIT ${days * 10};`;
const args = [
  wrangler, "d1", "execute", "DB",
  values.remote ? "--remote" : "--local",
  "--config", config,
  ...(values.remote ? [] : ["--persist-to", resolve(".wrangler/state")]),
  "--json", "--command", sql,
];

const result = spawnSync(process.execPath, args, {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
});
if (result.status !== 0) {
  throw new Error(result.stderr.trim() || "Could not read daily_stats from D1.");
}

const [{ results: rows = [] } = {}] = JSON.parse(result.stdout);
const byDay = new Map();
for (const { day, event_name: event, count } of rows) {
  const entry = byDay.get(day) ?? {
    day,
    calendar_created: 0,
    share_clicked: 0,
    shared_calendar_viewed: 0,
    gift_sent: 0,
    gift_opened: 0,
    create_from_gift_success: 0,
  };
  entry[event] = count;
  byDay.set(day, entry);
}

const summary = [...byDay.values()].slice(0, days).map((row) => ({
  ...row,
  giftPerView: row.shared_calendar_viewed > 0
    ? `${((row.gift_sent / row.shared_calendar_viewed) * 100).toFixed(1)}%` : "—",
}));
console.log(JSON.stringify({ site: values.site, remote: values.remote, days: summary }, null, 2));
