import { Hono } from "hono";
import { z } from "zod";
import { configKey } from "@festival/festival-config";
import {
  createWaffoCheckoutSession,
  parseWaffoWebhookEvent,
  verifyPaymentSignature,
  verifyWaffoWebhookSignature,
} from "@festival/monetization";
import { ownerSessionSql, requireOwner, slugSchema, storedFestival } from "../calendar-store";
import { ApiError, invalidInput, notFound, readJson, type ApiEnv } from "../http";
import { findProducts, resolvePaymentRuntime } from "../local-payments";
import { getMonetization } from "../monetization";
import { hash, nowSeconds } from "../security";

export const localPaymentRoutes = new Hono<ApiEnv>();

const orderInput = z.strictObject({ slug: slugSchema, themeId: configKey });
const localEventSchema = z.strictObject({
  id: z.string().regex(/^[\w-]{1,128}$/),
  mode: z.literal("local"),
  orderId: z.uuid(),
  productId: z.string().min(1).max(128),
  priceMinor: z.int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  status: z.enum(["paid", "cancelled", "refunded", "disputed"]),
});

const orderFields = `id, feature_key AS featureKey, product_id AS productId,
  price_minor AS priceMinor, charged_minor AS chargedMinor, currency,
  config_version AS configVersion, status, provider,
  checkout_url AS checkoutUrl, checkout_expires_at AS checkoutExpiresAt`;

type StoredOrder = {
  id: string;
  featureKey: string;
  productId: string;
  priceMinor: number;
  chargedMinor: number | null;
  currency: string;
  configVersion: string;
  status: string;
  provider: "local" | "waffo";
  checkoutUrl: string | null;
  checkoutExpiresAt: number | null;
};

function formatOrderResponse(order: StoredOrder, now = nowSeconds()) {
  const activeCheckout = order.provider === "waffo" && order.status === "pending" &&
    order.checkoutUrl && order.checkoutExpiresAt && order.checkoutExpiresAt > now;
  return {
    id: order.id,
    featureKey: order.featureKey,
    productId: order.productId,
    priceMinor: order.priceMinor,
    currency: order.currency,
    configVersion: order.configVersion,
    status: order.status,
    ...(order.provider === "waffo" && {
      provider: order.provider,
      ...(order.chargedMinor !== null && { chargedMinor: order.chargedMinor }),
      ...(activeCheckout && { checkoutUrl: order.checkoutUrl, checkoutExpiresAt: order.checkoutExpiresAt }),
    }),
  };
}

const purchaseUnavailable = () => new ApiError(409, "PURCHASE_UNAVAILABLE", "This purchase is no longer available.");
const paymentMismatch = () => new ApiError(409, "PAYMENT_MISMATCH", "This payment does not match an order.");

function checkoutReturnUrls(requestUrl: string, slug: string) {
  const origin = new URL(requestUrl).origin;
  const encoded = encodeURIComponent(slug);
  return {
    successUrl: `${origin}/manage/${encoded}?checkout=success#payments`,
    cancelUrl: `${origin}/manage/${encoded}?checkout=cancel#payments`,
  };
}

