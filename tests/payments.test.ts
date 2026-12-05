import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { api } from "../apps/api/src/app";
import { localDatabase } from "./helpers/local-db";
import { demoPayment, seedPaymentFixture, signPaymentFixture } from "./helpers/payment-fixture";

const origin = "https://payments.test";
const siteId = "payments-test";
const festivalId = "winter-2099";
const freeTheme = "plain";
let db: D1Database;
let dispose: () => Promise<void>;
let ip = 0;

beforeAll(async () => {
  ({ db, dispose } = await localDatabase());
  const festival = {
    siteKey: siteId, festivalKey: "winter", year: 2099, version: 1, startDate: "2099-12-24",
    endDate: "2099-12-31", unlockMode: "daily", theme: freeTheme, themeKeys: [freeTheme, demoPayment.themeId],
    giftTypes: ["star"], maxGiftsPerVisitor: 3, maxMessageLength: 500,
  };
  await db.batch([
    db.prepare("INSERT INTO sites (id, site_key, name) VALUES (?, ?, 'Payment fixture'), ('other', 'other', 'Other site')").bind(siteId, siteId),
    db.prepare("INSERT INTO site_domains (hostname, site_id) VALUES ('payments.test', ?), ('other.test', 'other')").bind(siteId),
    db.prepare("INSERT INTO festivals VALUES (?, ?, 'winter', 2099, 1, ?, ?, 'daily', ?)")
      .bind(festivalId, siteId, festival.startDate, festival.endDate, JSON.stringify(festival)),
    db.prepare("INSERT INTO monetization_configs (id, site_id, scope_key, mode, version, updated_at) VALUES (?, ?, 'site', 'FREE', 1, unixepoch())")
      .bind(siteId, siteId),
    ...festival.themeKeys.map((key) => db.prepare("INSERT INTO themes VALUES (?, ?, ?, ?)")
      .bind(`theme-${key}`, siteId, key, JSON.stringify({
        siteKey: siteId, themeKey: key, name: key, colors: { background: "#000000", accent: "#CCCCCC", text: "#FFFFFF" },
      }))),
  ]);
  await seedPaymentFixture(db, siteId, festivalId);
});

afterAll(async () => dispose?.());

function request(path: string, options: {
  body?: object; method?: string; cookie?: string; key?: string; environment?: string; disable?: boolean;
} = {}) {
  return fetchApi(path, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      Origin: origin,
      ...(options.body && { "Content-Type": "application/json" }),
      ...(options.cookie && { Cookie: options.cookie }),
      ...(options.key && { "Idempotency-Key": options.key }),
    },
    body: options.body && JSON.stringify(options.body),
  }, origin, options.environment, options.disable);
}

function fetchApi(path: string, init: RequestInit, target = origin, APP_ENV = "development", disable = false) {
  const headers = new Headers(init.headers);
  headers.set("CF-Connecting-IP", `192.0.2.${++ip}`);
  return api.fetch(new Request(`${target}/api/v1${path}`, { ...init, headers }), {
    DB: db, APP_ENV, trustedSite: { hostname: new URL(target).hostname, siteKey: target === origin ? siteId : "other" },
    RATE_LIMIT_HMAC_KEY: "local-rate-limit-test-only", ALLOW_TEST_PAYMENTS: !disable,
    LOCAL_PAYMENT_WEBHOOK_SECRET: demoPayment.secret,
  });
}

function cookieOf(response: Response, slug: string) {
  const cookie = response.headers.getSetCookie().find((item) => item.startsWith(`__Host-ff_manage_${slug}=`));
  expect(cookie).toBeDefined();
  return cookie!.split(";", 1)[0];
}

async function data<T>(response: Response) {
  return (await response.json<{ data: T }>()).data;
}

async function calendar() {
  const response = await request("/calendars", { body: {
    festivalId, nickname: "Alex", themeId: freeTheme, timezone: "UTC", allowAnonymous: true,
  } });
  expect(response.status).toBe(201);
  const { slug, recoveryUrl } = await data<{ slug: string; recoveryUrl: string }>(response);
  return { slug, recoveryUrl, cookie: cookieOf(response, slug) };
}

function buy(owner: Awaited<ReturnType<typeof calendar>>, key = "test-purchase") {
  return request("/orders", { body: { slug: owner.slug, themeId: demoPayment.themeId }, cookie: owner.cookie, key });
}

function notify(input: ReturnType<typeof signPaymentFixture>, target = origin) {
  return fetchApi("/payments/webhook", { method: "POST", ...input }, target);
}

function readOrder(owner: Awaited<ReturnType<typeof calendar>>, id: string) {
  return request(`/orders/${id}?slug=${owner.slug}`, { cookie: owner.cookie });
}

