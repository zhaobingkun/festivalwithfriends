import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { getPlatformProxy } from "wrangler";
import festival from "../../configs/festivals/new-year-2027.json" with { type: "json" };
import { demoPayment, seedPaymentFixture } from "./payment-fixture.ts";

const port = process.argv[2] ?? "8789";
const publicationFixture = process.argv[3] === "--mock-vendors";
const challengeFixture = process.argv[3] === "--mock-challenge";
const paymentFixture = process.argv[3] === "--mock-payments";
const launchHostname = process.argv[3] === "--launch" ? process.argv[4] : undefined;
const directory = await mkdtemp(join(tmpdir(), "festival-e2e-"));
const state = join(directory, "state");
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
let worker;
const run = (...args) => {
  const result = spawnSync(process.execPath, args, {
    env: { ...process.env, FESTIVAL_LOCAL_STATE_DIR: state }, stdio: "inherit",
  });
  if (result.status !== 0) throw new Error("Local test setup failed.");
};
const stop = () => worker?.kill("SIGTERM");
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

try {
  run(wrangler, "d1", "migrations", "apply", "DB", "--local", "-c", "apps/api/wrangler.jsonc", "--persist-to", state);
  if (launchHostname) {
    const seed = spawnSync(process.execPath, ["scripts/seed-local.mjs", "--staging-hostname", launchHostname, "--free"], { encoding: "utf8" });
    if (seed.status !== 0) throw new Error("Could not generate staging seed SQL.");
    const input = join(directory, "staging-seed.sql");
    await writeFile(input, seed.stdout);
    const apply = () => run(wrangler, "d1", "execute", "DB", "--local",
      "-c", "apps/api/wrangler.jsonc", "--persist-to", state, "--file", input);
    apply();
    apply();
  } else {
    run("scripts/seed-local.mjs", "--validation");
    // Ongoing business tests need a past slot and a future slot in every season.
    const platform = await getPlatformProxy({
      configPath: resolve("apps/api/wrangler.jsonc"), persist: { path: join(state, "v3") }, remoteBindings: false,
    });
    try {
      const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
      const start = day(-5);
      const end = day(2);
      await platform.env.DB.prepare(`UPDATE festivals SET start_date = ?1, end_date = ?2,
        config_json = json_set(config_json, '$.startDate', ?1, '$.endDate', ?2)
        WHERE site_id = ?3 AND festival_key = ?4 AND year = ?5 AND version = ?6
      `).bind(start, end, festival.siteKey, festival.festivalKey, festival.year, festival.version).run();
      if (paymentFixture) {
        await seedPaymentFixture(platform.env.DB, festival.siteKey,
          `${festival.siteKey}/${festival.festivalKey}/${festival.year}/${festival.version}`);
      }
      if (publicationFixture) {
        await platform.env.DB.batch([
          platform.env.DB.prepare("UPDATE ad_configs SET enabled = 1, publisher_id = ?, slots_json = ?, route_allowlist_json = ? WHERE site_id = ?")
            .bind("ca-pub-0000000000000000", '["100"]', '["/","/new-year","/unknown"]', festival.siteKey),
          platform.env.DB.prepare("UPDATE sites SET config_json = ? WHERE id = ?")
            .bind(JSON.stringify({
              contactEmail: "help@festival.test",
              googleSiteVerification: "synthetic-search-console",
              analytics: { enabled: true, measurementId: "G-TEST1234" },
            }), festival.siteKey),
        ]);
      }
    } finally {
      await platform.dispose();
    }
  }

  let webConfig = "apps/web/wrangler.jsonc";
  let apiConfig = "apps/api/wrangler.jsonc";
  if (publicationFixture || challengeFixture || paymentFixture || launchHostname) {
    const web = JSON.parse(await readFile(webConfig, "utf8"));
    const api = JSON.parse(await readFile(apiConfig, "utf8"));
    web.main = resolve("apps/web", web.main);
    web.assets.directory = resolve("apps/web", web.assets.directory);
    if (publicationFixture) web.vars = { APP_ENV: "production", SITE_HOSTS: { "127.0.0.1": festival.siteKey } };
    api.main = resolve("apps/api", api.main);
    api.d1_databases[0].migrations_dir = resolve("migrations");
    if (publicationFixture) Object.assign(api.vars, {
      APP_ENV: "production", ADS_APPROVED: true, ADS_CMP_READY: true, GA4_APPROVED: true,
    });
    if (challengeFixture) Object.assign(api.vars, {
      TURNSTILE_ENABLED: true, TURNSTILE_SITE_KEY: "synthetic-challenge-site-key", TURNSTILE_SECRET_KEY: "synthetic-challenge-secret",
    });
    if (paymentFixture) {
      web.vars.LOCAL_PAYMENT_DEMO = true;
      Object.assign(api.vars, { ALLOW_TEST_PAYMENTS: true, LOCAL_PAYMENT_WEBHOOK_SECRET: demoPayment.secret });
    }
    if (launchHostname) {
      web.vars = { APP_ENV: "staging", SITE_HOSTS: { [launchHostname]: festival.siteKey } };
      api.vars.APP_ENV = "staging";
    }
    webConfig = join(directory, "web.json");
    apiConfig = join(directory, "api.json");
    await Promise.all([writeFile(webConfig, JSON.stringify(web)), writeFile(apiConfig, JSON.stringify(api))]);
  }
  worker = spawn(process.execPath, [wrangler, "dev", "--local", "-c", webConfig,
    "-c", apiConfig, "--persist-to", state, "--port", port, ...(paymentFixture ? ["--ip", "127.0.0.1"] : [])], { stdio: "inherit" });
  process.exitCode = await new Promise((done, fail) => {
    worker.once("error", fail);
    worker.once("exit", (code) => done(code ?? 0));
  });
} finally {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  await rm(directory, { recursive: true, force: true });
}
