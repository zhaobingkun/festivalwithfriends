import { createHash, generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { api } from "../apps/api/src/app";
import {
  signWaffoMerchantRequest,
  verifyWaffoWebhookSignature,
  waffoCheckoutPath,
} from "../packages/monetization/src/index";
import { deactivateProduct, listProducts, upsertProduct } from "../packages/monetization/src/products-admin";
import { localDatabase } from "./helpers/local-db";

const origin = "https://waffo-payments.test";
const siteId = "waffo-payments-test";
const festivalId = "winter-2099";
const freeTheme = "plain";
const paidTheme = "winter-silver";
const storeSlug = "festival-test-shop";
const storeId = "STO_TestShop123";
const merchantId = "MER_TestMerchant123";
const providerProductId = "PROD_WinterSilver299";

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

let db: D1Database;
let dispose: () => Promise<void>;
let mockOrigin = "";
let mockServer: ReturnType<typeof createServer>;
let failNextCheckout = false;
let lastCheckoutRequest: { headers: Record<string, string | string[] | undefined>; body: Record<string, unknown> } | undefined;
let ip = 0;

function signWebhookPayload(payload: object, timestampMs = Date.now(), privateKey = webhookKeys.privateKey) {
  const body = JSON.stringify(payload);
  const signature = sign("RSA-SHA256", Buffer.from(`${timestampMs}.${body}`), privateKey).toString("base64");
  return {
    body,
    headers: {
      "Content-Type": "application/json",
      "X-Waffo-Signature": `t=${timestampMs}, v1=${signature}`,
    },
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

beforeAll(async () => {
  mockServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const raw = await readBody(req);
    if (req.method !== "POST" || req.url !== waffoCheckoutPath) {
      res.writeHead(404).end();
      return;
    }
    const ts = String(req.headers["x-timestamp"] ?? "");
    const sig = String(req.headers["x-signature"] ?? "");
    const mid = String(req.headers["x-merchant-id"] ?? "");
    const bodyHash = createHash("sha256").update(raw).digest("base64");
    const canonical = ["POST", waffoCheckoutPath, ts, bodyHash].join("\n");
    const valid = mid === merchantId && verify("RSA-SHA256", Buffer.from(canonical), merchantKeys.publicKey, Buffer.from(sig, "base64"));
    if (!valid) {
      res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ errors: [{ message: "Bad signature" }] }));
      return;
    }
    if (failNextCheckout) {
      failNextCheckout = false;
      res.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ errors: [{ message: "Upstream error" }] }));
      return;
    }
    const body = JSON.parse(raw) as Record<string, unknown>;
    lastCheckoutRequest = { headers: req.headers, body };
    const sessionId = `chk_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      data: {
        sessionId,
        checkoutUrl: `${mockOrigin}/store/${storeSlug}/checkout/${sessionId}`,
      },
    }));
  });
  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", () => resolve()));
  const address = mockServer.address() as AddressInfo;
  mockOrigin = `http://127.0.0.1:${address.port}`;

  ({ db, dispose } = await localDatabase());
  const festival = {
    siteKey: siteId, festivalKey: "winter", year: 2099, version: 1, startDate: "2099-12-24",
    endDate: "2099-12-31", unlockMode: "daily", theme: freeTheme, themeKeys: [freeTheme, paidTheme],
    giftTypes: ["star"], maxGiftsPerVisitor: 3, maxMessageLength: 500,
  };
  await db.batch([
    db.prepare("INSERT INTO sites (id, site_key, name) VALUES (?, ?, 'Waffo fixture'), ('other', 'other', 'Other site')").bind(siteId, siteId),
    db.prepare("INSERT INTO site_domains (hostname, site_id) VALUES ('waffo-payments.test', ?), ('other.test', 'other')").bind(siteId),
    db.prepare("INSERT INTO festivals VALUES (?, ?, 'winter', 2099, 1, ?, ?, 'daily', ?)")
      .bind(festivalId, siteId, festival.startDate, festival.endDate, JSON.stringify(festival)),
    db.prepare("INSERT INTO monetization_configs (id, site_id, scope_key, mode, version, updated_at) VALUES (?, ?, 'site', 'HYBRID', 1, unixepoch())")
      .bind(siteId, siteId),
    db.prepare(`INSERT INTO feature_configs (site_id, scope_key, feature_key, enabled, access_mode, price_minor,
      currency, product_key, version, updated_at) VALUES (?, 'site', ?, 1, 'paid', 299, 'USD', 'waffo-winter-silver', 1, unixepoch())`)
      .bind(siteId, `theme.${paidTheme}`),
    ...festival.themeKeys.map((key) => db.prepare("INSERT INTO themes VALUES (?, ?, ?, ?)")
      .bind(`theme-${key}`, siteId, key, JSON.stringify({
        siteKey: siteId, themeKey: key, name: key === paidTheme ? "Winter Silver" : "Plain",
        colors: { background: "#000000", accent: "#CCCCCC", text: "#FFFFFF" },
      }))),
  ]);

  await upsertProduct(db, {
    siteId,
    festivalId,
    featureKey: `theme.${paidTheme}`,
    productKey: "waffo-winter-silver",
    priceMinor: 299,
    currency: "USD",
    provider: "waffo",
    providerProductId,
    active: true,
    actor: "ops@festival.test",
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  await dispose?.();
});

