import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { api } from "../apps/api/src/app";
import { hash, nowSeconds, opaqueToken } from "../apps/api/src/security";
import { DisabledPaymentProvider, resolveMonetization } from "../packages/monetization/src/index";
import { readCommercialConfig, updateCommercialConfig } from "../packages/monetization/src/admin";
import { cleanupSite } from "../packages/database/src/cleanup";
import { moderateReport } from "../packages/database/src/moderation";
import { localDatabase } from "./helpers/local-db";

type Created = { slug: string; shareUrl: string; manageUrl: string; recoveryUrl: string };
type PublicCalendar = { slots: { id: string; slotNo: number; localDate: string; filled: boolean }[] };
type PublicFeatures = { monetizationMode: string; items: { key: string; allowed: boolean }[] };
type ErrorResponse = { error: { code: string } };

let db: D1Database;
let dispose: () => Promise<void>;
const origin = "https://festivals.test";
const otherOrigin = "https://other.test";
const siteKey = "test-festival";
const siteId = "site-a";
const catalogId = "winter-2099";
const testTheme = "dark";
const fixture = {
  siteKey, festivalKey: "winter", year: 2099, version: 1,
  startDate: "2099-12-25", endDate: "2100-01-01", unlockMode: "daily",
  theme: testTheme, giftTypes: ["star"], maxGiftsPerVisitor: 3, maxMessageLength: 500,
};
const input = {
  festivalId: catalogId, nickname: "Alex", title: "A winter countdown", description: "For the owner",
  themeId: testTheme, timezone: "America/Los_Angeles", allowAnonymous: true,
};
let ip = 0;

beforeAll(async () => {
  ({ db, dispose } = await localDatabase());
  for (const [id, key, domain] of [[siteId, siteKey, "festivals.test"], ["site-b", "other-festival", "other.test"]]) {
    const config = { ...fixture, siteKey: key };
    await db.batch([
      db.prepare("INSERT INTO sites (id,site_key,name) VALUES (?,?,?)").bind(id, key, key),
      db.prepare("INSERT INTO site_domains (hostname,site_id,is_primary) VALUES (?,?,1)").bind(domain, id),
      db.prepare("INSERT INTO themes (id,site_id,theme_key,config_json) VALUES (?,?,?,?)")
        .bind(id + "-theme", id, testTheme, JSON.stringify({
          siteKey: key, themeKey: testTheme, name: "Dark",
          colors: { background: "#001133", accent: "#FFFF00", text: "#FFFFFF" },
        })),
      db.prepare("INSERT INTO festivals VALUES (?,?,?,2099,1,?,?,?,?)")
        .bind(id + "-festival", id, fixture.festivalKey, fixture.startDate, fixture.endDate, fixture.unlockMode,
          JSON.stringify(config)),
      db.prepare("INSERT INTO monetization_configs (id,site_id,scope_key,mode,version,updated_at) VALUES (?,?,'site','ADS_ONLY',1,?)")
        .bind(id + "-mode", id, nowSeconds()),
    ]);
  }
});

afterAll(async () => dispose?.());

function request(path: string, options: {
  method?: string; payload?: unknown; cookies?: string; key?: string; crossSite?: boolean; originHeader?: string;
  clientIp?: string; environment?: string; testPayments?: boolean;
  adsApproved?: boolean; cmpReady?: boolean; ga4Approved?: boolean;
  fetchSite?: string; turnstile?: boolean; missingSecret?: boolean;
} = {}) {
  const requestOrigin = options.crossSite ? otherOrigin : origin;
  const headers = new Headers({
    "CF-Connecting-IP": options.clientIp ?? `192.0.2.${++ip}`,
  });
  const method = options.method ?? (options.payload === undefined ? "GET" : "POST");
  if (!["GET", "HEAD"].includes(method)) headers.set("Origin", options.originHeader ?? requestOrigin);
  if (options.payload !== undefined) headers.set("Content-Type", "application/json");
  if (options.cookies) headers.set("Cookie", options.cookies);
  if (options.key) headers.set("Idempotency-Key", options.key);
  if (options.fetchSite) headers.set("Sec-Fetch-Site", options.fetchSite);
  return api.fetch(new Request(`${requestOrigin}/api/v1${path}`, {
    method,
    body: options.payload === undefined ? undefined : JSON.stringify(options.payload),
    headers,
  }), {
    DB: db,
    trustedSite: { hostname: new URL(requestOrigin).hostname, siteKey: options.crossSite ? "other-festival" : siteKey },
    APP_ENV: options.environment ?? "development",
    RATE_LIMIT_HMAC_KEY: "test-only-fixed-hmac",
    ALLOW_TEST_PAYMENTS: options.testPayments,
    ADS_APPROVED: options.adsApproved, ADS_CMP_READY: options.cmpReady, GA4_APPROVED: options.ga4Approved,
    TURNSTILE_ENABLED: options.turnstile, TURNSTILE_SITE_KEY: "synthetic-test-site-key",
    TURNSTILE_SECRET_KEY: options.missingSecret ? undefined : "synthetic-test-secret-key",
  });
}

function cookie(response: Response, slug: string) {
  const manage = response.headers.getSetCookie().find((value) => value.startsWith(`__Host-ff_manage_${slug}=`));
  expect(manage).toBeDefined();
  return manage!.split(";")[0];
}

async function create(payload: typeof input & { source?: "gift" } = input, key?: string) {
  const response = await request("/calendars", { payload, key });
  expect(response.status).toBe(201);
  const { data } = await response.json<{ data: Created }>();
  return { data, cookie: cookie(response, data.slug), response };
}

function tokenFrom(link: string) {
  return new URLSearchParams(new URL(link).hash.slice(1)).get("token")!;
}

