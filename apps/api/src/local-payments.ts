import { sql } from "drizzle-orm";
import type { calendars } from "@festival/database/schema";
import type { ApiBindings } from "./http";

type Calendar = typeof calendars.$inferSelect;

export function localPaymentSecret(env: ApiBindings) {
  const secret = env.LOCAL_PAYMENT_WEBHOOK_SECRET;
  return env.APP_ENV === "development" && env.ALLOW_TEST_PAYMENTS === true && secret && secret.length >= 32
    ? secret : undefined;
}

export function purchasedThemeGuard(calendar: Calendar, featureKey: string) {
  return sql`EXISTS (
    SELECT 1 FROM orders o JOIN entitlements e ON e.site_id = o.site_id AND e.order_id = o.id
    WHERE o.site_id = ${calendar.siteId} AND o.calendar_id = ${calendar.id}
      AND o.feature_key = ${featureKey} AND o.status = 'paid' AND e.revoked_at IS NULL
  )`;
}

export async function purchasedFeatures(env: ApiBindings, calendar: Calendar) {
  if (!localPaymentSecret(env)) return new Set<string>();
  const { results } = await env.DB.prepare(`
    SELECT o.feature_key FROM orders o JOIN entitlements e ON e.site_id = o.site_id AND e.order_id = o.id
    WHERE o.site_id = ? AND o.calendar_id = ? AND o.status = 'paid' AND e.revoked_at IS NULL
  `).bind(calendar.siteId, calendar.id).all<{ feature_key: string }>();
  return new Set(results.map(({ feature_key }) => feature_key));
}

export async function findProducts(env: ApiBindings, calendar: Calendar) {
  if (!localPaymentSecret(env) || calendar.status === "disabled") return [];
  const { results } = await env.DB.prepare(`
    SELECT id, feature_key AS featureKey, product_key AS productKey, price_minor AS priceMinor, currency
    FROM products WHERE site_id = ? AND festival_id = ? AND active = 1
  `).bind(calendar.siteId, calendar.festivalId).all<{
    id: string; featureKey: string; productKey: string; priceMinor: number; currency: string;
  }>();
  return results;
}

export async function localOrderHistory(env: ApiBindings, calendar: Calendar) {
  if (!localPaymentSecret(env)) return undefined;
  const { results } = await env.DB.prepare(`
    SELECT id, feature_key AS featureKey, price_minor AS priceMinor, currency, status
    FROM orders WHERE site_id = ? AND calendar_id = ? ORDER BY created_at DESC, id LIMIT 10
  `).bind(calendar.siteId, calendar.id).all<{
    id: string; featureKey: string; priceMinor: number; currency: string; status: string;
  }>();
  return results;
}

export async function verifyLocalPayment(body: ArrayBuffer, signature: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const digest = Uint8Array.from(signature.match(/../g)!, (byte) => Number.parseInt(byte, 16));
  return crypto.subtle.verify("HMAC", key, digest, body);
}