function fetchWaffoApi(
  path: string,
  init: RequestInit,
  overrides: Partial<{
    target: string;
    APP_ENV: string;
    PAYMENTS_ENABLED: boolean;
    WAFFO_MODE: "test" | "live";
    WAFFO_WEBHOOK_PUBLIC_KEY: string;
  }> = {},
) {
  const target = overrides.target ?? origin;
  const headers = new Headers(init.headers);
  headers.set("CF-Connecting-IP", `198.51.100.${++ip}`);
  return api.fetch(new Request(`${target}/api/v1${path}`, { ...init, headers }), {
    DB: db,
    APP_ENV: overrides.APP_ENV ?? "development",
    trustedSite: { hostname: new URL(target).hostname, siteKey: target === origin ? siteId : "other" },
    RATE_LIMIT_HMAC_KEY: "local-rate-limit-test-only",
    PAYMENTS_ENABLED: overrides.PAYMENTS_ENABLED ?? true,
    WAFFO_MODE: overrides.WAFFO_MODE ?? "test",
    WAFFO_STORE_SLUG: storeSlug,
    WAFFO_STORE_ID: storeId,
    WAFFO_MERCHANT_ID: merchantId,
    WAFFO_MERCHANT_PRIVATE_KEY: merchantKeys.privateKey,
    WAFFO_WEBHOOK_PUBLIC_KEY: overrides.WAFFO_WEBHOOK_PUBLIC_KEY ?? webhookKeys.publicKey,
    WAFFO_API_ORIGIN: mockOrigin,
  });
}

function request(path: string, options: {
  body?: object; method?: string; cookie?: string; key?: string;
} & Parameters<typeof fetchWaffoApi>[2] = {}) {
  return fetchWaffoApi(path, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      Origin: origin,
      ...(options.body && { "Content-Type": "application/json" }),
      ...(options.cookie && { Cookie: options.cookie }),
      ...(options.key && { "Idempotency-Key": options.key }),
    },
    body: options.body && JSON.stringify(options.body),
  }, options);
}

function cookieOf(response: Response, slug: string) {
  const cookie = response.headers.getSetCookie().find((item) => item.startsWith(`__Host-ff_manage_${slug}=`));
  expect(cookie).toBeDefined();
  return cookie!.split(";", 1)[0];
}

async function data<T>(response: Response) {
  return (await response.json<{ data: T }>()).data;
}

async function createCalendar() {
  const response = await request("/calendars", {
    body: { festivalId, nickname: "Alex", themeId: freeTheme, timezone: "UTC", allowAnonymous: true },
  });
  expect(response.status).toBe(201);
  const { slug, recoveryUrl } = await data<{ slug: string; recoveryUrl: string }>(response);
  return { slug, recoveryUrl, cookie: cookieOf(response, slug) };
}