describe("D2 calendar API on local D1", () => {
  it("creates linked rows, exposes only public fields, and counts once on a replay", async () => {
    const key = "new-calendar";
    const { data, cookie: manageCookie, response } = await create(input, key);
    expect(data.slug).toMatch(/^[a-zA-Z0-9_-]{22}$/);
    expect(tokenFrom(data.recoveryUrl)).toHaveLength(43);
    expect(response.headers.getSetCookie()).toHaveLength(2);
    expect(response.headers.get("set-cookie")).toMatch(/Secure.*HttpOnly.*SameSite=Lax/i);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await db.prepare("SELECT token_hash FROM calendar_access WHERE kind='recovery'").first("token_hash"))
      .toBe(await hash(tokenFrom(data.recoveryUrl)));
    const publicResponse = await request(`/calendars/${data.slug}`);
    const { data: publicData } = await publicResponse.json<{ data: PublicCalendar }>();
    expect(publicData.slots).toHaveLength(8);
    expect(publicData.slots[0]).toEqual({ id: expect.any(String), slotNo: 1, localDate: "2099-12-25", filled: false });
    expect(publicData).not.toHaveProperty("description");
    expect(publicData).not.toHaveProperty("timezone");

    await db.prepare(`INSERT INTO gifts (id, slot_id, visitor_hash, sender_name, is_anonymous, message, gift_type, created_at)
      VALUES ('sample-gift', ?, 'hash', 'Private sender', 0, 'Private message', 'star', ?)
    `).bind(publicData.slots[0].id, nowSeconds()).run();
    const publicGiftResponse = await request(`/calendars/${data.slug}`);
    const { data: publicGiftData } = await publicGiftResponse.json<{ data: PublicCalendar }>();
    expect(publicGiftData.slots[0].filled).toBe(true);
    expect(await (await request(`/calendars/${data.slug}/slots`)).json())
      .toEqual({ data: { items: publicGiftData.slots } });
    expect(JSON.stringify(publicGiftData)).not.toMatch(/Private sender|Private message|sample-gift/);

    const replay = await request("/calendars", { payload: input, cookies: manageCookie, key });
    expect(replay.status).toBe(200);
    expect((await replay.json<{ data: Omit<Created, "recoveryUrl"> }>()).data).toEqual({ slug: data.slug, shareUrl: data.shareUrl, manageUrl: data.manageUrl });
    expect((await request("/calendars", { payload: input, key })).status).toBe(409);
    const conflict = await request("/calendars", { payload: { ...input, nickname: "Someone else" }, key });
    expect((await conflict.json<ErrorResponse>()).error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await db.prepare("SELECT count FROM daily_stats WHERE event_name='calendar_created'").first("count")).toBe(1);
  });

  it("distinguishes a calendar without slots from disabled, missing and cross-site calendars", async () => {
    const { data: { slug } } = await create();
    const path = `/calendars/${slug}`;
    await db.prepare("DELETE FROM calendar_slots WHERE calendar_id = (SELECT id FROM calendars WHERE slug = ?)")
      .bind(slug).run();
    expect(await (await request(path)).json()).toMatchObject({ data: { slug, slots: [] } });
    expect(await (await request(path + "/slots")).json()).toEqual({ data: { items: [] } });
    expect((await request(path, { crossSite: true })).status).toBe(404);
    expect((await request(path + "/slots", { crossSite: true })).status).toBe(404);
    await db.prepare("UPDATE calendars SET status = 'disabled' WHERE slug = ?").bind(slug).run();
    expect((await request(path)).status).toBe(404);
    expect((await request(path + "/slots")).status).toBe(404);
  });

  it("validates Unicode fields, timezone, site scope and Origin", async () => {
    for (const payload of [
      { ...input, timezone: "Not/ATimezone" }, { ...input, nickname: "😀".repeat(41) },
      { ...input, nickname: "   " }, { ...input, price: 0 }, { ...input, themeId: "unregistered" },
    ]) {
      expect((await request("/calendars", { payload })).status).toBe(400);
    }
    expect((await request("/calendars", { payload: input, originHeader: otherOrigin })).status).toBe(403);
    const result = await create({ ...input, nickname: "😀".repeat(40) });
    expect((await request(`/manage/${result.data.slug}`)).status).toBe(401);
    expect((await request(`/manage/${result.data.slug}`, { cookies: result.cookie, crossSite: true })).status).toBe(404);
    expect((await request(`/calendars/${result.data.slug}`, { crossSite: true })).status).toBe(404);
  });

  it("recovers management, rotates tokens atomically, and preserves another calendar session", async () => {
    const first = await create();
    const second = await create();
    const slug = first.data.slug;
    const token = tokenFrom(first.data.recoveryUrl);
    expect((await request("/auth/recover", { payload: { slug, token }, crossSite: true })).status).toBe(404);
    const recovered = await request("/auth/recover", { payload: { slug, token } });
    expect(recovered.status).toBe(200);
    const recoveredCookie = cookie(recovered, slug);
    const manage = await request(`/manage/${slug}`, { cookies: recoveredCookie });
    expect((await manage.json<{ data: { calendar: { description: string } } }>()).data.calendar.description).toBe(input.description);
    const rotations = await Promise.all([
      request("/auth/rotate", { payload: { slug }, cookies: recoveredCookie }),
      request("/auth/rotate", { payload: { slug }, cookies: recoveredCookie }),
    ]);
    expect(rotations.map((result) => result.status).sort()).toEqual([200, 401]);
    const rotated = rotations.find((result) => result.status === 200)!;
    const newCookie = cookie(rotated, slug);
    const { data } = await rotated.json<{ data: { recoveryUrl: string } }>();
    expect((await request("/auth/recover", { payload: { slug, token } })).status).toBe(401);
    expect((await request(`/manage/${slug}`, { cookies: recoveredCookie })).status).toBe(401);
    expect((await request(`/manage/${slug}`, { cookies: first.cookie })).status).toBe(401);
    expect((await request("/auth/recover", { payload: { slug, token: tokenFrom(data.recoveryUrl) } })).status).toBe(200);

    const multiple = [newCookie, second.cookie].join("; ");
    expect((await request(`/manage/${slug}`, { cookies: multiple })).status).toBe(200);
    expect((await request(`/manage/${second.data.slug}`, { cookies: multiple })).status).toBe(200);
    await db.prepare("UPDATE calendar_access SET expires_at = 1 WHERE calendar_id = (SELECT id FROM calendars WHERE slug = ?)")
      .bind(second.data.slug).run();
    expect((await request(`/manage/${second.data.slug}`, { cookies: multiple })).status).toBe(401);
  });

  it("does not persist partial writes or duplicate a concurrent idempotent create", async () => {
    const measurements = async () => db.batch<{ n: number | null }>([
      db.prepare("SELECT count(*) AS n FROM calendars"),
      db.prepare("SELECT count(*) AS n FROM calendar_slots"),
      db.prepare("SELECT count(*) AS n FROM calendar_access"),
      db.prepare("SELECT count(*) AS n FROM idempotency_keys"),
      db.prepare("SELECT sum(count) AS n FROM daily_stats"),
    ]).then((results) => results.map((result) => result.results[0].n));
    const before = await measurements();
    await db.prepare(`CREATE TRIGGER fail_second_test_slot BEFORE INSERT ON calendar_slots
      WHEN NEW.slot_no = 2 BEGIN SELECT RAISE(ABORT, 'test-trigger'); END`).run();
    try {
      expect((await request("/calendars", { payload: input, key: "failed-batch" })).status).toBe(503);
      expect(await measurements()).toEqual(before);
    } finally {
      await db.prepare("DROP TRIGGER fail_second_test_slot").run();
    }

    const results = await Promise.all([
      request("/calendars", { payload: input, key: "race" }),
      request("/calendars", { payload: input, key: "race" }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const after = await measurements();
    expect(after.map((value, index) => Number(value) - Number(before[index]))).toEqual([1, 8, 2, 1, 1]);
  });

  it("stops creation for an ended festival while leaving existing calendars accessible", async () => {
    const existing = await create();
    await db.prepare("UPDATE calendars SET closes_at = 1 WHERE slug = ?").bind(existing.data.slug).run();
    const publicRead = await request(`/calendars/${existing.data.slug}`);
    expect(publicRead.status).toBe(200);
    expect((await publicRead.json<{ data: { status: string; closed: boolean } }>()).data)
      .toMatchObject({ status: "active", closed: true });
    const archived = { ...fixture, year: 2000, startDate: "1999-12-25", endDate: "2000-01-01" };
    await db.prepare("INSERT INTO festivals VALUES ('archived',?,?,2000,1,?,?,?,?)")
      .bind(siteId, archived.festivalKey, archived.startDate, archived.endDate, archived.unlockMode,
        JSON.stringify(archived)).run();
    const response = await request("/calendars", { payload: { ...input, festivalId: "winter-2000" } });
    expect(response.status).toBe(410);
    expect((await response.json<ErrorResponse>()).error.code).toBe("CALENDAR_CLOSED");
  });

  it("limits repeated recovery attempts using a short-lived hashed subject", async () => {
    const { data: { slug } } = await create();
    const options = { payload: { slug, token: "a".repeat(43) }, clientIp: "203.0.113.10" };
    for (let count = 0; count < 5; count++) expect((await request("/auth/recover", options)).status).toBe(401);
    const limited = await request("/auth/recover", options);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    const stored = await db.prepare("SELECT subject FROM request_limits WHERE action = 'recover' AND used = 5").first("subject");
    expect(stored).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("D2 commercial policy and local operations", () => {
  const mode = { kind: "mode", siteId } as const;
  const feature = { kind: "feature", siteId, featureKey: `theme.${testTheme}` } as const;

  it("resolves four modes within the site and platform gates", () => {
    for (const [mode, adsEligible, paymentsEligible] of [
      ["FREE", false, false], ["ADS_ONLY", true, false],
      ["PAID_ONLY", false, true], ["HYBRID", true, true],
    ] as const) {
      expect(resolveMonetization({ siteMode: mode, allowAds: true, allowTestPayments: true }))
        .toEqual({ mode, adsEligible, paymentsEligible });
    }
    expect(resolveMonetization({
      siteMode: "FREE", festivalMode: "HYBRID", allowAds: true, allowTestPayments: true,
    })).toEqual({ mode: "FREE", adsEligible: false, paymentsEligible: false });
  });

  it("version-checks and audits a concurrent update, then rolls it back", async () => {
    const change = { target: mode, action: "update", actor: "operator", expectedVersion: 1, testPaid: false, input: "FREE" } as const;
    const race = await Promise.allSettled([updateCommercialConfig(db, change), updateCommercialConfig(db, change)]);
    const result = race.find((operation) => operation.status === "fulfilled");
    expect(race.filter((operation) => operation.status === "fulfilled")).toHaveLength(1);
    if (result?.status !== "fulfilled") throw new Error("Expected one successful update.");
    const row = await readCommercialConfig(db, mode);
    expect(row).toMatchObject({ mode: "FREE", version: 2 });
    await updateCommercialConfig(db, { ...change, action: "rollback", expectedVersion: 2, auditId: result.value.auditId });
    expect(await readCommercialConfig(db, mode)).toMatchObject({ mode: "ADS_ONLY", version: 3 });
    expect(await db.prepare("SELECT count(*) AS n FROM audit_logs").first("n")).toBe(2);
  });

  it("preserves configured prices in free mode and only tests paid phases locally", async () => {
    const { data: historical } = await create();
    await updateCommercialConfig(db, {
      target: feature, action: "update", expectedVersion: 0, actor: "operator", testPaid: false,
      input: { enabled: true, accessMode: "paid", priceMinor: 99, currency: "USD", productKey: "test-theme" },
    });
    const free = await request("/features");
    const { data: freeData } = await free.json<{ data: PublicFeatures }>();
    expect(freeData.monetizationMode).toBe("ADS_ONLY");
    expect(freeData.items.find((item: { key: string }) => item.key === feature.featureKey))
      .toMatchObject({ allowed: true, effectivePrice: { amountMinor: 0 } });
    expect(await readCommercialConfig(db, feature)).toMatchObject({ price_minor: 99 });
    const version = (await readCommercialConfig(db, mode))!.version;
    const change = { target: mode, action: "update", expectedVersion: version, actor: "operator", input: "PAID_ONLY" } as const;
    for (const input of ["PAID_ONLY", "HYBRID"] as const) {
      await expect(updateCommercialConfig(db, { ...change, input, testPaid: false })).rejects.toThrow("PAYMENT_DISABLED");
    }
    expect(await readCommercialConfig(db, mode)).toMatchObject({ mode: "ADS_ONLY", version });

    const result = await updateCommercialConfig(db, { ...change, testPaid: true });
    try {
      const simulation = await request("/calendars", { payload: input, testPayments: true });
      expect((await simulation.json<ErrorResponse>()).error.code).toBe("PAYMENT_DISABLED");
      const realEnvConfig = await request("/site/config", { environment: "production", testPayments: true });
      expect((await realEnvConfig.json<{ data: object }>()).data).toMatchObject({ monetizationMode: "FREE", adsConfig: { enabled: false } });
      expect((await request(`/calendars/${historical.slug}`)).status).toBe(200);
      await expect(new DisabledPaymentProvider().createCheckout()).rejects.toThrow("PAYMENT_DISABLED");
    } finally {
      await updateCommercialConfig(db, {
        ...change, action: "rollback", expectedVersion: result.version, auditId: result.auditId, testPaid: true,
      });
    }
  });

  it("rejects ads on private routes", async () => {
    await expect(updateCommercialConfig(db, {
      target: { kind: "ads", siteId }, expectedVersion: 0,
      action: "update", actor: "operator", testPaid: false,
      input: { enabled: true, publisherId: "ca-pub-123", slots: ["1"], routeAllowlist: ["/manage/sample"] },
    })).rejects.toThrow("Private and operational routes");
  });

  it("keeps the site mode and the selected festival feature policy distinct in the combined catalog", async () => {
    const target = { kind: "feature", siteId, festivalId: "site-a-festival", featureKey: "gift.star" } as const;
    const update = { target, action: "update", expectedVersion: 0, actor: "catalog-fixture", testPaid: false } as const;
    const change = await updateCommercialConfig(db, { ...update,
      input: { enabled: false, accessMode: "free", priceMinor: 0, currency: "USD", productKey: null },
    });
    try {
      const config = await request("/site/config");
      expect(config.status).toBe(200);
      expect(await config.json()).toMatchObject({ data: { monetizationMode: "ADS_ONLY",
        features: expect.arrayContaining([expect.objectContaining({ key: "gift.star", allowed: false })]),
      } });
      const other = await request("/site/config", { crossSite: true });
      expect(await other.json()).toMatchObject({ data: {
        features: expect.arrayContaining([expect.objectContaining({ key: "gift.star", allowed: true })]),
      } });
    } finally {
      await updateCommercialConfig(db, {
        ...update, action: "rollback", expectedVersion: change.version, auditId: change.auditId,
      });
    }
  });

  it("rejects using a festival from another site as a policy scope", async () => {
    await expect(updateCommercialConfig(db, {
      target: { ...mode, festivalId: "site-b-festival" }, expectedVersion: 0,
      action: "update", actor: "operator", testPaid: false, input: "FREE",
    })).rejects.toThrow(/FOREIGN KEY/);
    expect(await readCommercialConfig(db, { ...mode, festivalId: "site-b-festival" })).toBeNull();
  });
});

async function giftCalendar() {
  const calendar = await create(input, crypto.randomUUID());
  const base = `/calendars/${calendar.data.slug}`;
  const publicResponse = await request(base);
  const { data } = await publicResponse.json<{ data: PublicCalendar }>();
  const id = (await db.prepare("SELECT id FROM calendars WHERE slug = ?").bind(calendar.data.slug).first<string>("id"))!;
  return { ...calendar, id, base, slots: data.slots };
}

function visitor() {
  return `__Host-ff_visitor=${opaqueToken(16)}`;
}
const signedWish = { senderName: "A friend", anonymous: false, message: "A private wish 🎁", giftType: "star" };
function send(base: string, slotId: string, cookie = visitor(), key = crypto.randomUUID(), fields = {}) {
  return request(`${base}/gifts`, { payload: { ...signedWish, slotId, ...fields }, cookies: cookie, key });
}
function eventCount(event: string) {
  return db.prepare("SELECT COALESCE(SUM(count), 0) AS value FROM daily_stats WHERE site_id = ? AND event_name = ?")
    .bind(siteId, event).first<number>("value");
}
async function expectCode(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect((await response.json<ErrorResponse>()).error.code).toBe(code);
}

describe("D4 gift and management API on local D1", () => {
  it("allows only one of 20 concurrent requests to fill a slot", async () => {
    const calendar = await giftCalendar();
    const before = await eventCount("gift_sent");
    const responses = await Promise.all(Array.from({ length: 20 }, () => send(calendar.base, calendar.slots[0].id)));
    expect(responses.filter((result) => result.status === 201)).toHaveLength(1);
    await Promise.all(responses.filter((result) => result.status !== 201)
      .map((result) => expectCode(result, 409, "SLOT_TAKEN")));
    expect(await eventCount("gift_sent")).toBe(before! + 1);
  });

  it("limits parallel sends to three per visitor and preserves usage after deletion", async () => {
    const calendar = await giftCalendar();
    const session = visitor();
    const spots = calendar.slots.slice(0, 4);
    const results = await Promise.all(spots.map(({ id }) => send(calendar.base, id, session)));
    const created = results.findIndex(({ status }) => status === 201);
    expect(results.filter(({ status }) => status === 201)).toHaveLength(3);
    await expectCode(results.find(({ status }) => status !== 201)!, 429, "GIFT_LIMIT");
    const slot = spots[created].id;
    const remove = await request(`${calendar.base}/slots/${slot}/gift`, { method: "DELETE", cookies: calendar.cookie });
    expect(remove.status).toBe(200);
    await expectCode(await send(calendar.base, slot, session), 429, "GIFT_LIMIT");
    expect((await send(calendar.base, slot)).status).toBe(201);
    expect(await db.prepare("SELECT used FROM gift_quotas WHERE calendar_id = ? ORDER BY used DESC")
      .bind(calendar.id).first("used")).toBe(3);
  });

  it("replays identical receipts and rejects reuse with different input", async () => {
    const calendar = await giftCalendar();
    const before = await eventCount("gift_sent");
    const key = crypto.randomUUID();
    const cookie = visitor();
    const results = await Promise.all(Array.from({ length: 6 }, () => send(calendar.base, calendar.slots[0].id, cookie, key)));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
    const receipts = await Promise.all(results.map((result) => result.json()));
    for (const receipt of receipts) expect(receipt).toEqual(receipts[0]);
    await expectCode(await send(calendar.base, calendar.slots[1].id, cookie, key), 409, "IDEMPOTENCY_CONFLICT");
    expect(await eventCount("gift_sent")).toBe(before! + 1);
    expect(await db.prepare("SELECT used FROM gift_quotas WHERE calendar_id = ?").bind(calendar.id).first("used")).toBe(1);
  });

  it("keeps wishes private before unlocking, enforces the exact boundary and records one first open", async () => {
    const calendar = await giftCalendar();
    const { id: slotId } = calendar.slots[0];
    const slotPath = `${calendar.base}/slots/${slotId}`;
    const manage = `/manage/${calendar.data.slug}`;
    const before = await eventCount("gift_opened");
    const unlockAt = nowSeconds() + 5;
    await db.prepare("UPDATE calendar_slots SET unlock_at = ? WHERE id = ?").bind(unlockAt, slotId).run();
    expect((await send(calendar.base, slotId)).status).toBe(201);

    for (const path of [calendar.base, `${calendar.base}/slots`, manage]) {
      const read = await request(path, { cookies: calendar.cookie });
      const text = await read.text();
      expect(read.status).toBe(200);
      expect(read.headers.get("cache-control")).toBe("private, no-store");
      expect(text).not.toContain(signedWish.message);
      expect(text).not.toContain(signedWish.senderName);
      expect(text).not.toContain("senderName");
      expect(text).not.toContain("token");
    }
    const open = (options = {}) => request(`${slotPath}/open`, { method: "POST", ...options });
    await expectCode(await open(), 401, "AUTH_REQUIRED");
    await expectCode(await open({ cookies: calendar.cookie, crossSite: true }), 404, "NOT_FOUND");
    await expectCode(await request(manage), 401, "AUTH_REQUIRED");
    await expectCode(await request(calendar.base, { method: "DELETE" }), 401, "AUTH_REQUIRED");
    await expectCode(await request(`${slotPath}/gift`, { method: "DELETE" }), 401, "AUTH_REQUIRED");
    await expectCode(await request(calendar.base, { method: "PATCH", payload: { title: "Tampered" } }), 401, "AUTH_REQUIRED");

    const clock = vi.spyOn(Date, "now");
    try {
      clock.mockReturnValue((unlockAt - 1) * 1000);
      await expectCode(await open({ cookies: calendar.cookie }), 403, "GIFT_LOCKED");
      expect(await eventCount("gift_opened")).toBe(before);
      clock.mockReturnValue(unlockAt * 1000);
      const opened = await Promise.all(Array.from({ length: 6 }, () => open({ cookies: calendar.cookie })));
      expect(opened.map(({ status }) => status)).toEqual(Array(6).fill(200));
      const results = await Promise.all(opened.map((response) => response.json<{
        data: { openedAt: number; firstOpen: boolean; message: string; senderName: string };
      }>()));
      expect(results.filter(({ data }) => data.firstOpen)).toHaveLength(1);
      for (const { data } of results) expect(data).toMatchObject({ openedAt: unlockAt, message: signedWish.message, senderName: signedWish.senderName });
      clock.mockReturnValue((unlockAt + 10) * 1000);
      const repeated = await open({ cookies: calendar.cookie });
      expect(await repeated.json()).toMatchObject({ data: { openedAt: unlockAt, firstOpen: false } });
      expect(await eventCount("gift_opened")).toBe(before! + 1);
      expect(await (await request(calendar.base)).text()).not.toContain(signedWish.message);
    } finally {
      clock.mockRestore();
    }
  });

  it("updates allowed fields, enforces anonymous, time and pause policies, and cascades calendar deletion", async () => {
    const calendar = await giftCalendar();
    const { id: slotId } = calendar.slots[0];
    const patch = (payload: object) => request(calendar.base, { method: "PATCH", payload, cookies: calendar.cookie });
    await expectCode(await patch({ timezone: "UTC" }), 400, "INVALID_INPUT");
    const edited = await patch({ title: "Updated countdown", nickname: "Updated name", description: "Private edit", allowAnonymous: false, themeId: testTheme });
    expect(edited.status).toBe(200);
    expect(await edited.json()).toMatchObject({ data: { calendar: { title: "Updated countdown", allowAnonymous: false } } });
    await expectCode(await send(calendar.base, slotId, visitor(), crypto.randomUUID(), { anonymous: true }), 403, "FORBIDDEN");
    expect((await patch({ status: "paused" })).status).toBe(200);
    await expectCode(await send(calendar.base, slotId), 409, "CALENDAR_PAUSED");
    expect((await patch({ status: "active", allowAnonymous: true })).status).toBe(200);
    const anonymous = await send(calendar.base, slotId, visitor(), crypto.randomUUID(), { anonymous: true, message: "🎁".repeat(500) });
    expect(anonymous.status).toBe(201);
    const stored = await db.prepare("SELECT is_anonymous AS anonymous, sender_name AS name FROM gifts WHERE slot_id = ?").bind(slotId).first();
    expect(stored).toEqual({ anonymous: 1, name: null });
    await db.prepare("UPDATE calendars SET closes_at = unixepoch() WHERE id = ?").bind(calendar.id).run();
    await expectCode(await send(calendar.base, calendar.slots[1].id), 410, "CALENDAR_CLOSED");
    expect((await request("/reports", { payload: { slug: calendar.data.slug, reason: "Synthetic test report" } })).status).toBe(201);

    const deleted = await request(calendar.base, { method: "DELETE", cookies: calendar.cookie });
    expect(deleted.status).toBe(200);
    const deletedCookie = deleted.headers.get("set-cookie")?.split(";").map((part) => part.trim());
    expect(deletedCookie).toEqual(expect.arrayContaining([
      `__Host-ff_manage_${calendar.data.slug}=`, "Max-Age=0", "Path=/", "Secure", "HttpOnly", "SameSite=Lax",
    ]));
    await expectCode(await request(calendar.base), 404, "NOT_FOUND");
    for (const table of ["calendar_slots", "calendar_access", "reports", "gift_quotas"]) {
      expect(await db.prepare(`SELECT COUNT(*) AS value FROM ${table} WHERE calendar_id = ?`).bind(calendar.id).first("value")).toBe(0);
    }
    expect(await db.prepare("SELECT COUNT(*) AS value FROM gifts WHERE slot_id = ?").bind(slotId).first("value")).toBe(0);
    expect(await db.prepare("SELECT COUNT(*) AS value FROM idempotency_keys WHERE resource_id = ? OR scope = ?")
      .bind(calendar.id, `gift:${calendar.id}`).first("value")).toBe(0);
  });

  it("restricts gift reports and records local review and hide actions without copying private content", async () => {
    const calendar = await giftCalendar();
    const other = await giftCalendar();
    const slotId = calendar.slots[0].id;
    const response = await send(calendar.base, slotId);
    const { data: { giftId } } = await response.json<{ data: { giftId: string } }>();
    const otherGift = await send(other.base, other.slots[0].id);
    const otherId = (await otherGift.json<{ data: { giftId: string } }>()).data.giftId;

    const submit = (slug: string, id?: string, cookies?: string) => request("/reports", {
      payload: { slug, giftId: id, reason: "Synthetic moderation concern" }, cookies,
    });
    await expectCode(await submit(calendar.data.slug, giftId), 401, "AUTH_REQUIRED");
    await expectCode(await submit(calendar.data.slug, otherId, calendar.cookie), 404, "NOT_FOUND");
    expect((await submit(calendar.data.slug, giftId, calendar.cookie)).status).toBe(201);
    const publicReport = await submit(calendar.data.slug);
    expect(publicReport.status).toBe(201);
    const { data: { reportId } } = await publicReport.json<{ data: { reportId: string } }>();
    const base = { siteId, reportId, actor: "test-operator" };
    await expect(moderateReport(db, { ...base, siteId: "site-b", action: "review" })).rejects.toThrow("Report not found");
    const reviewed = await moderateReport(db, { ...base, action: "review" });
    expect(reviewed).toMatchObject({ id: reportId, reason: "Synthetic moderation concern", gifts: [{ giftId, visibility: "visible" }] });
    expect(JSON.stringify(reviewed)).not.toContain(signedWish.message);
    await expect(moderateReport(db, { ...base, giftId: otherId, action: "hide" })).rejects.toThrow("gift does not belong");
    await expect(moderateReport(db, { ...base, giftId, action: "hide" })).resolves.toMatchObject({ status: "resolved" });
    await expect(moderateReport(db, { ...base, action: "dismiss" })).rejects.toThrow("already handled");
    await db.prepare("UPDATE calendar_slots SET unlock_at = 0 WHERE id = ?").bind(slotId).run();
    await expectCode(await request(`${calendar.base}/slots/${slotId}/open`, { method: "POST", cookies: calendar.cookie }), 404, "NOT_FOUND");
    const { results: audit } = await db.prepare("SELECT action, after_json FROM audit_logs WHERE target_key = ? ORDER BY action")
      .bind(`report:${reportId}`).all<{ action: string; after_json: string }>();
    expect(audit.map(({ action }) => action)).toEqual(["hide", "review"]);
    expect(JSON.stringify(audit)).not.toContain("Synthetic moderation concern");
  });

  it("checks wrapping policy for new gifts and preserves reading of an existing wish", async () => {
    const calendar = await giftCalendar();
    const { id: slotId } = calendar.slots[0];
    const { id: newSlot } = calendar.slots[1];
    expect((await send(calendar.base, slotId)).status).toBe(201);
    await expectCode(await send(calendar.base, newSlot, visitor(), crypto.randomUUID(), { giftType: "unavailable-wrap" }),
      400, "INVALID_INPUT");
    const change = {
      target: { kind: "feature", siteId, featureKey: "gift.star" }, action: "update", actor: "test-operator",
      expectedVersion: 0, testPaid: false,
      input: { enabled: false, accessMode: "free", currency: "USD", priceMinor: 0, productKey: null },
    } as const;
    const policy = await updateCommercialConfig(db, change);
    try {
      const options = await request(`${calendar.base}/gift-options`);
      expect(await options.json()).toMatchObject({ data: { items: [] } });
      await expectCode(await send(calendar.base, newSlot), 403, "FEATURE_DISABLED");
      await db.prepare("UPDATE calendar_slots SET unlock_at = 0 WHERE id = ?").bind(slotId).run();
      const opened = await request(`${calendar.base}/slots/${slotId}/open`, { method: "POST", cookies: calendar.cookie });
      expect(opened.status).toBe(200);
      expect(await opened.json()).toMatchObject({ data: { message: signedWish.message } });
    } finally {
      await updateCommercialConfig(db, {
        ...change, action: "rollback", expectedVersion: policy.version, auditId: policy.auditId,
      });
    }
  });

  it("rolls back gift, quota and statistics when the receipt write fails", async () => {
    const calendar = await giftCalendar();
    const { id: slotId } = calendar.slots[0];
    const before = await eventCount("gift_sent");
    const key = crypto.randomUUID();
    const cookie = visitor();
    await db.prepare(`
      CREATE TRIGGER test_receipt_failure BEFORE INSERT ON idempotency_keys
      WHEN NEW.scope LIKE 'gift:%' BEGIN SELECT RAISE(ABORT, 'test only'); END
    `).run();
    try {
      await expectCode(await send(calendar.base, slotId, cookie, key), 503, "SERVICE_UNAVAILABLE");
      expect(await db.prepare("SELECT id FROM gifts WHERE slot_id = ?").bind(slotId).first()).toBeNull();
      expect(await db.prepare("SELECT used FROM gift_quotas WHERE calendar_id = ?").bind(calendar.id).first()).toBeNull();
      expect(await eventCount("gift_sent")).toBe(before);
    } finally {
      await db.prepare("DROP TRIGGER test_receipt_failure").run();
    }
    expect((await send(calendar.base, slotId, cookie, key)).status).toBe(201);
  });
});

describe("D5 sharing, analytics and advertising decisions on local D1", () => {
  it("records only allowed visitor events and keeps successful creation attribution atomic and idempotent", async () => {
    const key = crypto.randomUUID();
    const before = await eventCount("create_from_gift_success");
    const payload = { ...input, source: "gift" } as const;
    const { data, cookie: session } = await create(payload, key);
    const again = await request("/calendars", { payload, key, cookies: session });
    expect(again.status).toBe(200);
    expect(await eventCount("create_from_gift_success")).toBe(before! + 1);

    const event = (eventName: string, fields: object = {}, crossSite = false) => request("/events", {
      payload: { eventName, slug: data.slug, ...fields }, crossSite,
    });
    const viewCount = await eventCount("shared_calendar_viewed");
    const shareCount = await eventCount("share_clicked");
    expect(await (await event("shared_calendar_viewed")).json()).toEqual({ data: { accepted: true } });
    expect((await event("share_clicked")).status).toBe(200);
    await expectCode(await event("gift_opened"), 400, "INVALID_INPUT");
    await expectCode(await event("create_from_gift_success"), 400, "INVALID_INPUT");
    await expectCode(await event("share_clicked", { message: "Private data" }), 400, "INVALID_INPUT");
    await expectCode(await event("share_clicked", {}, true), 404, "NOT_FOUND");
    await expectCode(await request("/events", {
      payload: { eventName: "share_clicked", slug: data.slug }, originHeader: otherOrigin,
    }), 403, "FORBIDDEN");
    expect(await eventCount("shared_calendar_viewed")).toBe(viewCount! + 1);
    expect(await eventCount("share_clicked")).toBe(shareCount! + 1);
  });

  it("returns only public invitation fields and checks the configurable poster policy", async () => {
    const { data } = await create();
    const path = `/calendars/${data.slug}/poster`;
    const response = await request(path);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: {
      url: data.shareUrl, title: input.title, nickname: input.nickname, festival: "winter 2099",
    } });
    await expectCode(await request(path, { crossSite: true }), 404, "NOT_FOUND");

    const change = {
      target: { kind: "feature", siteId, featureKey: "poster.download" }, action: "update", actor: "test-operator",
      expectedVersion: 0, testPaid: false,
      input: { enabled: false, accessMode: "free", currency: "USD", priceMinor: 0, productKey: null },
    } as const;
    const result = await updateCommercialConfig(db, change);
    try {
      await expectCode(await request(path), 403, "FEATURE_DISABLED");
      expect((await request(`/calendars/${data.slug}`)).status).toBe(200);
    } finally {
      await updateCommercialConfig(db, {
        ...change, action: "rollback", expectedVersion: result.version, auditId: result.auditId,
      });
    }
  });

  it("requires production, platform approval, CMP readiness, a public path and an explicit site allowlist", async () => {
    const target = { kind: "ads", siteId } as const;
    const change = {
      target, action: "update", actor: "test-operator", expectedVersion: 0, testPaid: false,
      input: { enabled: true, publisherId: "ca-pub-0000000000000000", slots: ["100"], routeAllowlist: ["/", "/winter", "/unknown"] },
    } as const;
    const ads = await updateCommercialConfig(db, change);
    const approved = { environment: "production", adsApproved: true, cmpReady: true };
    const path = (route: string) => `/site/advertising?path=${encodeURIComponent(route)}`;
    async function placement(route: string, options: Parameters<typeof request>[1]) {
      return (await (await request(path(route), options)).json<{ data: unknown }>()).data;
    }

    try {
      expect(await placement("/", approved)).toEqual({ publisherId: change.input.publisherId, slot: "100" });
      expect(await placement("/winter", approved)).toEqual({ publisherId: change.input.publisherId, slot: "100" });
      for (const route of ["/unknown", "/manage/foo", "/recover", "/create", "/c/user", "/how-it-works"]) {
        expect(await placement(route, approved)).toBeNull();
      }
      for (const overrides of [
        { environment: "staging" }, { environment: "development" }, { cmpReady: false }, { adsApproved: false }, { crossSite: true },
      ]) expect(await placement("/", { ...approved, ...overrides })).toBeNull();
      const adsFile = await request("/site/ads.txt", approved);
      expect(await adsFile.text()).toBe("google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0\n");
      expect((await request("/site/ads.txt")).status).toBe(404);
    } finally {
      await updateCommercialConfig(db, { ...change, action: "rollback", expectedVersion: ads.version, auditId: ads.auditId });
    }
    expect(await placement("/", approved)).toBeNull();
  }, 15_000);
});

function mockSiteverify(handler: (parameters: URLSearchParams) => Response | Promise<Response>) {
  const fetchOriginal = globalThis.fetch;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (resource, init) => {
    const url = resource instanceof Request ? resource.url : String(resource);
    if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
      expect(init?.redirect).toBe("error");
      expect(init?.signal).toBeDefined();
      expect(init?.body).toBeInstanceOf(URLSearchParams);
      return handler(init!.body as URLSearchParams);
    }
    return fetchOriginal(resource, init);
  });
}

describe("D6 security and local operations", () => {
  it("requires exact write origin and returns only sanitized request metadata on errors", async () => {
    for (const options of [{ originHeader: "null" }, { originHeader: "https://festivals.test.example" },
      { originHeader: "https://festivals.test:444" }, { fetchSite: "same-site" }]) {
      const response = await request("/calendars", { payload: input, ...options });
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("x-robots-tag")).toBe("noindex");
      expect(await response.json()).toEqual({
        error: { code: "FORBIDDEN", message: expect.any(String), requestId: response.headers.get("x-request-id") },
      });
    }
  });

  it("rejects missing, declined, expired, mismatched action and mismatched hostname challenges", async () => {
    const before = await eventCount("calendar_created");
    let calls = 0;
    const mock = mockSiteverify((parameters) => {
      calls++;
      expect(parameters.get("secret")).toBe("synthetic-test-secret-key");
      expect(parameters.has("remoteip")).toBe(false);
      switch (parameters.get("response")) {
        case "declined": return Response.json({ success: false, "error-codes": ["invalid-input-response"] });
        case "expired": return Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] });
        case "different-host": return Response.json({ success: true, action: "create", hostname: "other.test" });
        default: return Response.json({ success: true, action: "gift", hostname: "festivals.test" });
      }
    });
    try {
      const options = { turnstile: true };
      await expectCode(await request("/calendars", { ...options, payload: input }), 403, "VERIFICATION_FAILED");
      expect(calls).toBe(0);
      for (const turnstileToken of ["declined", "expired", "different-host", "different-purpose"]) {
        await expectCode(await request("/calendars", { ...options, payload: { ...input, turnstileToken } }), 403, "VERIFICATION_FAILED");
      }
      expect(calls).toBe(4);
      expect(await eventCount("calendar_created")).toBe(before);
      expect((await request("/calendars", { payload: input })).status).toBe(201);
      expect(calls).toBe(4);
      const clientIp = "203.0.113.71";
      const throttled = { turnstile: true, clientIp, payload: { ...input, turnstileToken: "declined" } };
      for (let attempt = 0; attempt < 10; attempt++) {
        await expectCode(await request("/calendars", throttled), 403, "VERIFICATION_FAILED");
      }
      await expectCode(await request("/calendars", throttled), 429, "RATE_LIMITED");
      expect(calls).toBe(14);
      const cfg = await request("/site/config", options);
      expect(await cfg.json()).toMatchObject({ data: { verification: { siteKey: "synthetic-test-site-key" } } });
    } finally {
      mock.mockRestore();
    }
  });

  it("pauses enabled writes and preserves reading and owner edits on provider outage", async () => {
    const calendar = await giftCalendar();
    const { id: slotId } = calendar.slots[0];
    const beforeCreate = await eventCount("calendar_created");
    const beforeGift = await eventCount("gift_sent");
    const mock = mockSiteverify((parameters) => {
      if (parameters.get("response") === "synthetic-expired-connection") throw new DOMException("redact this", "TimeoutError");
      if (parameters.get("response") === "service-error") return new Response("unavailable", { status: 503 });
      return Response.json({ success: false, "error-codes": ["internal-error"] });
    });
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const turnstileToken of ["synthetic-expired-connection", "service-error", "internal-error"]) {
        const opts = { turnstile: true };
        await expectCode(await request("/calendars", { ...opts, payload: { ...input, turnstileToken } }),
          503, "VERIFICATION_UNAVAILABLE");
        await expectCode(await request(`${calendar.base}/gifts`, {
          ...opts, payload: { ...signedWish, slotId, turnstileToken },
        }), 503, "VERIFICATION_UNAVAILABLE");
      }
      await expectCode(await request("/calendars", { payload: input, turnstile: true, missingSecret: true }),
        503, "VERIFICATION_UNAVAILABLE");
      expect((await request(calendar.base, { turnstile: true })).status).toBe(200);
      expect((await request(calendar.base, {
        method: "PATCH", cookies: calendar.cookie, payload: { title: "Readable during verification outage" }, turnstile: true,
      })).status).toBe(200);
      expect(await eventCount("calendar_created")).toBe(beforeCreate);
      expect(await eventCount("gift_sent")).toBe(beforeGift);
      for (const [message] of log.mock.calls) {
        expect(Object.keys(JSON.parse(message as string)).sort()).toEqual(["elapsedMs", "requestId", "status"]);
      }
      expect(log).toHaveBeenCalledTimes(7);
    } finally {
      log.mockRestore();
      mock.mockRestore();
    }
  });

  it("creates a calendar with valid verification and replays the original idempotent response", async () => {
    let calls = 0;
    const mock = mockSiteverify(() => {
      calls++;
      return Response.json({ success: true, hostname: "festivals.test", action: "create" });
    });
    try {
      const key = crypto.randomUUID();
      const token = crypto.randomUUID();
      const response = await request("/calendars", { turnstile: true, key, payload: { ...input, turnstileToken: token } });
      expect(response.status).toBe(201);
      const { data } = await response.json<{ data: Created }>();
      const retried = await request("/calendars", { turnstile: true, key, payload: input, cookies: cookie(response, data.slug) });
      expect(retried.status).toBe(200);
      expect(await retried.json()).toMatchObject({ data: { slug: data.slug } });
      expect(calls).toBe(1);
    } finally {
      mock.mockRestore();
    }
  });

  it("redeems a verification hash once even if the provider accepts two simultaneous verifications", async () => {
    const calendar = await giftCalendar();
    const token = crypto.randomUUID();
    const mock = mockSiteverify(() => Response.json({ success: true, hostname: "festivals.test", action: "gift" }));
    try {
      const submits = Array.from({ length: 2 }, (_, index) => ({
        key: crypto.randomUUID(), cookies: visitor(), turnstile: true,
        payload: { ...signedWish, slotId: calendar.slots[index].id, turnstileToken: token },
      }));
      const results = await Promise.all(submits.map((options) => request(`${calendar.base}/gifts`, options)));
      const winner = results.findIndex(({ status }) => status === 201);
      expect(winner).not.toBe(-1);
      expect(results.filter(({ status }) => status === 201)).toHaveLength(1);
      await expectCode(results[1 - winner], 403, "VERIFICATION_FAILED");
      expect((await request(`${calendar.base}/gifts`, {
        ...submits[winner], payload: { ...submits[winner].payload, turnstileToken: undefined },
      })).status).toBe(200);
      expect(await db.prepare("SELECT key_hash FROM idempotency_keys WHERE scope = 'turnstile' AND site_id = ? AND resource_id = 'gift'")
        .bind(siteId).first("key_hash")).toBe(await hash(token));
    } finally {
      mock.mockRestore();
    }
  });

  it("previews and applies retention to one isolated site, including linked rows and orphanable receipts", async () => {
    const now = nowSeconds();
    const baseline = await cleanupSite(db, { siteId, now, retentionDays: 365 });
    const expired = await giftCalendar();
    const active = await giftCalendar();
    const other = await request("/calendars", { payload: input, crossSite: true });
    const { data: { slug: otherSlug } } = await other.json<{ data: Created }>();
    const old = now - 365 * 86400;
    const slotId = expired.slots[0].id;
    expect((await send(expired.base, slotId)).status).toBe(201);
    await db.batch([
      db.prepare("UPDATE calendars SET closes_at = ? WHERE id = ? OR slug = ?").bind(old, expired.id, otherSlug),
      db.prepare("UPDATE calendar_access SET expires_at = ? WHERE calendar_id = ? AND kind = 'session'").bind(now, active.id),
      db.prepare("INSERT INTO request_limits (site_id,action,subject,used,expires_at) VALUES (?,'create','fixture',1,?)").bind(siteId, now),
      db.prepare("INSERT INTO request_limits (site_id,action,subject,used,expires_at) VALUES ('site-b','create','fixture',1,?)").bind(now),
      db.prepare("INSERT INTO idempotency_keys VALUES (?,'create','expired-receipt','synthetic',?,?)")
        .bind(siteId, active.id, now - 86400),
    ]);
    const plan = await cleanupSite(db, { siteId, now, retentionDays: 365 });
    expect(plan).toMatchObject({
      mode: "dry-run", calendars: baseline.calendars + 1, sessions: baseline.sessions + 1,
      idempotencyKeys: baseline.idempotencyKeys + 3, rateLimits: baseline.rateLimits + 1,
    });
    expect((await request(expired.base)).status).toBe(200);
    const applied = await cleanupSite(db, { siteId, now, retentionDays: 365, apply: true });
    expect(applied).toEqual({ ...plan, mode: "apply" });
    expect((await request(expired.base)).status).toBe(404);
    expect((await request(active.base)).status).toBe(200);
    expect((await request(`/calendars/${otherSlug}`, { crossSite: true })).status).toBe(200);
    expect(await db.prepare("SELECT id FROM gifts WHERE slot_id = ?").bind(slotId).first()).toBeNull();
    expect(await db.prepare("SELECT subject FROM request_limits WHERE site_id = 'site-b' AND subject = 'fixture'").first()).toBeTruthy();
    expect(await cleanupSite(db, { siteId, now, retentionDays: 365, apply: true }))
      .toMatchObject({ calendars: 0, sessions: 0, idempotencyKeys: 0, rateLimits: 0 });
  });

  it("keeps existing calendar dates and quotas after publishing a new festival revision", async () => {
    const existing = await giftCalendar();
    const changed = { ...fixture, version: 2, startDate: "2099-12-27", maxGiftsPerVisitor: 2 };
    await db.prepare("INSERT INTO festivals VALUES (?,?,?,2099,2,?,?,?,?)")
      .bind("site-a-festival-v2", siteId, changed.festivalKey, changed.startDate, changed.endDate, changed.unlockMode,
        JSON.stringify(changed)).run();
    const next = await giftCalendar();
    expect(existing.slots).toHaveLength(8);
    expect(next.slots).toHaveLength(6);
    expect((await (await request(existing.base)).json<{ data: PublicCalendar }>()).data.slots).toEqual(existing.slots);
    const { results } = await db.prepare("SELECT id, festival_id, max_gifts_per_visitor FROM calendars WHERE id IN (?,?)")
      .bind(existing.id, next.id).all();
    expect(results).toEqual(expect.arrayContaining([
      { id: existing.id, festival_id: "site-a-festival", max_gifts_per_visitor: 3 },
      { id: next.id, festival_id: "site-a-festival-v2", max_gifts_per_visitor: 2 },
    ]));
  });
});

