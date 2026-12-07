import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPlatformProxy } from "wrangler";
import { deactivateProduct, listProducts, upsertProduct, upsertProductSchema } from "../packages/monetization/src/products-admin.ts";

const { positionals: [action], values } = parseArgs({
  options: {
    site: { type: "string" },
    festival: { type: "string" },
    feature: { type: "string" },
    "product-key": { type: "string" },
    price: { type: "string" },
    currency: { type: "string", default: "USD" },
    provider: { type: "string", default: "waffo" },
    "provider-product-id": { type: "string" },
    id: { type: "string" },
    inactive: { type: "boolean", default: false },
    "include-inactive": { type: "boolean", default: false },
    actor: { type: "string" },
    remote: { type: "boolean", default: false },
    config: { type: "string", default: "apps/api/wrangler.jsonc" },
  },
  allowPositionals: true,
});

if (!["list", "upsert", "deactivate"].includes(action ?? "") || !values.site) {
  throw new Error(
    "Usage: node scripts/products-ops.mjs <list|upsert|deactivate> --site <site-key> [--festival <key-year>] [--remote --config <path>]",
  );
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return String(value);
  return `'${String(value).replaceAll("'", "''")}'`;
}

function runRemoteSql(configPath, sql) {
  const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
  const result = spawnSync(process.execPath, [
    wrangler, "d1", "execute", "DB", "--remote", "--config", resolve(configPath), "--json", "--command", sql,
  ], {
    encoding: "utf8",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || "Remote D1 command failed.");
  }
  return JSON.parse(result.stdout);
}