describe("Waffo Pancake runtime payments", () => {
  it("signs merchant requests and verifies webhook signatures with Web Crypto", async () => {
    const body = JSON.stringify({ hello: "world" });
    const ts = Math.floor(Date.now() / 1000).toString();
    const escapedPrivatePem = merchantKeys.privateKey.replace(/\n/g, "\\n");
    const sig = await signWaffoMerchantRequest(waffoCheckoutPath, body, ts, escapedPrivatePem);
    const canonical = ["POST", waffoCheckoutPath, ts, createHash("sha256").update(body).digest("base64")].join("\n");
    expect(verify("RSA-SHA256", Buffer.from(canonical), merchantKeys.publicKey, Buffer.from(sig, "base64"))).toBe(true);

    const now = Date.now();
    const webhook = signWebhookPayload({ ok: true }, now);
    const raw = new TextEncoder().encode(webhook.body);
    const escapedPublicPem = webhookKeys.publicKey.replace(/\n/g, "\\n");
    const rawBase64Public = webhookKeys.publicKey
      .replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s+/g, "");
    expect(await verifyWaffoWebhookSignature(raw, webhook.headers["X-Waffo-Signature"], escapedPublicPem, now)).toBe(true);
    expect(await verifyWaffoWebhookSignature(raw, webhook.headers["X-Waffo-Signature"], rawBase64Public, now)).toBe(true);
    expect(await verifyWaffoWebhookSignature(new TextEncoder().encode(`${webhook.body} `), webhook.headers["X-Waffo-Signature"], webhookKeys.publicKey, now)).toBe(false);
    expect(await verifyWaffoWebhookSignature(raw, webhook.headers["X-Waffo-Signature"], webhookKeys.publicKey, now + 46 * 60_000)).toBe(false);
    expect(await verifyWaffoWebhookSignature(raw, webhook.headers["X-Waffo-Signature"], webhookKeys.publicKey, now - 61_000)).toBe(false);
  });

  it("enforces environment/mode safety gates, creates signed Waffo checkout sessions, and cleans up on upstream errors", async () => {
    const owner = await createCalendar();
    const body = { slug: owner.slug, themeId: paidTheme };

    // Safety gates: disabled, mismatched mode/environment
    expect((await request("/orders", { body, cookie: owner.cookie, key: "off", PAYMENTS_ENABLED: false })).status).toBe(404);
    expect((await request("/orders", { body, cookie: owner.cookie, key: "wrong-mode", APP_ENV: "production", WAFFO_MODE: "test" })).status).toBe(404);
    expect((await request("/orders", { body, cookie: owner.cookie, key: "wrong-dev", APP_ENV: "development", WAFFO_MODE: "live" })).status).toBe(404);

    // Upstream failure releases pending order so the owner can retry cleanly
    failNextCheckout = true;
    expect((await request("/orders", { body, cookie: owner.cookie, key: "first-attempt" })).status).toBe(503);

    // Successful checkout creation + idempotent replay
    const createdRes = await request("/orders", { body, cookie: owner.cookie, key: "second-attempt" });
    expect(createdRes.status).toBe(201);
    const created = await data<{ id: string; status: string; provider: string; checkoutUrl: string }>(createdRes);
    expect(created).toMatchObject({ status: "pending", provider: "waffo" });
    expect(created.checkoutUrl).toMatch(new RegExp(`^${mockOrigin}/store/${storeSlug}/checkout/chk_`));
    expect(lastCheckoutRequest?.body).toMatchObject({
      productId: providerProductId,
      currency: "USD",
      orderMerchantExternalId: created.id,
      priceSnapshot: { amount: "2.99", taxCategory: "digital_goods", taxIncluded: false },
      allowPromotionCodes: false,
      successUrl: `${origin}/manage/${owner.slug}?checkout=success#payments`,
      cancelUrl: `${origin}/manage/${owner.slug}?checkout=cancel#payments`,
    });

    const replayRes = await request("/orders", { body, cookie: owner.cookie, key: "second-attempt" });
    expect(replayRes.status).toBe(200);
    expect(await data(replayRes)).toEqual(created);

    // Management endpoint exposes pending order checkout URL and hides duplicate offer
    const manage = await data<{
      payments?: { mode: string; offers: unknown[]; orders: { id: string; checkoutUrl?: string }[] };
    }>(await request(`/manage/${owner.slug}`, { cookie: owner.cookie }));
    expect(manage.payments?.mode).toBe("test");
    expect(manage.payments?.offers).toHaveLength(0);
    expect(manage.payments?.orders.find((o) => o.id === created.id)?.checkoutUrl).toBe(created.checkoutUrl);
  });

  it("verifies signed Waffo webhooks, grants entitlements once, preserves across recovery, and revokes on refund", async () => {
    const owner = await createCalendar();
    const order = await data<{ id: string }>(await request("/orders", {
      body: { slug: owner.slug, themeId: paidTheme },
      cookie: owner.cookie,
      key: "webhook-order",
    }));

    const providerOrderId = "ORD_WaffoPaid001";
    const completedPayload = {
      id: "evt_waffo_paid_1",
      mode: "test",
      storeId,
      eventType: "order.completed",
      data: {
        orderId: providerOrderId,
        orderStatus: "completed",
        paymentStatus: "succeeded",
        currency: "USD",
        amount: "3.29",
        chargedAmount: "3.29",
        listPrice: { subtotal: "2.99", total: "3.29" },
        productId: providerProductId,
        orderMerchantExternalId: order.id,
      },
    };
    const signedPaid = signWebhookPayload(completedPayload);

    // Missing / tampered signature rejected with 401
    expect((await fetchWaffoApi("/payments/webhook", { method: "POST", body: signedPaid.body })).status).toBe(401);
    expect((await fetchWaffoApi("/payments/webhook", {
      method: "POST", body: `${signedPaid.body}\n`, headers: signedPaid.headers,
    })).status).toBe(401);

    // Mode, store, price, product, and cross-site mismatches rejected with 409
    expect((await fetchWaffoApi("/payments/webhook", {
      method: "POST", ...signWebhookPayload({ ...completedPayload, mode: "live" }),
    })).status).toBe(409);
    expect((await fetchWaffoApi("/payments/webhook", {
      method: "POST", ...signWebhookPayload({ ...completedPayload, storeId: "STO_OtherStore" }),
    })).status).toBe(409);
    expect((await fetchWaffoApi("/payments/webhook", {
      method: "POST", ...signWebhookPayload({
        ...completedPayload,
        id: "evt_bad_price",
        data: { ...completedPayload.data, listPrice: { subtotal: "1.99", total: "2.19" }, amount: "2.19", chargedAmount: "2.19" },
      }),
    })).status).toBe(409);
    expect((await fetchWaffoApi("/payments/webhook", {
      method: "POST", ...signWebhookPayload({
        ...completedPayload,
        id: "evt_bad_prod",
        data: { ...completedPayload.data, productId: "PROD_OtherProduct" },
      }),
    })).status).toBe(409);
    expect((await fetchWaffoApi("/payments/webhook", {
      method: "POST", ...signedPaid,
    }, { target: "https://other.test" })).status).toBe(409);

    // Unknown signed event types are safely acknowledged as ignored
    const ignoredRes = await fetchWaffoApi("/payments/webhook", {
      method: "POST", ...signWebhookPayload({ id: "evt_ignore_1", mode: "test", storeId, eventType: "checkout.session.created", data: {} }),
    });
    expect(ignoredRes.status).toBe(200);
    expect(await data(ignoredRes)).toEqual({ received: true, ignored: true });

    // Concurrent deliveries of valid order.completed grant entitlement exactly once and record tax-inclusive chargedMinor
    const deliveries = await Promise.all([
      fetchWaffoApi("/payments/webhook", { method: "POST", ...signedPaid }),
      fetchWaffoApi("/payments/webhook", { method: "POST", ...signedPaid }),
    ]);
    expect(deliveries.map((r) => r.status)).toEqual([200, 200]);
    expect(await db.prepare("SELECT count(*) AS n FROM entitlements WHERE order_id = ?").bind(order.id).first("n")).toBe(1);
    const stored = await data<{ status: string; chargedMinor: number; checkoutUrl?: string }>(
      await request(`/orders/${order.id}?slug=${owner.slug}`, { cookie: owner.cookie }),
    );
    expect(stored).toMatchObject({ status: "paid", chargedMinor: 329 });
    expect(stored.checkoutUrl).toBeUndefined();

    // Recovery preserves entitlement and lets owner apply theme
    const recovery = await request("/auth/recover", {
      body: { slug: owner.slug, token: new URLSearchParams(new URL(owner.recoveryUrl).hash.slice(1)).get("token") },
    });
    expect(recovery.status).toBe(200);
    owner.cookie = cookieOf(recovery, owner.slug);
    expect((await request(`/calendars/${owner.slug}`, { method: "PATCH", cookie: owner.cookie, body: { themeId: paidTheme } })).status).toBe(200);

    // Refund matched by providerOrderId alone revokes entitlement without breaking public display
    const refundRes = await fetchWaffoApi("/payments/webhook", {
      method: "POST",
      ...signWebhookPayload({
        id: "evt_waffo_refund_1",
        mode: "test",
        storeId,
        eventType: "order.refunded",
        data: { orderId: providerOrderId },
      }),
    });
    expect(refundRes.status).toBe(200);
    expect((await data<{ status: string }>(await request(`/orders/${order.id}?slug=${owner.slug}`, { cookie: owner.cookie }))).status).toBe("refunded");
    expect((await request(`/calendars/${owner.slug}`, { method: "PATCH", cookie: owner.cookie, body: { themeId: freeTheme } })).status).toBe(200);
    expect((await request(`/calendars/${owner.slug}`, { method: "PATCH", cookie: owner.cookie, body: { themeId: paidTheme } })).status).toBe(403);
  });

  it("releases expired checkout sessions and blocks late payments after cancellation", async () => {
    const owner = await createCalendar();
    const first = await data<{ id: string }>(await request("/orders", {
      body: { slug: owner.slug, themeId: paidTheme },
      cookie: owner.cookie,
      key: "expiring-order",
    }));
    // Simulate session expired 120 seconds ago
    await db.prepare("UPDATE orders SET checkout_expires_at = unixepoch() - 120 WHERE id = ?").bind(first.id).run();

    // Creating a new order cancels the expired pending one and succeeds
    const secondRes = await request("/orders", {
      body: { slug: owner.slug, themeId: paidTheme },
      cookie: owner.cookie,
      key: "fresh-order-after-expiry",
    });
    expect(secondRes.status).toBe(201);
    const second = await data<{ id: string }>(secondRes);
    expect(second.id).not.toBe(first.id);
    expect((await data<{ status: string }>(await request(`/orders/${first.id}?slug=${owner.slug}`, { cookie: owner.cookie }))).status).toBe("cancelled");

    // Late completion webhook for the cancelled first order must not grant entitlement
    const latePaid = await fetchWaffoApi("/payments/webhook", {
      method: "POST",
      ...signWebhookPayload({
        id: "evt_late_paid",
        mode: "test",
        storeId,
        eventType: "order.completed",
        data: {
          orderId: "ORD_LateCancelled1",
          orderStatus: "completed",
          paymentStatus: "succeeded",
          currency: "USD",
          amount: "2.99",
          chargedAmount: "2.99",
          listPrice: { subtotal: "2.99", total: "2.99" },
          orderMerchantExternalId: first.id,
        },
      }),
    });
    expect(latePaid.status).toBe(200);
    expect(await db.prepare("SELECT count(*) AS n FROM entitlements WHERE order_id = ?").bind(first.id).first("n")).toBe(0);
    expect((await data<{ status: string }>(await request(`/orders/${first.id}?slug=${owner.slug}`, { cookie: owner.cookie }))).status).toBe("cancelled");
  });

  it("manages small-batch paid products with validation and audit logs", async () => {
    await expect(upsertProduct(db, {
      siteId, festivalId, featureKey: "theme.crimson-lantern", productKey: "waffo-crimson",
      priceMinor: 199, currency: "USD", provider: "waffo", providerProductId: null, actor: "ops@festival.test",
    })).rejects.toThrow(/providerProductId/);

    const created = await upsertProduct(db, {
      siteId, festivalId, featureKey: "theme.crimson-lantern", productKey: "waffo-crimson",
      priceMinor: 199, currency: "USD", provider: "waffo", providerProductId: "PROD_Crimson199", actor: "ops@festival.test",
    });
    expect(created.created).toBe(true);
    const activeList = await listProducts(db, { siteId, festivalId });
    expect(activeList.some((item) => item.id === created.id && item.providerProductId === "PROD_Crimson199")).toBe(true);

    const deactivated = await deactivateProduct(db, { siteId, productId: created.id, actor: "ops@festival.test" });
    expect(deactivated.active).toBe(false);
    expect((await listProducts(db, { siteId, festivalId })).some((item) => item.id === created.id)).toBe(false);
    expect((await listProducts(db, { siteId, festivalId, includeInactive: true })).some((item) => item.id === created.id)).toBe(true);

    const auditCount = await db.prepare("SELECT count(*) AS n FROM audit_logs WHERE id IN (?, ?)")
      .bind(created.auditId, deactivated.auditId).first("n");
    expect(auditCount).toBe(2);
  });
});