describe("D7 commercial release checks", () => {
  it("allows historical wishes through a paid simulation, rejects forged prices, and resumes free delivery", async () => {
    const calendar = await giftCalendar();
    const [oldSlot, nextSlot] = calendar.slots;
    expect((await send(calendar.base, oldSlot.id)).status).toBe(201);
    await db.prepare("UPDATE calendar_slots SET unlock_at = 0 WHERE id = ?").bind(oldSlot.id).run();
    const feature = { kind: "feature", siteId, featureKey: "gift.star" } as const;
    const mode = { kind: "mode", siteId } as const;
    const operator = { actor: "release-fixture", testPaid: true };
    const rules = await updateCommercialConfig(db, {
      ...operator, target: feature, action: "update", expectedVersion: (await readCommercialConfig(db, feature))?.version ?? 0,
      input: { enabled: true, accessMode: "paid", currency: "USD", priceMinor: 99, productKey: "synthetic-star" },
    });
    const switching = await updateCommercialConfig(db, {
      ...operator, target: mode, action: "update", expectedVersion: (await readCommercialConfig(db, mode))!.version, input: "PAID_ONLY",
    });
    try {
      const deliver = (extra: object = {}) => request(calendar.base + "/gifts", {
        payload: { ...signedWish, slotId: nextSlot.id, ...extra }, testPayments: true,
      });
      await expectCode(await deliver({ effectivePrice: 0, productKey: "claimed-product" }), 400, "INVALID_INPUT");
      await expectCode(await deliver({ featureKey: "gift.free-wrapping" }), 400, "INVALID_INPUT");
      await expectCode(await deliver(), 403, "PAYMENT_DISABLED");
      const opened = await request(`${calendar.base}/slots/${oldSlot.id}/open`, {
        method: "POST", cookies: calendar.cookie, testPayments: true,
      });
      expect(opened.status).toBe(200);
      expect(await opened.json()).toMatchObject({ data: { message: signedWish.message } });
      expect((await request(calendar.base, {
        method: "PATCH", cookies: calendar.cookie, testPayments: true, payload: { title: "Historical wish remains available" },
      })).status).toBe(200);
      const live = await request("/features", { environment: "production", testPayments: true });
      expect(await live.json()).toMatchObject({ data: { monetizationMode: "FREE" } });
      await expectCode(await request("/orders", { payload: { featureKey: "gift.star" }, testPayments: true }), 404, "NOT_FOUND");

      const freeMode = await updateCommercialConfig(db, {
        ...operator, target: mode, action: "update", expectedVersion: switching.version, input: "FREE",
      });
      expect(freeMode.version).toBe(switching.version + 1);
      const config = await request("/site/config", { environment: "production", adsApproved: true, cmpReady: true });
      expect(await config.json()).toMatchObject({ data: { monetizationMode: "FREE", adsConfig: { enabled: false } } });
      expect((await deliver()).status).toBe(201);
      expect(await readCommercialConfig(db, feature)).toMatchObject({ price_minor: 99 });
    } finally {
      await updateCommercialConfig(db, {
        ...operator, target: mode, action: "rollback", expectedVersion: (await readCommercialConfig(db, mode))!.version,
        auditId: switching.auditId,
      });
      await updateCommercialConfig(db, {
        ...operator, target: feature, action: "rollback", expectedVersion: rules.version, auditId: rules.auditId,
      });
    }
  });

  it("blocks site-disabled features even when a festival override requests access", async () => {
    const calendar = await giftCalendar();
    const festivalId = (await db.prepare("SELECT festival_id FROM calendars WHERE id = ?")
      .bind(calendar.id).first<string>("festival_id"))!;
    const base = { kind: "feature", siteId, featureKey: "poster.download" } as const;
    const override = { ...base, festivalId };
    const policy = { currency: "USD", accessMode: "free", priceMinor: 0, productKey: null };
    const change = { actor: "release-fixture", testPaid: false, action: "update" } as const;
    const global = await updateCommercialConfig(db, {
      ...change, target: base, expectedVersion: (await readCommercialConfig(db, base))?.version ?? 0,
      input: { ...policy, enabled: false },
    });
    const scoped = await updateCommercialConfig(db, {
      ...change, target: override, expectedVersion: 0, input: { ...policy, enabled: true },
    });
    try {
      await expectCode(await request(calendar.base + "/poster"), 403, "FEATURE_DISABLED");
      const anotherSite = await request("/features", { crossSite: true });
      expect(await anotherSite.json()).toMatchObject({ data: { items: expect.arrayContaining([
        expect.objectContaining({ key: "poster.download", allowed: true }),
      ]) } });
    } finally {
      await updateCommercialConfig(db, { ...change, action: "rollback", target: override, expectedVersion: scoped.version, auditId: scoped.auditId });
      await updateCommercialConfig(db, { ...change, action: "rollback", target: base, expectedVersion: global.version, auditId: global.auditId });
    }
  });

  it("keeps creation available when site mode or advertising settings are unavailable", async () => {
    const opts = { crossSite: true, environment: "production", adsApproved: true, cmpReady: true };
    await db.prepare(`INSERT INTO ad_configs (site_id, enabled, publisher_id, slots_json, route_allowlist_json, version)
      VALUES ('site-b',1,'ca-pub-0000000000000000','bad-json','["/"]',1)`).run();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const ad = await request("/site/advertising?path=%2F", opts);
      expect(await ad.json()).toEqual({ data: null });
      await db.prepare("UPDATE monetization_configs SET active = 0 WHERE site_id = 'site-b' AND scope_key = 'site'").run();
      const config = await request("/site/config", opts);
      expect(await config.json()).toMatchObject({ data: {
        monetizationMode: "FREE", adsConfig: { enabled: false },
      } });
      expect(warning).toHaveBeenCalledWith(expect.stringContaining("using free mode"));
      expect((await request("/calendars", { ...opts, payload: input })).status).toBe(201);
    } finally {
      warning.mockRestore();
    }
  });
});

