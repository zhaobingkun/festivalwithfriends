import { Hono } from "hono";
import { z } from "zod";
import { configKey } from "@festival/festival-config";
import { verifyPaymentSignature } from "@festival/monetization";
import { ownerSessionSql, requireOwner, slugSchema, storedFestival } from "../calendar-store";
import { ApiError, invalidInput, notFound, readJson, type ApiEnv } from "../http";
import { findProducts, localPaymentSecret } from "../local-payments";
import { getMonetization } from "../monetization";
import { hash } from "../security";

export const localPaymentRoutes = new Hono<ApiEnv>();

const orderInput = z.strictObject({ slug: slugSchema, themeId: configKey });
const eventSchema = z.strictObject({
  id: z.string().regex(/^[\w-]{1,128}$/),
  mode: z.literal("local"),
  orderId: z.uuid(),
  productId: z.string().min(1).max(128),
  priceMinor: z.int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  status: z.enum(["paid", "cancelled", "refunded", "disputed"]),
});

const orderFields = `id, feature_key AS featureKey, product_id AS productId,
  price_minor AS priceMinor, currency, config_version AS configVersion, status`;
type Order = {
  id: string; featureKey: string; productId: string; priceMinor: number;
  currency: string; configVersion: string; status: string;
};

const purchaseUnavailable = () => new ApiError(409, "PURCHASE_UNAVAILABLE", "This purchase is no longer available.");

localPaymentRoutes.post("/orders", async (context) => {
  if (!localPaymentSecret(context.env)) throw notFound();
  const { slug, themeId } = await readJson(context, orderInput);
  const { calendar, credential } = await requireOwner(context, slug);
  const { DB } = context.env;
  const key = context.req.header("Idempotency-Key");
  if (!key || !/^[\x21-\x7e]{1,128}$/.test(key)) throw invalidInput();
  const featureKey = `theme.${themeId}`;
  const keyHash = await hash(key);
  const priorOrder = () => DB.prepare(`SELECT ${orderFields} FROM orders
    WHERE site_id = ? AND calendar_id = ? AND key_hash = ?
  `).bind(calendar.siteId, calendar.id, keyHash).first<Order>();
  const prior = await priorOrder();
  if (prior) {
    if (prior.featureKey !== featureKey) throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key was used for another theme.");
    return context.json({ data: prior });
  }

  const [festival, commercial, products] = await Promise.all([
    storedFestival(DB, calendar), getMonetization(context.env, calendar.siteId, calendar.festivalId),
    findProducts(context.env, calendar),
  ]);
  if (!festival.themeKeys.includes(themeId)) throw invalidInput();
  const { productKey, access } = commercial.quoteFeature(featureKey);
  const product = products.find((candidate) => candidate.featureKey === featureKey && candidate.productKey === productKey &&
      candidate.priceMinor === access.effectivePrice.amountMinor && candidate.currency === access.effectivePrice.currency);
  if (access.reason !== "PAYMENT_DISABLED" || !product) throw purchaseUnavailable();

  // Version and session guards are evaluated with the order insert, including on a concurrent edit.
  const { results: [created] } = await DB.prepare(`
    INSERT INTO orders (id, site_id, calendar_id, feature_key, product_id, price_minor, currency,
      config_version, key_hash, status, created_at)
    SELECT ?1, p.site_id, c.id, p.feature_key, p.id, p.price_minor, p.currency, ?2, ?3, 'pending', unixepoch()
    FROM products p JOIN calendars c ON c.site_id = p.site_id AND c.festival_id = p.festival_id
    WHERE c.id = ?4 AND p.id = ?5 AND p.active = 1 AND p.price_minor = ?6 AND p.currency = ?7
      AND p.feature_key = ?8 AND p.product_key = ?9 AND c.status <> 'disabled'
      AND EXISTS (${ownerSessionSql})
      AND NOT EXISTS (SELECT 1 FROM themes t WHERE t.site_id = c.site_id AND t.id = c.theme_id
        AND 'theme.' || t.theme_key = p.feature_key)
      AND ?2 = (
        COALESCE((SELECT version FROM monetization_configs WHERE site_id = c.site_id AND scope_key = 'site'), 0) || '.' ||
        COALESCE((SELECT version FROM monetization_configs WHERE site_id = c.site_id AND scope_key = 'festival:' || c.festival_id), 0) || '.' ||
        COALESCE((SELECT version FROM feature_configs WHERE site_id = c.site_id AND scope_key = 'site' AND feature_key = p.feature_key AND active = 1), 0) || '.' ||
        COALESCE((SELECT version FROM feature_configs WHERE site_id = c.site_id AND scope_key = 'festival:' || c.festival_id AND feature_key = p.feature_key AND active = 1), 0)
      )
    ON CONFLICT DO NOTHING RETURNING ${orderFields}
  `).bind(crypto.randomUUID(), access.configVersion, keyHash, calendar.id, product.id, product.priceMinor,
    product.currency, product.featureKey, product.productKey, calendar.id, credential).all<Order>();
  if (created) return context.json({ data: created }, 201);
  const concurrent = await priorOrder();
  if (!concurrent) throw purchaseUnavailable();
  if (concurrent.featureKey !== featureKey) throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key was used for another theme.");
  return context.json({ data: concurrent });
});

