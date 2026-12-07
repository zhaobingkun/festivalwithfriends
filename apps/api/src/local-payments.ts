import { sql } from "drizzle-orm";
import type { calendars } from "@festival/database/schema";
import { waffoOfficialOrigin, waffoRuntimeConfigSchema, type WaffoRuntimeConfig } from "@festival/monetization";
import type { ApiBindings } from "./http";

type Calendar = typeof calendars.$inferSelect;

export type PaymentRuntime =
  | { kind: "disabled" }
  | { kind: "local"; secret: string }
  | { kind: "waffo"; config: WaffoRuntimeConfig };

export function localPaymentSecret(env: ApiBindings) {
  const secret = env.LOCAL_PAYMENT_WEBHOOK_SECRET;
  return env.APP_ENV === "development" && env.ALLOW_TEST_PAYMENTS === true && secret && secret.length >= 32
    ? secret : undefined;
}

export function resolvePaymentRuntime(env: ApiBindings): PaymentRuntime {
  if (env.PAYMENTS_ENABLED === true) {
    const expectedMode = env.APP_ENV === "production" ? "live" : "test";
    if (env.WAFFO_MODE !== expectedMode) {
      console.warn("Waffo payment mode does not match APP_ENV; payments disabled.");
      return { kind: "disabled" };
    }
    const apiOrigin = env.APP_ENV === "development" && env.WAFFO_API_ORIGIN
      ? env.WAFFO_API_ORIGIN
      : waffoOfficialOrigin;
    const parsed = waffoRuntimeConfigSchema.safeParse({
      mode: env.WAFFO_MODE,
      storeSlug: env.WAFFO_STORE_SLUG,
      storeId: env.WAFFO_STORE_ID,
      merchantId: env.WAFFO_MERCHANT_ID,
      merchantPrivateKey: env.WAFFO_MERCHANT_PRIVATE_KEY,
      webhookPublicKey: env.WAFFO_WEBHOOK_PUBLIC_KEY,
      apiOrigin,
    });
    if (!parsed.success) {
      console.warn("Waffo payment configuration incomplete; payments disabled.");
      return { kind: "disabled" };
    }
    return { kind: "waffo", config: parsed.data };
  }

  const secret = localPaymentSecret(env);
  if (secret) return { kind: "local", secret };
  return { kind: "disabled" };
}

export function purchasedThemeGuard(calendar: Calendar, featureKey: string) {
  return sql`EXISTS (
    SELECT 1 FROM orders o JOIN entitlements e ON e.site_id = o.site_id AND e.order_id = o.id
    WHERE o.site_id = ${calendar.siteId} AND o.calendar_id = ${calendar.id}
      AND o.feature_key = ${featureKey} AND o.status = 'paid' AND e.revoked_at IS NULL
  )`;
}

export async function purchasedFeatures(env: ApiBindings, calendar: Calendar) {
  if (resolvePaymentRuntime(env).kind === "disabled") return new Set<string>();
  const { results } = await env.DB.prepare(`
    SELECT o.feature_key FROM orders o JOIN entitlements e ON e.site_id = o.site_id AND e.order_id = o.id
    WHERE o.site_id = ? AND o.calendar_id = ? AND o.status = 'paid' AND e.revoked_at IS NULL
  `).bind(calendar.siteId, calendar.id).all<{ feature_key: string }>();
  return new Set(results.map(({ feature_key }) => feature_key));
}

export type ActiveProduct = {
  id: string;
  featureKey: string;
  productKey: string;
  priceMinor: number;
  currency: string;
  provider: "local" | "waffo";
  providerProductId: string | null;
};

export async function findProducts(env: ApiBindings, calendar: Calendar): Promise<ActiveProduct[]> {
  const runtime = resolvePaymentRuntime(env);
  if (runtime.kind === "disabled" || calendar.status === "disabled") return [];
  const provider = runtime.kind === "waffo" ? "waffo" : "local";
  const { results } = await env.DB.prepare(`
    SELECT id, feature_key AS featureKey, product_key AS productKey, price_minor AS priceMinor, currency,
      provider, provider_product_id AS providerProductId
    FROM products
    WHERE site_id = ? AND festival_id = ? AND active = 1 AND provider = ?
      AND (? <> 'waffo' OR provider_product_id IS NOT NULL)
  `).bind(calendar.siteId, calendar.festivalId, provider, provider).all<ActiveProduct>();
  return results;
}

export type StoredOrderSummary = {
  id: string;
  featureKey: string;
  priceMinor: number;
  chargedMinor: number | null;
  currency: string;
  status: string;
  provider: "local" | "waffo";
  checkoutUrl: string | null;
  checkoutExpiresAt: number | null;
};

export async function localOrderHistory(env: ApiBindings, calendar: Calendar) {
  const runtime = resolvePaymentRuntime(env);
  if (runtime.kind !== "local") return undefined;
  const { results } = await env.DB.prepare(`
    SELECT id, feature_key AS featureKey, price_minor AS priceMinor, currency, status
    FROM orders WHERE site_id = ? AND calendar_id = ? ORDER BY created_at DESC, id LIMIT 10
  `).bind(calendar.siteId, calendar.id).all<{
    id: string; featureKey: string; priceMinor: number; currency: string; status: string;
  }>();
  return results;
}

export async function waffoOrderHistory(env: ApiBindings, calendar: Calendar) {
  const runtime = resolvePaymentRuntime(env);
  if (runtime.kind !== "waffo") return undefined;
  const { results } = await env.DB.prepare(`
    SELECT id, feature_key AS featureKey, price_minor AS priceMinor, charged_minor AS chargedMinor,
      currency, status, provider, checkout_url AS checkoutUrl, checkout_expires_at AS checkoutExpiresAt
    FROM orders WHERE site_id = ? AND calendar_id = ? AND provider = 'waffo'
    ORDER BY created_at DESC, id LIMIT 10
  `).bind(calendar.siteId, calendar.id).all<StoredOrderSummary>();
  return results;
}
