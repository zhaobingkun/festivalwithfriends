import { createHmac, randomUUID } from "node:crypto";

export const demoPayment = {
  secret: "synthetic-festival-payment-test-only",
  themeId: "winter-silver",
  productId: "local-theme-winter-silver-usd-299",
  priceMinor: 299,
  currency: "USD",
};

export async function seedPaymentFixture(db: D1Database, siteId: string, festivalId: string) {
  const featureKey = `theme.${demoPayment.themeId}`;
  const productKey = "local-winter-theme";
  await db.batch([
    db.prepare("UPDATE monetization_configs SET mode = 'HYBRID', version = version + 1 WHERE site_id = ? AND scope_key = 'site'")
      .bind(siteId),
    db.prepare(`INSERT INTO feature_configs (site_id, scope_key, feature_key, enabled, access_mode, price_minor,
      currency, product_key, version, updated_at) VALUES (?, 'site', ?, 1, 'paid', ?, ?, ?, 1, unixepoch())`)
      .bind(siteId, featureKey, demoPayment.priceMinor, demoPayment.currency, productKey),
    db.prepare(`INSERT INTO products (id, site_id, festival_id, feature_key, product_key, price_minor, currency)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(demoPayment.productId, siteId, festivalId, featureKey, productKey, demoPayment.priceMinor, demoPayment.currency),
  ]);
}

export function signPaymentFixture(orderId: string, status: string, fields: Record<string, string | number> = {}) {
  const body = JSON.stringify({
    id: `local-${randomUUID()}`, mode: "local", orderId, status,
    productId: demoPayment.productId, priceMinor: demoPayment.priceMinor, currency: demoPayment.currency,
    ...fields,
  });
  const signature = createHmac("sha256", demoPayment.secret).update(body).digest("hex");
  return { body, headers: { "Content-Type": "application/json", "x-festival-test-signature": signature } };
}