it("checks animation policy independently for new gifts while preserving historical effects", async () => {
  const configured = {
    ...fixture, version: 3,
    giftCatalog: { star: { name: "Starlight box", image: "/gifts/star.webp", animationKey: "sparkles" } },
  };
  await db.prepare("INSERT INTO festivals VALUES (?,?,?,2099,3,?,?,?,?)")
    .bind("site-a-festival-v3", siteId, configured.festivalKey, configured.startDate, configured.endDate, configured.unlockMode,
      JSON.stringify(configured)).run();
  const calendar = await giftCalendar();
  const [oldSlot, newSlot] = calendar.slots;
  expect((await send(calendar.base, oldSlot.id)).status).toBe(201);
  const feature = { kind: "feature", siteId, featureKey: "animation.sparkles" } as const;
  const operator = { actor: "release-fixture", testPaid: false };
  const change = await updateCommercialConfig(db, {
    ...operator, target: feature, action: "update", expectedVersion: 0,
    input: { enabled: false, accessMode: "free", currency: "USD", priceMinor: 0, productKey: null },
  });
  try {
    const rules = await request("/features");
    expect(await rules.json()).toMatchObject({ data: { items: expect.arrayContaining([
      expect.objectContaining({ key: "gift.star", allowed: true }),
      expect.objectContaining({ key: "animation.sparkles", allowed: false }),
    ]) } });
    expect(await (await request(calendar.base + "/gift-options")).json()).toMatchObject({ data: { items: [] } });
    await expectCode(await send(calendar.base, newSlot.id), 403, "FEATURE_DISABLED");
    await db.prepare("UPDATE calendar_slots SET unlock_at = 0 WHERE id = ?").bind(oldSlot.id).run();
    const historical = await request(`${calendar.base}/slots/${oldSlot.id}/open`, { method: "POST", cookies: calendar.cookie });
    expect(historical.status).toBe(200);
    expect(await historical.json()).toMatchObject({ data: { artwork: { animationKey: "sparkles" } } });
  } finally {
    await updateCommercialConfig(db, {
      ...operator, target: feature, action: "rollback", expectedVersion: change.version, auditId: change.auditId,
    });
  }
});
