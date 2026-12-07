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
    "api-config": { type: "string", default: "apps/api/wrangler.production.jsonc" },
    "web-config": { type: "string", default: "apps/web/wrangler.production.jsonc" },
  },
});
if (values.apply && values["dry-run"]) throw new Error("Choose either --apply or --dry-run.");
const apiPath = resolve(values["api-config"]);
const webPath = resolve(values["web-config"]);
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
const turnstileKey = /^[a-zA-Z0-9_-]{10,120}$/;
const waffoStoreSlug = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/;
const waffoStoreId = /^STO_[A-Za-z0-9]{1,120}$/;
const waffoMerchantId = /^MER_[A-Za-z0-9]{1,120}$/;

function isNonPublicHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" ||
    /\.(?:workers\.dev|test|local|localhost|example|invalid)$/.test(hostname);
}

async function readConfig(path, role) {
  const parsed = ts.parseConfigFileTextToJson(path, await readFile(path, "utf8"));
  if (parsed.error) throw new Error("Invalid Wrangler configuration.");
  const config = parsed.config;
  if (config.vars?.APP_ENV !== "production" || config.workers_dev !== false || config.preview_urls !== false ||
      !config.name || /(?:staging|local|dev)$/.test(config.name) || Object.keys(config.env ?? {}).length > 0) {
    throw new Error("Use a production-only Worker configuration with workers.dev and previews disabled.");
  }
  if (config.vars.LOCAL_PAYMENT_DEMO || config.vars.ALLOW_TEST_PAYMENTS || config.vars.LOCAL_PAYMENT_WEBHOOK_SECRET) {
    throw new Error("Local or test payment switches must stay disabled in production.");
  }
  if (config.vars.WAFFO_MERCHANT_PRIVATE_KEY || config.vars.WAFFO_WEBHOOK_PUBLIC_KEY ||
      config.vars.WAFFO_API_ORIGIN || config.vars.WAFFO_CHECKOUT_ORIGIN) {
    throw new Error("Waffo keys must be Wrangler secrets and custom payment origins are forbidden in production.");
  }
  if (role === "web") {
    const entry = fileURLToPath(new URL("../apps/web/worker.ts", import.meta.url));
    const resolvedMain = config.main ? resolve(dirname(path), config.main) : "";
    const validMain = resolvedMain === entry || resolvedMain.endsWith("/apps/web/worker.ts");
    if (!validMain || config.assets?.run_worker_first !== true ||
        config.assets?.html_handling !== "none" || config.assets?.not_found_handling !== "none") {
      throw new Error("The production Web Worker must use apps/web/worker.ts with strict asset routing.");
    }
  } else {
    const cleanupMode = config.vars.CLEANUP_MODE ?? "off";
    const retention = config.vars.CLEANUP_RETENTION_DAYS ?? 365;
    if (!["off", "dry-run", "apply"].includes(cleanupMode) ||
        !Number.isSafeInteger(retention) || retention < 1 || retention > 3650) {
      throw new Error("Set a valid production CLEANUP_MODE and CLEANUP_RETENTION_DAYS (1-3650).");
    }
    if (cleanupMode !== "off" && !(config.triggers?.crons?.length > 0)) {
      throw new Error("Enabled production cleanup requires a Cron trigger.");
    }
    if (config.vars.TURNSTILE_ENABLED === true && !turnstileKey.test(config.vars.TURNSTILE_SITE_KEY ?? "")) {
      throw new Error("Enabled production Turnstile requires a valid TURNSTILE_SITE_KEY.");
    }
    if (config.vars.PAYMENTS_ENABLED === true) {
      if (config.vars.WAFFO_MODE !== "live" ||
          !waffoStoreSlug.test(config.vars.WAFFO_STORE_SLUG ?? "") ||
          !waffoStoreId.test(config.vars.WAFFO_STORE_ID ?? "") ||
          !waffoMerchantId.test(config.vars.WAFFO_MERCHANT_ID ?? "")) {
        throw new Error("Enabled production payments require WAFFO_MODE=\"live\" and valid Waffo store and merchant IDs.");
      }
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
const paymentsEnabled = api.vars.PAYMENTS_ENABLED === true;
if (paymentsEnabled !== (web.vars.PAYMENTS_ENABLED === true)) {
  throw new Error("Production API and Web configurations must agree on PAYMENTS_ENABLED.");
}
const databases = api.d1_databases ?? [];
const [db] = databases;
if (web.name === api.name || databases.length !== 1 || db.binding !== "DB" ||
    /(?:staging|local)$/.test(db.database_name ?? "") ||
    !web.services?.some(({ binding, service }) => binding === "API" && service === api.name)) {
  throw new Error("The production Web service must link to the production API and its single isolated D1 binding.");
}

if (values.apply) {
  const accountId = api.account_id;
  const hostMappings = Object.entries(web.vars.SITE_HOSTS ?? {});
  const redirectMappings = Object.entries(web.vars.REDIRECT_HOSTS ?? {});
  const knownHosts = new Set([
    ...hostMappings.map(([host]) => host),
    ...redirectMappings.map(([host]) => host),
  ]);
  const webRoutes = [...(web.routes ?? []), ...(web.route ? [web.route] : [])];
  const unexpectedRoute = webRoutes.some((route) => {
    const pattern = typeof route === "string" ? route : route.pattern;
    const hostname = pattern?.replace(/\/\*$/, "");
    return !knownHosts.has(hostname);
  });
  const invalidHost = [...knownHosts].some((host) => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || isNonPublicHost(host));
  const invalidRedirect = redirectMappings.some(([source, target]) =>
    source === target || !hostMappings.some(([host]) => host === target) || hostMappings.some(([host]) => host === source));
  if ((api.routes?.length ?? 0) > 0 || api.route || webRoutes.length === 0 || unexpectedRoute || invalidHost || invalidRedirect ||
      !/^[a-f0-9]{32}$/.test(accountId ?? "") || accountId !== web.account_id ||
      (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_ACCOUNT_ID !== accountId) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(db.database_id ?? "") ||
      db.database_id === "00000000-0000-0000-0000-000000000000" ||
      hostMappings.length === 0 || (db.migrations_table && db.migrations_table !== "d1_migrations")) {
    throw new Error("Set the approved production account, D1 ID, custom domain routes, and SITE_HOSTS before applying.");
  }

  for (const config of [apiPath, webPath]) {
    const deployments = run(["deployments", "list", "--config", config, "--json"], { json: true });
    if (!Array.isArray(deployments) || deployments.length === 0) {
      throw new Error("Both production Workers must already exist before running deploy:production --apply.");
    }
  }

  const apiSecrets = run(["secret", "list", "--config", apiPath], { json: true });
  const hasSecret = (name) => Array.isArray(apiSecrets) &&
    apiSecrets.some((item) => item.name === name && item.type === "secret_text");
  if (!hasSecret("RATE_LIMIT_HMAC_KEY")) {
    throw new Error("Install RATE_LIMIT_HMAC_KEY on the production API Worker before deploying.");
  }
  if (api.vars.TURNSTILE_ENABLED === true && !hasSecret("TURNSTILE_SECRET_KEY")) {
    throw new Error("Install TURNSTILE_SECRET_KEY on the production API Worker when Turnstile is enabled.");
  }
  if (paymentsEnabled && (!hasSecret("WAFFO_MERCHANT_PRIVATE_KEY") || !hasSecret("WAFFO_WEBHOOK_PUBLIC_KEY"))) {
    throw new Error("Install WAFFO_MERCHANT_PRIVATE_KEY and WAFFO_WEBHOOK_PUBLIC_KEY on the production API Worker when payments are enabled.");
  }

  const [migrationRows, hostRows, modeRows] = run([
    "d1", "execute", "DB", "--remote", "--config", apiPath, "--json", "--command",
    "SELECT name FROM d1_migrations; " +
      "SELECT hostname, site_key FROM site_domains JOIN sites ON sites.id = site_domains.site_id WHERE active = 1; " +
      "SELECT s.site_key, m.mode FROM monetization_configs m JOIN sites s ON s.id = m.site_id WHERE m.scope_key = 'site';",
  ], { json: true });
  const applied = new Set(migrationRows.results.map(({ name }) => name));
  const pending = (await readdir("migrations")).filter((name) => name.endsWith(".sql") && !applied.has(name));
  if (pending.length > 0) throw new Error("Apply all reviewed production migrations before deploying the Workers.");
  const registered = new Map(hostRows.results.map(({ hostname, site_key: key }) => [hostname, key]));
  if (hostMappings.some(([hostname, key]) => registered.get(hostname) !== key)) {
    throw new Error("The production hostname mappings must already exist in the production D1 database.");
  }
  const modes = new Map(modeRows.results.map(({ site_key: key, mode }) => [key, mode]));
  for (const [, siteKey] of hostMappings) {
    const mode = modes.get(siteKey);
    if (!mode || (!paymentsEnabled && (mode === "PAID_ONLY" || mode === "HYBRID"))) {
      throw new Error("Production launch requires initialized FREE or ADS_ONLY site monetization configuration.");
    }
  }
}

const output = values.apply ? undefined : await mkdtemp(join(tmpdir(), "festival-prod-bundles-"));
try {
  for (const [role, config] of [["api", apiPath], ["web", webPath]]) {
    const mode = output ? ["--dry-run", "--outdir", join(output, role)] : [];
    run(["deploy", "--config", config, ...mode]);
  }
} finally {
  if (output) await rm(output, { recursive: true, force: true });
}