localPaymentRoutes.post("/orders", async (context) => {
  const runtime = resolvePaymentRuntime(context.env);
  if (runtime.kind === "disabled") throw notFound();
  const { slug, themeId } = await readJson(context, orderInput);
  const { calendar, credential } = await requireOwner(context, slug);
  const { DB } = context.env;
  const key = context.req.header("Idempotency-Key");
  if (!key || !/^[\x21-\x7e]{1,128}$/.test(key)) throw invalidInput();
  const featureKey = `theme.${themeId}`;
  const keyHash = await hash(key);
  const priorOrder = () => DB.prepare(`SELECT ${orderFields} FROM orders
    WHERE site_id = ? AND calendar_id = ? AND key_hash = ?
  `).bind(calendar.siteId, calendar.id, keyHash).first<StoredOrder>();

  const prior = await priorOrder();
  if (prior) {
    if (prior.featureKey !== featureKey) {
      throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key was used for another theme.");
    }
    if (runtime.kind === "waffo" && prior.provider === "waffo" && prior.status === "pending" &&
        (!prior.checkoutUrl || !prior.checkoutExpiresAt || prior.checkoutExpiresAt <= nowSeconds() + 30)) {
      const providerProductId = await DB.prepare(
        "SELECT provider_product_id FROM products WHERE site_id = ? AND id = ? AND provider = 'waffo'",
      ).bind(calendar.siteId, prior.productId).first<string | null>("provider_product_id");
      if (providerProductId) {
        try {
          const session = await createWaffoCheckoutSession(runtime.config, {
            orderId: prior.id,
            providerProductId,
            priceMinor: prior.priceMinor,
            currency: prior.currency,
            ...checkoutReturnUrls(context.req.url, calendar.slug),
            idempotencyKey: `festival-checkout-${runtime.config.storeId}-${prior.id}-${Math.floor(nowSeconds() / 60)}`,
          });
          await DB.prepare(`
            UPDATE orders SET checkout_session_id = ?, checkout_url = ?, checkout_expires_at = ?
            WHERE site_id = ? AND id = ? AND status = 'pending'
          `).bind(session.sessionId, session.checkoutUrl, session.expiresAt, calendar.siteId, prior.id).run();
          prior.checkoutUrl = session.checkoutUrl;
          prior.checkoutExpiresAt = session.expiresAt;
        } catch {
          throw new ApiError(503, "SERVICE_UNAVAILABLE", "Checkout is temporarily unavailable. Please try again shortly.");
        }
      }
    }
    return context.json({ data: formatOrderResponse(prior) });
  }

  const [festival, commercial, products] = await Promise.all([
    storedFestival(DB, calendar),
    getMonetization(context.env, calendar.siteId, calendar.festivalId),
    findProducts(context.env, calendar),
  ]);
  if (!festival.themeKeys.includes(themeId)) throw invalidInput();
  const { productKey, access } = commercial.quoteFeature(featureKey);
  const product = products.find((candidate) =>
    candidate.featureKey === featureKey &&
    candidate.productKey === productKey &&
    candidate.priceMinor === access.effectivePrice.amountMinor &&
    candidate.currency === access.effectivePrice.currency,
  );
  if (access.reason !== "PAYMENT_DISABLED" || !product) throw purchaseUnavailable();
  if (runtime.kind === "waffo" && !product.providerProductId) throw purchaseUnavailable();

  if (runtime.kind === "waffo") {
    // Release expired unpaid checkout sessions so the owner can start a fresh checkout.
    await DB.prepare(`
      UPDATE orders SET status = 'cancelled'
      WHERE site_id = ? AND calendar_id = ? AND feature_key = ?
        AND provider = 'waffo' AND status = 'pending'
        AND checkout_expires_at IS NOT NULL AND checkout_expires_at <= unixepoch() - 60
    `).bind(calendar.siteId, calendar.id, featureKey).run();
  }

  const provider = runtime.kind === "waffo" ? "waffo" : "local";
  // Version and session guards are evaluated with the order insert, including on a concurrent edit.
  const { results: [created] } = await DB.prepare(`
    INSERT INTO orders (id, site_id, calendar_id, feature_key, product_id, price_minor, currency,
      config_version, key_hash, status, provider, created_at)
    SELECT ?1, p.site_id, c.id, p.feature_key, p.id, p.price_minor, p.currency, ?2, ?3, 'pending', p.provider, unixepoch()
    FROM products p JOIN calendars c ON c.site_id = p.site_id AND c.festival_id = p.festival_id
    WHERE c.id = ?4 AND p.id = ?5 AND p.active = 1
      AND p.price_minor = ?6 AND p.currency = ?7
      AND p.feature_key = ?8 AND p.product_key = ?9 AND p.provider = ?10 AND c.status <> 'disabled'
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
  `).bind(
    crypto.randomUUID(), access.configVersion, keyHash, calendar.id, product.id, product.priceMinor,
    product.currency, product.featureKey, product.productKey, provider, calendar.id, credential,
  ).all<StoredOrder>();

  if (created) {
    if (runtime.kind === "waffo") {
      try {
        const session = await createWaffoCheckoutSession(runtime.config, {
          orderId: created.id,
          providerProductId: product.providerProductId!,
          priceMinor: created.priceMinor,
          currency: created.currency,
          ...checkoutReturnUrls(context.req.url, calendar.slug),
        });
        await DB.prepare(`
          UPDATE orders SET checkout_session_id = ?, checkout_url = ?, checkout_expires_at = ?
          WHERE site_id = ? AND id = ? AND status = 'pending'
        `).bind(session.sessionId, session.checkoutUrl, session.expiresAt, calendar.siteId, created.id).run();
        created.checkoutUrl = session.checkoutUrl;
        created.checkoutExpiresAt = session.expiresAt;
      } catch {
        await DB.prepare(`
          UPDATE orders SET status = 'cancelled'
          WHERE site_id = ? AND id = ? AND status = 'pending' AND checkout_session_id IS NULL
        `).bind(calendar.siteId, created.id).run();
        throw new ApiError(503, "SERVICE_UNAVAILABLE", "Checkout is temporarily unavailable. Please try again shortly.");
      }
    }
    return context.json({ data: formatOrderResponse(created) }, 201);
  }

  const concurrent = await priorOrder();
  if (!concurrent) throw purchaseUnavailable();
  if (concurrent.featureKey !== featureKey) {
    throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key was used for another theme.");
  }
  return context.json({ data: formatOrderResponse(concurrent) });
});

