import { spawn, spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { createServer } from "node:http";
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
const waffoFixture = process.argv[3] === "--mock-waffo";
const launchHostname = process.argv[3] === "--launch" ? process.argv[4] : undefined;
const directory = await mkdtemp(join(tmpdir(), "festival-e2e-"));
const state = join(directory, "state");
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
let worker;
let mockWaffoServer;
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
      if (waffoFixture) {
        const festivalId = `${festival.siteKey}/${festival.festivalKey}/${festival.year}/${festival.version}`;
        const featureKey = `theme.${demoPayment.themeId}`;
        const productKey = "waffo-winter-silver";
        await platform.env.DB.batch([
          platform.env.DB.prepare("UPDATE monetization_configs SET mode = 'HYBRID', version = version + 1 WHERE site_id = ? AND scope_key = 'site'")
            .bind(festival.siteKey),
          platform.env.DB.prepare(`INSERT INTO feature_configs (site_id, scope_key, feature_key, enabled, access_mode, price_minor,
            currency, product_key, version, updated_at) VALUES (?, 'site', ?, 1, 'paid', ?, ?, ?, 1, unixepoch())`)
            .bind(festival.siteKey, featureKey, demoPayment.priceMinor, demoPayment.currency, productKey),
          platform.env.DB.prepare(`INSERT INTO products (id, site_id, festival_id, feature_key, product_key, price_minor, currency,
            provider, provider_product_id, active) VALUES (?, ?, ?, ?, ?, ?, ?, 'waffo', 'PROD_E2EWinterSilver', 1)`)
            .bind("waffo-theme-winter-silver-usd-299", festival.siteKey, festivalId, featureKey, productKey, demoPayment.priceMinor, demoPayment.currency),
        ]);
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
  if (publicationFixture || challengeFixture || paymentFixture || waffoFixture || launchHostname) {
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
    if (waffoFixture) {
      const storeSlug = "festival-e2e-shop";
      const storeId = "STO_E2EShop01";
      const merchantId = "MER_E2EMerchant01";
      const merchantKeys = generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      });
      const webhookKeys = generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      });
      const sessions = new Map();
      let mockOrigin = "";
      mockWaffoServer = createServer((req, res) => {
        const chunks = [];
        req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        req.on("end", async () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          const reqUrl = new URL(req.url ?? "/", mockOrigin);
          if (req.method === "POST" && reqUrl.pathname === "/v1/actions/checkout/create-session") {
            const ts = String(req.headers["x-timestamp"] ?? "");
            const sig = String(req.headers["x-signature"] ?? "");
            const canonical = ["POST", "/v1/actions/checkout/create-session", ts, createHash("sha256").update(raw).digest("base64")].join("\n");
            const ok = req.headers["x-merchant-id"] === merchantId &&
              verify("RSA-SHA256", Buffer.from(canonical), merchantKeys.publicKey, Buffer.from(sig, "base64"));
            if (!ok) {
              res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ errors: [{ message: "Unauthorized" }] }));
              return;
            }
            const body = JSON.parse(raw);
            const sessionId = `chk_${randomUUID().replaceAll("-", "").slice(0, 14)}`;
            sessions.set(sessionId, body);
            res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
              data: { sessionId, checkoutUrl: `${mockOrigin}/store/${storeSlug}/checkout/${sessionId}` },
            }));
            return;
          }
          const checkoutMatch = reqUrl.pathname.match(/^\/store\/[^/]+\/checkout\/([A-Za-z0-9_-]+)$/);
          if (req.method === "GET" && checkoutMatch) {
            const session = sessions.get(checkoutMatch[1]);
            if (!session) { res.writeHead(404).end("Not found"); return; }
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html>
              <html lang="en"><body>
                <h1>Waffo Test Checkout</h1>
                <p>Amount: $${session.priceSnapshot.amount} ${session.currency}</p>
                <form method="post" action="/complete/${checkoutMatch[1]}">
                  <button type="submit">Complete test payment</button>
                </form>
              </body></html>`);
            return;
          }
          const completeMatch = reqUrl.pathname.match(/^\/complete\/([A-Za-z0-9_-]+)$/);
          if (req.method === "POST" && completeMatch) {
            const session = sessions.get(completeMatch[1]);
            if (!session) { res.writeHead(404).end("Not found"); return; }
            const payload = JSON.stringify({
              id: `evt_e2e_${randomUUID().slice(0, 8)}`,
              mode: "test",
              storeId,
              eventType: "order.completed",
              data: {
                orderId: `ORD_E2E${randomUUID().replaceAll("-", "").slice(0, 10)}`,
                orderStatus: "completed",
                paymentStatus: "succeeded",
                currency: session.currency,
                amount: session.priceSnapshot.amount,
                chargedAmount: session.priceSnapshot.amount,
                listPrice: { subtotal: session.priceSnapshot.amount, total: session.priceSnapshot.amount },
                productId: session.productId,
                orderMerchantExternalId: session.orderMerchantExternalId,
              },
            });
            const tsMs = Date.now();
            const sig = sign("RSA-SHA256", Buffer.from(`${tsMs}.${payload}`), webhookKeys.privateKey).toString("base64");
            const webhookRes = await fetch(`http://127.0.0.1:${port}/api/v1/payments/webhook`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "X-Waffo-Signature": `t=${tsMs}, v1=${sig}` },
              body: payload,
            });
            if (!webhookRes.ok) {
              res.writeHead(502).end(`Webhook failed: ${webhookRes.status}`);
              return;
            }
            res.writeHead(303, { Location: session.successUrl }).end();
            return;
          }
          res.writeHead(404).end();
        });
      });
      await new Promise((resolveReady) => mockWaffoServer.listen(0, "127.0.0.1", resolveReady));
      mockOrigin = `http://127.0.0.1:${mockWaffoServer.address().port}`;
      Object.assign(web.vars, { PAYMENTS_ENABLED: true, WAFFO_CHECKOUT_ORIGIN: mockOrigin });
      Object.assign(api.vars, {
        PAYMENTS_ENABLED: true,
        WAFFO_MODE: "test",
        WAFFO_STORE_SLUG: storeSlug,
        WAFFO_STORE_ID: storeId,
        WAFFO_MERCHANT_ID: merchantId,
        WAFFO_MERCHANT_PRIVATE_KEY: merchantKeys.privateKey,
        WAFFO_WEBHOOK_PUBLIC_KEY: webhookKeys.publicKey,
        WAFFO_API_ORIGIN: mockOrigin,
      });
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
    "-c", apiConfig, "--persist-to", state, "--port", port, ...(paymentFixture || waffoFixture ? ["--ip", "127.0.0.1"] : [])], { stdio: "inherit" });
  process.exitCode = await new Promise((done, fail) => {
    worker.once("error", fail);
    worker.once("exit", (code) => done(code ?? 0));
  });
} finally {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  if (mockWaffoServer) await new Promise((done) => mockWaffoServer.close(done));
  await rm(directory, { recursive: true, force: true });
}