if (values.remote) {
  const [siteLookup] = runRemoteSql(
    values.config,
    `SELECT id FROM sites WHERE site_key = ${sqlLiteral(values.site)} LIMIT 1;`,
  );
  const siteId = siteLookup?.results?.[0]?.id;
  if (!siteId) throw new Error("Site not found.");

  let festivalId;
  if (values.festival) {
    const [festivalLookup] = runRemoteSql(
      values.config,
      `SELECT id FROM festivals WHERE site_id = ${sqlLiteral(siteId)} AND festival_key || '-' || year = ${sqlLiteral(values.festival)} ORDER BY version DESC LIMIT 1;`,
    );
    festivalId = festivalLookup?.results?.[0]?.id;
    if (!festivalId) throw new Error("Festival not found for site.");
  }

  if (action === "list") {
    const [rows] = runRemoteSql(
      values.config,
      `SELECT id, site_id AS siteId, festival_id AS festivalId, feature_key AS featureKey,
        product_key AS productKey, price_minor AS priceMinor, currency, provider,
        provider_product_id AS providerProductId, active
      FROM products
      WHERE site_id = ${sqlLiteral(siteId)}
        ${festivalId ? `AND festival_id = ${sqlLiteral(festivalId)}` : ""}
        ${values["include-inactive"] ? "" : "AND active = 1"}
      ORDER BY festival_id, feature_key, price_minor, id;`,
    );
    console.log(JSON.stringify(rows?.results ?? [], null, 2));
  } else if (action === "upsert") {
    if (!festivalId) throw new Error("--festival is required for upsert.");
    const parsed = upsertProductSchema.parse({
      siteId,
      festivalId,
      featureKey: values.feature,
      productKey: values["product-key"],
      priceMinor: Number(values.price),
      currency: values.currency,
      provider: values.provider,
      providerProductId: values["provider-product-id"] ?? null,
      active: !values.inactive,
      actor: values.actor ?? "",
    });
    const [existingLookup] = runRemoteSql(
      values.config,
      `SELECT id, provider, provider_product_id AS providerProductId, active FROM products
      WHERE site_id = ${sqlLiteral(parsed.siteId)} AND festival_id = ${sqlLiteral(parsed.festivalId)}
        AND feature_key = ${sqlLiteral(parsed.featureKey)} AND product_key = ${sqlLiteral(parsed.productKey)}
        AND price_minor = ${parsed.priceMinor} AND currency = ${sqlLiteral(parsed.currency)} LIMIT 1;`,
    );
    const existing = existingLookup?.results?.[0] ?? null;
    const id = existing?.id ?? randomUUID();
    const auditId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const targetKey = JSON.stringify(["product", parsed.festivalId, parsed.featureKey, parsed.productKey]);
    const after = {
      id,
      festivalId: parsed.festivalId,
      featureKey: parsed.featureKey,
      productKey: parsed.productKey,
      priceMinor: parsed.priceMinor,
      currency: parsed.currency,
      provider: parsed.provider,
      providerProductId: parsed.providerProductId ?? null,
      active: parsed.active,
    };
    runRemoteSql(
      values.config,
      `INSERT INTO products (id, site_id, festival_id, feature_key, product_key, price_minor, currency, provider, provider_product_id, active)
      VALUES (${sqlLiteral(id)}, ${sqlLiteral(parsed.siteId)}, ${sqlLiteral(parsed.festivalId)}, ${sqlLiteral(parsed.featureKey)},
        ${sqlLiteral(parsed.productKey)}, ${parsed.priceMinor}, ${sqlLiteral(parsed.currency)}, ${sqlLiteral(parsed.provider)},
        ${sqlLiteral(parsed.providerProductId ?? null)}, ${Number(parsed.active)})
      ON CONFLICT (site_id, festival_id, feature_key, product_key, price_minor, currency)
      DO UPDATE SET provider = excluded.provider, provider_product_id = excluded.provider_product_id, active = excluded.active;
      INSERT INTO audit_logs (id, site_id, actor_id, action, target_key, before_json, after_json, created_at)
      VALUES (${sqlLiteral(auditId)}, ${sqlLiteral(parsed.siteId)}, ${sqlLiteral(parsed.actor)}, 'update',
        ${sqlLiteral(targetKey)}, ${sqlLiteral(existing ? JSON.stringify(existing) : null)}, ${sqlLiteral(JSON.stringify(after))}, ${now});`,
    );
    console.log(JSON.stringify({ id, auditId, created: !existing }, null, 2));
  } else if (action === "deactivate") {
    if (!values.id) throw new Error("--id is required for deactivate.");
    if (!/^[a-zA-Z0-9._@-]{1,100}$/.test(values.actor ?? "")) throw new Error("A valid --actor identifier is required.");
    const [existingLookup] = runRemoteSql(
      values.config,
      `SELECT id, festival_id AS festivalId, feature_key AS featureKey, product_key AS productKey,
        price_minor AS priceMinor, currency, provider, provider_product_id AS providerProductId, active
      FROM products WHERE site_id = ${sqlLiteral(siteId)} AND id = ${sqlLiteral(values.id)} LIMIT 1;`,
    );
    const existing = existingLookup?.results?.[0];
    if (!existing) throw new Error("Product not found for site.");
    const auditId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const targetKey = JSON.stringify(["product", existing.festivalId, existing.featureKey, existing.productKey]);
    runRemoteSql(
      values.config,
      `UPDATE products SET active = 0 WHERE site_id = ${sqlLiteral(siteId)} AND id = ${sqlLiteral(existing.id)};
      INSERT INTO audit_logs (id, site_id, actor_id, action, target_key, before_json, after_json, created_at)
      VALUES (${sqlLiteral(auditId)}, ${sqlLiteral(siteId)}, ${sqlLiteral(values.actor)}, 'update',
        ${sqlLiteral(targetKey)}, ${sqlLiteral(JSON.stringify(existing))}, ${sqlLiteral(JSON.stringify({ ...existing, active: 0 }))}, ${now});`,
    );
    console.log(JSON.stringify({ id: existing.id, auditId, active: false }, null, 2));
  }
  process.exit(0);
}

const platform = await getPlatformProxy({
  configPath: resolve(values.config),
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

  let result;
  if (action === "list") {
    result = await listProducts(DB, { siteId, festivalId: festivalId || undefined, includeInactive: values["include-inactive"] });
  } else if (action === "upsert") {
    if (!festivalId) throw new Error("--festival is required for upsert.");
    result = await upsertProduct(DB, {
      siteId,
      festivalId,
      featureKey: values.feature ?? "",
      productKey: values["product-key"] ?? "",
      priceMinor: Number(values.price),
      currency: values.currency,
      provider: values.provider,
      providerProductId: values["provider-product-id"] ?? null,
      active: !values.inactive,
      actor: values.actor ?? "",
    });
  } else {
    if (!values.id) throw new Error("--id is required for deactivate.");
    result = await deactivateProduct(DB, { siteId, productId: values.id, actor: values.actor ?? "" });
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await platform.dispose();
}