localPaymentRoutes.get("/orders/:id", async (context) => {
  if (resolvePaymentRuntime(context.env).kind === "disabled") throw notFound();
  const slug = slugSchema.safeParse(context.req.query("slug"));
  if (!slug.success) throw invalidInput();
  const { calendar } = await requireOwner(context, slug.data);
  const order = await context.env.DB.prepare(
    `SELECT ${orderFields} FROM orders WHERE site_id = ? AND calendar_id = ? AND id = ?`,
  ).bind(calendar.siteId, calendar.id, context.req.param("id")).first<StoredOrder>();
  if (!order) throw notFound();
  return context.json({ data: formatOrderResponse(order) });
});

localPaymentRoutes.post("/payments/webhook", async (context) => {
  const runtime = resolvePaymentRuntime(context.env);
  if (runtime.kind === "disabled") throw notFound();
  const body = await context.req.arrayBuffer();
  const { DB } = context.env;
  const siteId = context.get("site").id;

  if (runtime.kind === "local") {
    if (!await verifyPaymentSignature(body, context.req.header("x-festival-test-signature") ?? "", runtime.secret)) {
      throw new ApiError(401, "INVALID_SIGNATURE", "This payment notification could not be verified.");
    }
    let input: unknown;
    try { input = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(body)); }
    catch { throw invalidInput(); }
    const parsed = localEventSchema.safeParse(input);
    if (!parsed.success) throw invalidInput();

    const { id, orderId, status, productId, priceMinor, currency } = parsed.data;
    const attempt = crypto.randomUUID();
    const accepted = `EXISTS (SELECT 1 FROM payment_events WHERE site_id = ?1 AND event_id = ?2 AND attempt_id = ?3)`;
    const [event, , , , replay] = await DB.batch([
      DB.prepare(`
        INSERT INTO payment_events (site_id, event_id, attempt_id, order_id, status, received_at)
        SELECT ?1, ?2, ?3, id, ?5, unixepoch() FROM orders
        WHERE site_id = ?1 AND id = ?4 AND provider = 'local'
          AND product_id = ?6 AND price_minor = ?7 AND currency = ?8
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
    if (!event.results.length && !replay.results.length) throw paymentMismatch();
    return context.json({ data: { received: true } });
  }

  // Waffo Pancake signed webhook handling
  const signature = context.req.header("x-waffo-signature") ?? "";
  if (!await verifyWaffoWebhookSignature(body, signature, runtime.config.webhookPublicKey)) {
    throw new ApiError(401, "INVALID_SIGNATURE", "This payment notification could not be verified.");
  }

  const parsed = parseWaffoWebhookEvent(body, { mode: runtime.config.mode, storeId: runtime.config.storeId });
  if (parsed.kind === "invalid") throw invalidInput();
  if (parsed.kind === "mismatch") throw paymentMismatch();
  if (parsed.kind === "ignored") return context.json({ data: { received: true, ignored: true } });

  const attempt = crypto.randomUUID();
  const accepted = `EXISTS (SELECT 1 FROM payment_events WHERE site_id = ?1 AND event_id = ?2 AND attempt_id = ?3)`;

  if (parsed.kind === "paid") {
    const { eventId, localOrderId, providerOrderId, subtotalMinor, chargedMinor, currency, providerProductId } = parsed;
    const [event, , , replay] = await DB.batch([
      DB.prepare(`
        INSERT INTO payment_events (site_id, event_id, attempt_id, order_id, status, received_at)
        SELECT ?1, ?2, ?3, o.id, 'paid', unixepoch()
        FROM orders o JOIN products p ON p.site_id = o.site_id AND p.id = o.product_id
        WHERE o.site_id = ?1 AND o.id = ?4 AND o.provider = 'waffo'
          AND o.price_minor = ?5 AND o.currency = ?6
          AND (?7 IS NULL OR (p.provider = 'waffo' AND p.provider_product_id = ?7))
          AND (o.provider_order_id IS NULL OR o.provider_order_id = ?8)
          AND NOT EXISTS (
            SELECT 1 FROM orders other WHERE other.site_id = ?1 AND other.provider_order_id = ?8 AND other.id <> o.id
          )
        ON CONFLICT DO NOTHING RETURNING event_id
      `).bind(siteId, eventId, attempt, localOrderId, subtotalMinor, currency, providerProductId ?? null, providerOrderId),
      DB.prepare(`
        UPDATE orders
        SET status = 'paid',
            provider_order_id = COALESCE(provider_order_id, ?5),
            charged_minor = COALESCE(charged_minor, ?6)
        WHERE site_id = ?1 AND id = ?4 AND ${accepted} AND status = 'pending'
      `).bind(siteId, eventId, attempt, localOrderId, providerOrderId, chargedMinor),
      DB.prepare(`
        INSERT INTO entitlements (site_id, order_id, granted_at)
        SELECT site_id, id, unixepoch() FROM orders
        WHERE site_id = ?1 AND id = ?4 AND status = 'paid' AND ${accepted}
          AND EXISTS (SELECT 1 FROM calendars c WHERE c.site_id = orders.site_id AND c.id = orders.calendar_id
            AND c.status <> 'disabled')
        ON CONFLICT DO NOTHING
      `).bind(siteId, eventId, attempt, localOrderId),
      DB.prepare(`
        SELECT 1 FROM payment_events e
        JOIN orders o ON e.site_id = o.site_id AND e.order_id = o.id
        JOIN products p ON p.site_id = o.site_id AND p.id = o.product_id
        WHERE e.site_id = ? AND e.event_id = ? AND e.order_id = ? AND e.status = 'paid'
          AND o.provider = 'waffo' AND o.price_minor = ? AND o.currency = ?
          AND (? IS NULL OR p.provider_product_id = ?)
          AND (o.provider_order_id IS NULL OR o.provider_order_id = ?)
      `).bind(siteId, eventId, localOrderId, subtotalMinor, currency, providerProductId ?? null, providerProductId ?? null, providerOrderId),
    ]);
    if (!event.results.length && !replay.results.length) throw paymentMismatch();
    return context.json({ data: { received: true } });
  }

  // Lifecycle events: cancelled / refunded / disputed
  const { eventId, status, localOrderId, providerOrderId } = parsed;
  const targetOrder = await DB.prepare(`
    SELECT id FROM orders
    WHERE site_id = ?1 AND provider = 'waffo'
      AND (?2 IS NULL OR id = ?2)
      AND (?3 IS NULL OR provider_order_id = ?3 OR (provider_order_id IS NULL AND id = ?2))
    LIMIT 2
  `).bind(siteId, localOrderId ?? null, providerOrderId ?? null).all<{ id: string }>();
  if (targetOrder.results.length !== 1) throw paymentMismatch();
  const orderId = targetOrder.results[0].id;

  const [event, , , replay] = await DB.batch([
    DB.prepare(`
      INSERT INTO payment_events (site_id, event_id, attempt_id, order_id, status, received_at)
      SELECT ?1, ?2, ?3, id, ?5, unixepoch() FROM orders
      WHERE site_id = ?1 AND id = ?4 AND provider = 'waffo'
        AND (?6 IS NULL OR provider_order_id IS NULL OR provider_order_id = ?6)
      ON CONFLICT DO NOTHING RETURNING event_id
    `).bind(siteId, eventId, attempt, orderId, status, providerOrderId ?? null),
    DB.prepare(`
      UPDATE orders
      SET status = ?5,
          provider_order_id = COALESCE(provider_order_id, ?6)
      WHERE site_id = ?1 AND id = ?4 AND ${accepted} AND (
        (status = 'pending') OR (status = 'paid' AND ?5 IN ('refunded', 'disputed')) OR
        (status = 'disputed' AND ?5 = 'refunded') OR (status = 'cancelled' AND ?5 IN ('refunded', 'disputed'))
      )
    `).bind(siteId, eventId, attempt, orderId, status, providerOrderId ?? null),
    DB.prepare(`
      UPDATE entitlements SET revoked_at = unixepoch()
      WHERE site_id = ?1 AND order_id = ?4 AND revoked_at IS NULL AND ${accepted}
        AND EXISTS (SELECT 1 FROM orders WHERE site_id = ?1 AND id = ?4 AND status IN ('refunded', 'disputed'))
    `).bind(siteId, eventId, attempt, orderId),
    DB.prepare(`
      SELECT 1 FROM payment_events
      WHERE site_id = ? AND event_id = ? AND order_id = ? AND status = ?
    `).bind(siteId, eventId, orderId, status),
  ]);
  if (!event.results.length && !replay.results.length) throw paymentMismatch();
  return context.json({ data: { received: true } });
});