describe("local theme purchase", () => {
  it("gates checkout, guards ownership, and makes concurrent order creation idempotent", async () => {
    const owner = await calendar();
    const other = await calendar();
    const body = { slug: owner.slug, themeId: demoPayment.themeId };
    expect((await request("/orders", { body, cookie: owner.cookie, key: "off", disable: true })).status).toBe(404);
    expect((await request("/orders", { body, cookie: owner.cookie, key: "off", environment: "staging" })).status).toBe(404);
    expect((await request("/orders", { body, cookie: owner.cookie, key: "off", environment: "production" })).status).toBe(404);
    expect((await request("/orders", { body, cookie: other.cookie, key: "blocked" })).status).toBe(401);
    const forged = await fetchApi("/orders", { method: "POST", body: JSON.stringify(body), headers: {
      "Content-Type": "application/json", "Idempotency-Key": "cross-origin", Cookie: owner.cookie, Origin: "https://other.test",
    } });
    expect(forged.status).toBe(403);
    const attempts = await Promise.all([buy(owner), buy(owner)]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 201]);
    const [first, retry] = await Promise.all(attempts.map((response) => data<{ id: string }>(response)));
    expect(first).toEqual(retry);
    expect(first).toMatchObject({ priceMinor: 299, currency: "USD", status: "pending" });
    expect((await buy(owner, "another-request")).status).toBe(409);
    expect((await readOrder(other, first.id)).status).toBe(404);
    expect((await request(`/calendars/${owner.slug}`, { method: "PATCH", cookie: owner.cookie, body: { themeId: demoPayment.themeId } })).status).toBe(403);
  });

  it("checks callback scope, signature, price and event ID, grants once, and recovers the calendar entitlement", async () => {
    const owner = await calendar();
    const { id } = await data<{ id: string }>(await buy(owner));
    const paid = signPaymentFixture(id, "paid", { id: "fixture-paid" });
    expect((await fetchApi("/payments/webhook", { method: "POST", ...paid,
      headers: { ...paid.headers, Origin: origin },
    }, origin, "production")).status).toBe(404);
    expect((await fetchApi("/payments/webhook", { method: "POST", body: paid.body })).status).toBe(401);
    expect((await notify({ ...paid, body: `${paid.body}\n` })).status).toBe(401);
    expect((await notify(paid, "https://other.test")).status).toBe(409);
    expect((await notify(signPaymentFixture(id, "paid", { priceMinor: 1 }))).status).toBe(409);
    expect((await notify(signPaymentFixture(id, "paid", { currency: "EUR" }))).status).toBe(409);
    expect((await notify(signPaymentFixture(id, "paid", { productId: "different-product" }))).status).toBe(409);
    expect((await data<{ status: string }>(await readOrder(owner, id))).status).toBe("pending");
    const deliveries = await Promise.all([notify(paid), notify(paid)]);
    expect(deliveries.map(({ status }) => status)).toEqual([200, 200]);
    expect((await notify(signPaymentFixture(id, "refunded", { id: "fixture-paid" }))).status).toBe(409);
    expect(await db.prepare("SELECT count(*) AS n FROM entitlements WHERE order_id = ?").bind(id).first("n")).toBe(1);
    expect(await db.prepare("SELECT count(*) AS n FROM payment_events WHERE order_id = ?").bind(id).first("n")).toBe(1);

    const recovery = await request("/auth/recover", { body: { slug: owner.slug,
      token: new URLSearchParams(new URL(owner.recoveryUrl).hash.slice(1)).get("token"),
    } });
    expect(recovery.status).toBe(200);
    owner.cookie = cookieOf(recovery, owner.slug);
    const management = await data<{ themes: { id: string }[] }>(await request(`/manage/${owner.slug}`, { cookie: owner.cookie }));
    expect(management.themes.map(({ id: key }) => key)).toContain(demoPayment.themeId);
    const setTheme = (themeId: string) => request(`/calendars/${owner.slug}`, { method: "PATCH", cookie: owner.cookie, body: { themeId } });
    expect((await setTheme(demoPayment.themeId)).status).toBe(200);
    expect((await notify(signPaymentFixture(id, "refunded"))).status).toBe(200);
    expect((await notify(paid)).status).toBe(200);
    expect((await data<{ status: string }>(await readOrder(owner, id))).status).toBe("refunded");
    const publicCalendar = await data<{ theme: { id: string } }>(await request(`/calendars/${owner.slug}`));
    expect(publicCalendar.theme.id).toBe(demoPayment.themeId);
    expect((await setTheme(freeTheme)).status).toBe(200);
    expect((await setTheme(demoPayment.themeId)).status).toBe(403);
  });

  it("keeps an in-flight price through a mode change and prevents late payment from reopening cancelled or disputed orders", async () => {
    const owner = await calendar();
    const second = await calendar();
    const third = await calendar();
    const { id } = await data<{ id: string }>(await buy(owner));
    const { id: cancelled } = await data<{ id: string }>(await buy(second));
    const { id: disputed } = await data<{ id: string }>(await buy(third));
    const setMode = db.prepare("UPDATE monetization_configs SET mode = ?, version = version + 1 WHERE site_id = ?");
    const setPrice = db.prepare("UPDATE feature_configs SET price_minor = ?, version = version + 1 WHERE site_id = ? AND feature_key = ?");
    await db.batch([setMode.bind("FREE", siteId), setPrice.bind(399, siteId, `theme.${demoPayment.themeId}`)]);
    try {
      const fourth = await calendar();
      expect((await buy(fourth)).status).toBe(409);
      expect((await notify(signPaymentFixture(id, "paid", { priceMinor: 399 }))).status).toBe(409);
      expect((await notify(signPaymentFixture(id, "paid"))).status).toBe(200);
      expect(await data<{ status: string }>(await readOrder(owner, id))).toMatchObject({ status: "paid", priceMinor: 299 });
      for (const [orderId, outcome, target] of [[cancelled, "cancelled", second], [disputed, "disputed", third]] as const) {
        expect((await notify(signPaymentFixture(orderId, outcome))).status).toBe(200);
        expect((await notify(signPaymentFixture(orderId, "paid"))).status).toBe(200);
        expect(await db.prepare("SELECT count(*) AS n FROM entitlements WHERE order_id = ?").bind(orderId).first("n")).toBe(0);
        expect((await data<{ status: string }>(await readOrder(target, orderId))).status).toBe(outcome);
      }
    } finally {
      await db.batch([setMode.bind("HYBRID", siteId), setPrice.bind(299, siteId, `theme.${demoPayment.themeId}`)]);
    }
  });
});
