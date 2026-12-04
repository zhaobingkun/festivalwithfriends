import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import ts from "typescript";

const { values } = parseArgs({
  options: {
    apply: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    "api-config": { type: "string", default: "apps/api/wrangler.staging.jsonc" },
    "web-config": { type: "string", default: "apps/web/wrangler.staging.jsonc" },
  },
});
if (values.apply && values["dry-run"]) throw new Error("Choose either --apply or --dry-run.");
const apiPath = resolve(values["api-config"]);
const webPath = resolve(values["web-config"]);
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");

async function readConfig(path, role) {
  const parsed = ts.parseConfigFileTextToJson(path, await readFile(path, "utf8"));
  if (parsed.error) throw new Error("Invalid Wrangler configuration.");
  const config = parsed.config;
  const allowWorkersDev = role === "web" && config.workers_dev === true;
  if (config.vars?.APP_ENV !== "staging" || (config.workers_dev !== false && !allowWorkersDev) || config.preview_urls !== false ||
      !config.name?.endsWith("-staging") || Object.keys(config.env ?? {}).length > 0) {
    throw new Error("Use a staging-only Worker configuration with public worker previews disabled.");
  }
  if (allowWorkersDev) {
    const entry = fileURLToPath(new URL("../apps/web/staging-worker.ts", import.meta.url));
    const hosts = Object.keys(config.vars.SITE_HOSTS ?? {});
    if (!config.main || resolve(dirname(path), config.main) !== entry || config.assets?.run_worker_first !== true ||
        config.route || config.routes?.length || hosts.length !== 1 ||
        !/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(hosts[0]) || !hosts[0].startsWith(config.name + ".")) {
      throw new Error("The workers.dev staging hostname requires the restricted Web entry point and no extra routes.");
    }
  }
  return config;
}

function run(args, { json = false } = {}) {
  const result = spawnSync(process.execPath, [wrangler, ...args], {
    encoding: "utf8",
    stdio: json ? ["ignore", "pipe", "pipe"] : "inherit",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (result.status !== 0) throw new Error(`Wrangler ${args.slice(0, 2).join(" ")} did not complete successfully.`);
  return json ? JSON.parse(result.stdout) : undefined;
}

const [api, web] = await Promise.all([readConfig(apiPath, "api"), readConfig(webPath, "web")]);
const databases = api.d1_databases ?? [];
const [db] = databases;
if (web.name === api.name || databases.length !== 1 || db.binding !== "DB" ||
    !web.services?.some(({ binding, service }) => binding === "API" && service === api.name)) {
  throw new Error("The staging Web service must link to the staging API and its single isolated D1 binding.");
}

if (values.apply) {
  const accountId = api.account_id;
  const hostMappings = Object.entries(web.vars.SITE_HOSTS ?? {});
  const webRoutes = [...(web.routes ?? []), ...(web.route ? [web.route] : [])];
  const unexpectedRoute = webRoutes.some((route) => {
    const pattern = typeof route === "string" ? route : route.pattern;
    const hostname = pattern?.replace(/\/\*$/, "");
    return !hostMappings.some(([host]) => host === hostname);
  });
  if ((api.routes?.length ?? 0) > 0 || api.route || unexpectedRoute ||
      !/^[a-f0-9]{32}$/.test(accountId ?? "") || accountId !== web.account_id ||
      (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_ACCOUNT_ID !== accountId) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(db.database_id ?? "") ||
      db.database_id === "00000000-0000-0000-0000-000000000000" || !db.database_name?.endsWith("-staging") ||
      hostMappings.length === 0 || (db.migrations_table && db.migrations_table !== "d1_migrations")) {
    throw new Error("Set the approved staging account, D1 ID and hostname mappings in both configuration files.");
  }

  for (const config of [apiPath, webPath]) {
    const deployments = run(["deployments", "list", "--config", config, "--json"], { json: true });
    if (!Array.isArray(deployments) || deployments.length === 0) throw new Error("Both staging Workers must already exist.");
  }

  const [migrationRows, hostRows] = run([
    "d1", "execute", "DB", "--remote", "--config", apiPath, "--json", "--command",
    "SELECT name FROM d1_migrations; SELECT hostname, site_key FROM site_domains JOIN sites ON sites.id = site_domains.site_id WHERE active = 1;",
  ], { json: true });
  const applied = new Set(migrationRows.results.map(({ name }) => name));
  const pending = (await readdir("migrations")).filter((name) => name.endsWith(".sql") && !applied.has(name));
  if (pending.length > 0) throw new Error("Apply the reviewed staging migrations before deploying the Workers.");
  const registered = new Map(hostRows.results.map(({ hostname, site_key: key }) => [hostname, key]));
  if (hostMappings.some(([hostname, key]) => registered.get(hostname) !== key)) {
    throw new Error("The staging hostname mappings must already exist in the isolated D1 database.");
  }
  if (web.workers_dev) {
    const secrets = run(["secret", "list", "--config", webPath], { json: true });
    if (!secrets.some(({ name, type }) => name === "STAGING_ACCESS_HASH" && type === "secret_text")) {
      throw new Error("Install the staging Web access secret before enabling workers.dev.");
    }
  }
}

const output = values.apply ? undefined : await mkdtemp(join(tmpdir(), "festival-stage-bundles-"));
try {
  for (const [role, config] of [["api", apiPath], ["web", webPath]]) {
    const mode = output ? ["--dry-run", "--outdir", join(output, role)] : [];
    run(["deploy", "--config", config, ...mode]);
  }
} finally {
  if (output) await rm(output, { recursive: true, force: true });
}
