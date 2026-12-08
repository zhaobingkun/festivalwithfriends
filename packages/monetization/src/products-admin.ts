import { z } from "zod";

const featureKeySchema = z.string().max(128).regex(/^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/);
const waffoProductIdSchema = z.string().regex(/^PROD_[A-Za-z0-9]{1,120}$/);
const actorSchema = z.string().regex(/^[a-zA-Z0-9._@-]{1,100}$/);
const productKeySchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/);
const currencySchema = z.string().regex(/^[A-Z]{3}$/);

export const upsertProductSchema = z.object({
  siteId: z.string().min(1).max(128),
  festivalId: z.string().min(1).max(160),
  featureKey: featureKeySchema,
  productKey: productKeySchema,
  priceMinor: z.int().positive(),
  currency: currencySchema,
  provider: z.enum(["local", "waffo"]),
  providerProductId: waffoProductIdSchema.nullable().optional(),
  active: z.boolean().default(true),
  actor: actorSchema,
}).refine((item) => item.provider === "waffo" ? Boolean(item.providerProductId) : !item.providerProductId, {
  message: "Waffo products require a PROD_... providerProductId; local products must omit it.",
});

export type ProductRow = {
  id: string;
  siteId: string;
  festivalId: string;
  featureKey: string;
  productKey: string;
  priceMinor: number;
  currency: string;
  provider: "local" | "waffo";
  providerProductId: string | null;
  active: number;
};

export async function listProducts(
  db: D1Database,
  filter: { siteId: string; festivalId?: string; includeInactive?: boolean },
): Promise<ProductRow[]> {
  const { results } = await db.prepare(`
    SELECT id, site_id AS siteId, festival_id AS festivalId, feature_key AS featureKey,
      product_key AS productKey, price_minor AS priceMinor, currency, provider,
      provider_product_id AS providerProductId, active
    FROM products
    WHERE site_id = ?1
      AND (?2 IS NULL OR festival_id = ?2)
      AND (?3 = 1 OR active = 1)
    ORDER BY festival_id, feature_key, price_minor, id
  `).bind(filter.siteId, filter.festivalId ?? null, filter.includeInactive ? 1 : 0).all<ProductRow>();
  return results;
}

export async function upsertProduct(db: D1Database, rawInput: z.input<typeof upsertProductSchema>) {
  const input = upsertProductSchema.parse(rawInput);
  const festival = await db.prepare("SELECT id FROM festivals WHERE site_id = ? AND id = ?")
    .bind(input.siteId, input.festivalId).first<{ id: string }>();
  if (!festival) throw new Error("Festival not found for site.");

  const existing = await db.prepare(`
    SELECT id, provider, provider_product_id AS providerProductId, active
    FROM products
    WHERE site_id = ? AND festival_id = ? AND feature_key = ? AND product_key = ? AND price_minor = ? AND currency = ?
  `).bind(
    input.siteId, input.festivalId, input.featureKey, input.productKey, input.priceMinor, input.currency,
  ).first<{ id: string; provider: string; providerProductId: string | null; active: number }>();

  const id = existing?.id ?? crypto.randomUUID();
  const auditId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const targetKey = JSON.stringify(["product", input.festivalId, input.featureKey, input.productKey]);
  const after = {
    id,
    festivalId: input.festivalId,
    featureKey: input.featureKey,
    productKey: input.productKey,
    priceMinor: input.priceMinor,
    currency: input.currency,
    provider: input.provider,
    providerProductId: input.providerProductId ?? null,
    active: input.active,
  };

  await db.batch([
    db.prepare(`
      INSERT INTO products (id, site_id, festival_id, feature_key, product_key, price_minor, currency,
        provider, provider_product_id, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (site_id, festival_id, feature_key, product_key, price_minor, currency)
      DO UPDATE SET provider = excluded.provider,
        provider_product_id = excluded.provider_product_id,
        active = excluded.active
    `).bind(
      id, input.siteId, input.festivalId, input.featureKey, input.productKey, input.priceMinor, input.currency,
      input.provider, input.providerProductId ?? null, Number(input.active),
    ),
    db.prepare(`
      INSERT INTO audit_logs (id, site_id, actor_id, action, target_key, before_json, after_json, created_at)
      VALUES (?, ?, ?, 'update', ?, ?, ?, ?)
    `).bind(
      auditId, input.siteId, input.actor, targetKey,
      existing ? JSON.stringify(existing) : null,
      JSON.stringify(after), now,
    ),
  ]);

  return { id, auditId, created: !existing };
}

export async function deactivateProduct(
  db: D1Database,
  input: { siteId: string; productId: string; actor: string },
) {
  const actor = actorSchema.parse(input.actor);
  const existing = await db.prepare(`
    SELECT id, festival_id AS festivalId, feature_key AS featureKey, product_key AS productKey,
      price_minor AS priceMinor, currency, provider, provider_product_id AS providerProductId, active
    FROM products WHERE site_id = ? AND id = ?
  `).bind(input.siteId, input.productId).first<ProductRow>();
  if (!existing) throw new Error("Product not found for site.");

  const auditId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const targetKey = JSON.stringify(["product", existing.festivalId, existing.featureKey, existing.productKey]);
  await db.batch([
    db.prepare("UPDATE products SET active = 0 WHERE site_id = ? AND id = ?").bind(input.siteId, input.productId),
    db.prepare(`
      INSERT INTO audit_logs (id, site_id, actor_id, action, target_key, before_json, after_json, created_at)
      VALUES (?, ?, ?, 'update', ?, ?, ?, ?)
    `).bind(
      auditId, input.siteId, actor, targetKey,
      JSON.stringify(existing),
      JSON.stringify({ ...existing, active: 0 }),
      now,
    ),
  ]);

  return { id: existing.id, auditId, active: false };
}