localPaymentRoutes.get("/orders/:id", async (context) => {
  if (!localPaymentSecret(context.env)) throw notFound();
  const slug = slugSchema.safeParse(context.req.query("slug"));
  if (!slug.success) throw invalidInput();
  const { calendar } = await requireOwner(context, slug.data);
  const order = await context.env.DB.prepare(`SELECT ${orderFields} FROM orders WHERE site_id = ? AND calendar_id = ? AND id = ?`)
    .bind(calendar.siteId, calendar.id, context.req.param("id")).first<Order>();
  if (!order) throw notFound();
  return context.json({ data: order });
});

localPaymentRoutes.post("/payments/webhook", async (context) => {
  const secret = localPaymentSecret(context.env);
  if (!secret) throw notFound();
  const body = await context.req.arrayBuffer();
  if (!await verifyPaymentSignature(body, context.req.header("x-festival-test-signature") ?? "", secret)) {
    throw new ApiError(401, "INVALID_SIGNATURE", "This payment notification could not be verified.");
  }
  let input: unknown;
  try { input = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(body)); }
  catch { throw invalidInput(); }
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) throw invalidInput();

  const { DB } = context.env;
  const siteId = context.get("site").id;
  const { id, orderId, status, productId, priceMinor, currency } = parsed.data;
  const attempt = crypto.randomUUID();
  const accepted = `EXISTS (SELECT 1 FROM payment_events WHERE site_id = ?1 AND event_id = ?2 AND attempt_id = ?3)`;
  const [event, , , , replay] = await DB.batch([
    DB.prepare(`
      INSERT INTO payment_events (site_id, event_id, attempt_id, order_id, status, received_at)
      SELECT ?1, ?2, ?3, id, ?5, unixepoch() FROM orders
      WHERE site_id = ?1 AND id = ?4 AND product_id = ?6 AND price_minor = ?7 AND currency = ?8
      ON CONFLICT DO NOTHING RETURNING event_id
    `).bind(siteId, id, attempt, orderId, status, productId, priceMinor, currency),
    DB.prepare(`
      UPDATE orders SET status = ?5 WHERE site_id = ?1 AND id = ?4 AND ${accepted} AND (
        (status = 'pending') OR (status = 'paid' AND ?5 IN ('refunded', 'disputed')) OR
        (status = 'disputed' AND ?5 = 'refunded') OR (status = 'cancelled' AND ?5 IN ('refunded', 'disputed'))
      )
    `).bind(siteId, id, attempt, orderId, status),
    DB.prepare(`
      INSERT INTO entitlements (site_id, order_id, granted_at)
      SELECT site_id, id, unixepoch() FROM orders WHERE site_id = ?1 AND id = ?4 AND status = 'paid' AND ${accepted}
        AND EXISTS (SELECT 1 FROM calendars c WHERE c.site_id = orders.site_id AND c.id = orders.calendar_id
          AND c.status <> 'disabled')
      ON CONFLICT DO NOTHING
    `).bind(siteId, id, attempt, orderId),
    DB.prepare(`
      UPDATE entitlements SET revoked_at = unixepoch() WHERE site_id = ?1 AND order_id = ?4
        AND revoked_at IS NULL AND ${accepted}
        AND EXISTS (SELECT 1 FROM orders WHERE site_id = ?1 AND id = ?4 AND status IN ('refunded', 'disputed'))
    `).bind(siteId, id, attempt, orderId),
    DB.prepare(`
      SELECT 1 FROM payment_events e JOIN orders o ON e.site_id = o.site_id AND e.order_id = o.id
      WHERE e.site_id = ? AND e.event_id = ? AND e.order_id = ? AND e.status = ?
        AND o.product_id = ? AND o.price_minor = ? AND o.currency = ?
    `).bind(siteId, id, orderId, status, productId, priceMinor, currency),
  ]);
  if (!event.results.length && !replay.results.length) throw new ApiError(409, "PAYMENT_MISMATCH", "This payment does not match an order.");
  return context.json({ data: { received: true } });
});
