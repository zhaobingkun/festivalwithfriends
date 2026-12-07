import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";

it("production packaging defaults to dry-run and blocks unsafe settings before calling Wrangler", async () => {
  const sandbox = await mkdtemp(join(tmpdir(), "festival-prod-command-"));
  const command = resolve("scripts/deploy-production.mjs");
  try {
    for (const file of ["apps/api/wrangler.production.jsonc", "apps/web/wrangler.production.jsonc"]) {
      const target = join(sandbox, file);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, await readFile(file, "utf8"));
    }
    const stub = join(sandbox, "node_modules/wrangler/bin/wrangler.js");
    await mkdir(dirname(stub), { recursive: true });
    await writeFile(stub, `
      const args = process.argv.slice(2);
      if (args[0] !== "deploy" || !args.includes("--dry-run")) process.exit(3);
      console.log(JSON.stringify(args));
    `);

    const dryRun = spawnSync(process.execPath, [command], { cwd: sandbox, encoding: "utf8" });
    expect(dryRun.status, dryRun.stderr).toBe(0);
    const calls = dryRun.stdout.trim().split("\n").map((line) => JSON.parse(line));
    expect(calls).toHaveLength(2);
    for (const args of calls) expect(args).toContain("--dry-run");

    const blocked = spawnSync(process.execPath, [command, "--apply"], { cwd: sandbox, encoding: "utf8" });
    expect(blocked.status).toBe(1);
    expect(blocked.stdout).toBe("");
    expect(blocked.stderr).toContain("Set the approved production account");

    const webPath = join(sandbox, "apps/web/wrangler.production.jsonc");
    const apiPath = join(sandbox, "apps/api/wrangler.production.jsonc");
    const originalWeb = await readFile(webPath, "utf8");
    const originalApi = await readFile(apiPath, "utf8");

    const mutations: Array<[string, string, string, string]> = [
      [webPath, '"workers_dev": false', '"workers_dev": true', "workers.dev and previews disabled"],
      [webPath, '"main": "worker.ts"', '"main": "staging-worker.ts"', "apps/web/worker.ts"],
      [webPath, '"APP_ENV": "production"', '"APP_ENV": "production", "LOCAL_PAYMENT_DEMO": true', "test payment switches"],
      [apiPath, '"TURNSTILE_ENABLED": false', '"TURNSTILE_ENABLED": true', "TURNSTILE_SITE_KEY"],
      [apiPath, '"PAYMENTS_ENABLED": false', '"PAYMENTS_ENABLED": true', "WAFFO_MODE"],
      [apiPath, '"PAYMENTS_ENABLED": false', '"PAYMENTS_ENABLED": false, "WAFFO_API_ORIGIN": "http://127.0.0.1:9999"', "custom payment origins"],
      [webPath, '"PAYMENTS_ENABLED": false', '"PAYMENTS_ENABLED": true', "agree on PAYMENTS_ENABLED"],
      [apiPath, '"triggers": { "crons": ["0 3 * * *"] },', "", "requires a Cron trigger"],
      [apiPath, '"CLEANUP_MODE": "dry-run"', '"CLEANUP_MODE": "invalid"', "CLEANUP_MODE"],
    ];
    for (const [file, target, replacement, reason] of mutations) {
      await writeFile(webPath, originalWeb);
      await writeFile(apiPath, originalApi);
      await writeFile(file, (file === webPath ? originalWeb : originalApi).replace(target, replacement));
      const result = spawnSync(process.execPath, [command, "--dry-run"], { cwd: sandbox, encoding: "utf8" });
      expect(result.status, reason).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain(reason);
    }
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

it("verifies production secrets, migrations, host registration, and monetization before deploying", async () => {
  const sandbox = await mkdtemp(join(tmpdir(), "festival-prod-preflight-"));
  try {
    const migrations = (await readdir("migrations")).filter((name) => name.endsWith(".sql"));
    const accountId = "b".repeat(32);
    const host = "calendars.example-prod.org";
    const api = {
      account_id: accountId,
      name: "festival-api",
      main: resolve("apps/api/src/index.ts"),
      workers_dev: false,
      preview_urls: false,
      vars: {
        APP_ENV: "production",
        ADS_APPROVED: false,
        ADS_CMP_READY: false,
        GA4_APPROVED: true,
        TURNSTILE_ENABLED: true,
        TURNSTILE_SITE_KEY: "0x4AAAAAAA_synthetic_site_key",
        CLEANUP_MODE: "apply",
        CLEANUP_RETENTION_DAYS: 365,
      },
      triggers: { crons: ["0 3 * * *"] },
      d1_databases: [{
        binding: "DB", database_name: "festival-prod", database_id: "00000000-0000-0000-0000-000000000002",
      }],
    };
    const web = {
      account_id: accountId,
      name: "festival-web",
      main: resolve("apps/web/worker.ts"),
      workers_dev: false,
      preview_urls: false,
      assets: {
        directory: ".open-next/assets", binding: "ASSETS", run_worker_first: true,
        html_handling: "none", not_found_handling: "none",
      },
      vars: {
        APP_ENV: "production",
        SITE_HOSTS: { [host]: "new-year" },
        REDIRECT_HOSTS: { [`www.${host}`]: host },
      },
      routes: [
        { pattern: host, custom_domain: true },
        { pattern: `www.${host}`, custom_domain: true },
      ],
      services: [{ binding: "API", service: api.name }],
    };
    await mkdir(join(sandbox, "node_modules/wrangler/bin"), { recursive: true });
    await mkdir(join(sandbox, "migrations"));
    await Promise.all([
      writeFile(join(sandbox, "api.json"), JSON.stringify(api)),
      writeFile(join(sandbox, "web.json"), JSON.stringify(web)),
      ...migrations.map((name) => writeFile(join(sandbox, "migrations", name), "")),
    ]);
    await writeFile(join(sandbox, "node_modules/wrangler/bin/wrangler.js"), `
      const { appendFileSync } = require("node:fs");
      const { basename } = require("node:path");
      const args = process.argv.slice(2);
      const config = basename(args[args.indexOf("--config") + 1]);
      appendFileSync("calls", [args[0], config].join(" ") + "\\n");
      const state = process.env.FESTIVAL_TEST_PROD_STATE;
      if (args[0] === "deployments") {
        console.log('[{"id":"prior-version"}]');
      } else if (args[0] === "secret") {
        const secrets = [{ name: "RATE_LIMIT_HMAC_KEY", type: "secret_text" }, { name: "TURNSTILE_SECRET_KEY", type: "secret_text" }];
        if (state === "no-rate-secret") console.log("[]");
        else if (state === "no-turnstile-secret") console.log(JSON.stringify([secrets[0]]));
        else console.log(JSON.stringify(secrets));
      } else if (args[0] === "d1") {
        if (!args.includes("--remote") || !args.includes("--json")) process.exit(3);
        const applied = ${JSON.stringify(migrations)};
        if (state === "pending") applied.pop();
        const hostname = state === "wrong-host" ? "other.example-prod.org" : "${host}";
        const mode = state === "paid-mode" ? "PAID_ONLY" : "FREE";
        console.log(JSON.stringify([
          { results: applied.map((name) => ({ name })) },
          { results: [{ hostname, site_key: "new-year" }] },
          { results: [{ site_key: "new-year", mode }] },
        ]));
      } else if (args[0] !== "deploy") {
        process.exit(3);
      }
    `);

    const run = async (state: string) => {
      await writeFile(join(sandbox, "calls"), "");
      const execution = spawnSync(process.execPath, [
        resolve("scripts/deploy-production.mjs"), "--apply", "--api-config", "api.json", "--web-config", "web.json",
      ], {
        cwd: sandbox, encoding: "utf8",
        env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId, FESTIVAL_TEST_PROD_STATE: state },
      });
      const calls = (await readFile(join(sandbox, "calls"), "utf8")).trim().split("\n").filter(Boolean);
      return { execution, calls };
    };

    const checks: Array<[string, string, string[]]> = [
      ["no-rate-secret", "RATE_LIMIT_HMAC_KEY", ["deployments api.json", "deployments web.json", "secret api.json"]],
      ["no-turnstile-secret", "TURNSTILE_SECRET_KEY", ["deployments api.json", "deployments web.json", "secret api.json"]],
      ["pending", "reviewed production migrations", ["deployments api.json", "deployments web.json", "secret api.json", "d1 api.json"]],
      ["wrong-host", "production hostname mappings", ["deployments api.json", "deployments web.json", "secret api.json", "d1 api.json"]],
      ["paid-mode", "FREE or ADS_ONLY", ["deployments api.json", "deployments web.json", "secret api.json", "d1 api.json"]],
    ];
    for (const [state, reason, expectedCalls] of checks) {
      const { execution, calls } = await run(state);
      expect(execution.status, state).toBe(1);
      expect(execution.stderr).toContain(reason);
      expect(calls).toEqual(expectedCalls);
    }

    const { execution, calls } = await run("ready");
    expect(execution.status, execution.stderr).toBe(0);
    expect(calls).toEqual([
      "deployments api.json", "deployments web.json", "secret api.json", "d1 api.json",
      "deploy api.json", "deploy web.json",
    ]);

    // When live Waffo payments are explicitly enabled on both Workers, require both Waffo secrets before allowing HYBRID/PAID_ONLY.
    const liveApi = {
      ...api,
      vars: {
        ...api.vars,
        PAYMENTS_ENABLED: true,
        WAFFO_MODE: "live",
        WAFFO_STORE_SLUG: "festival-live",
        WAFFO_STORE_ID: "STO_LiveShop01",
        WAFFO_MERCHANT_ID: "MER_LiveMerchant01",
      },
    };
    const liveWeb = { ...web, vars: { ...web.vars, PAYMENTS_ENABLED: true } };
    await Promise.all([
      writeFile(join(sandbox, "api.json"), JSON.stringify(liveApi)),
      writeFile(join(sandbox, "web.json"), JSON.stringify(liveWeb)),
    ]);
    const missingWaffoSecrets = await run("paid-mode");
    expect(missingWaffoSecrets.execution.status).toBe(1);
    expect(missingWaffoSecrets.execution.stderr).toContain("WAFFO_MERCHANT_PRIVATE_KEY");

    await writeFile(join(sandbox, "node_modules/wrangler/bin/wrangler.js"), (
      await readFile(join(sandbox, "node_modules/wrangler/bin/wrangler.js"), "utf8")
    ).replace(
      'const secrets = [{ name: "RATE_LIMIT_HMAC_KEY", type: "secret_text" }, { name: "TURNSTILE_SECRET_KEY", type: "secret_text" }];',
      'const secrets = [{ name: "RATE_LIMIT_HMAC_KEY", type: "secret_text" }, { name: "TURNSTILE_SECRET_KEY", type: "secret_text" }, { name: "WAFFO_MERCHANT_PRIVATE_KEY", type: "secret_text" }, { name: "WAFFO_WEBHOOK_PUBLIC_KEY", type: "secret_text" }];',
    ));
    const livePaidReady = await run("paid-mode");
    expect(livePaidReady.execution.status, livePaidReady.execution.stderr).toBe(0);
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

it("generates reviewable free production launch SQL without validation or dev fixtures", () => {
  const result = spawnSync(process.execPath, [
    resolve("scripts/seed-local.mjs"), "--free", "--hostname", "festivalwithfriends.com",
    "--contact-email", "support@festivalwithfriends.com",
    "--gtm-id", "GTM-TKWSKKHM",
    "--pvuv-site", "tYYmgQCZ",
  ], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("'festivalwithfriends.com'");
  expect(result.stdout).toContain("'Festival With Friends'");
  expect(result.stdout).toContain('"contactEmail":"support@festivalwithfriends.com"');
  expect(result.stdout).toContain('"gtmContainerId":"GTM-TKWSKKHM"');
  expect(result.stdout).toContain('"pvuvSiteId":"tYYmgQCZ"');
  expect(result.stdout).toContain("'FREE'");
  expect(result.stdout).toContain("'new-year/new-year/2027/");
  expect(result.stdout).not.toContain("valentine");
  expect(result.stdout).not.toContain("localhost");

  const invalid = spawnSync(process.execPath, [
    resolve("scripts/seed-local.mjs"), "--free", "--hostname", "festivalwithfriends.com",
    "--contact-email", "not-an-email",
  ], { encoding: "utf8" });
  expect(invalid.status).toBe(1);
  expect(invalid.stderr).toContain("--contact-email");
});
