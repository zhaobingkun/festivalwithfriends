import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { api } from "../apps/api/src/app";
import { hash, nowSeconds } from "../apps/api/src/security";
import { DisabledPaymentProvider, resolveMonetization } from "../packages/monetization/src/index";
import { readCommercialConfig, updateCommercialConfig } from "../packages/monetization/src/admin";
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
  payload?: unknown; cookies?: string; key?: string; crossSite?: boolean; originHeader?: string;
  clientIp?: string; environment?: string; testPayments?: boolean;
} = {}) {
  const requestOrigin = options.crossSite ? otherOrigin : origin;
  const headers = new Headers({
    "CF-Connecting-IP": options.clientIp ?? `192.0.2.${++ip}`,
  });
  if (options.payload !== undefined) {
    headers.set("Origin", options.originHeader ?? requestOrigin);
    headers.set("Content-Type", "application/json");
  }
  if (options.cookies) headers.set("Cookie", options.cookies);
  if (options.key) headers.set("Idempotency-Key", options.key);
  return api.fetch(new Request(`${requestOrigin}/api/v1${path}`, {
    method: options.payload === undefined ? "GET" : "POST",
    body: options.payload === undefined ? undefined : JSON.stringify(options.payload),
    headers,
  }), {
    DB: db,
    trustedSite: { hostname: new URL(requestOrigin).hostname, siteKey: options.crossSite ? "other-festival" : siteKey },
    APP_ENV: options.environment ?? "development",
    RATE_LIMIT_HMAC_KEY: "test-only-fixed-hmac",
    ALLOW_TEST_PAYMENTS: options.testPayments,
  });
}

function cookie(response: Response, slug: string) {
  const manage = response.headers.getSetCookie().find((value) => value.startsWith(`__Host-ff_manage_${slug}=`));
  expect(manage).toBeDefined();
  return manage!.split(";")[0];
}

async function create(payload = input, key?: string) {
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
    expect(JSON.stringify(publicGiftData)).not.toMatch(/Private sender|Private message|sample-gift/);

    const replay = await request("/calendars", { payload: input, cookies: manageCookie, key });
    expect(replay.status).toBe(200);
    expect((await replay.json<{ data: Omit<Created, "recoveryUrl"> }>()).data).toEqual({ slug: data.slug, shareUrl: data.shareUrl, manageUrl: data.manageUrl });
    expect((await request("/calendars", { payload: input, key })).status).toBe(409);
    const conflict = await request("/calendars", { payload: { ...input, nickname: "Someone else" }, key });
    expect((await conflict.json<ErrorResponse>()).error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await db.prepare("SELECT count FROM daily_stats WHERE event_name='calendar_created'").first("count")).toBe(1);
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
    for (const name of ["FREE", "ADS_ONLY", "PAID_ONLY", "HYBRID"] as const) {
      const result = resolveMonetization({ siteMode: name, allowAds: true, allowTestPayments: true });
      expect(result.mode).toBe(name);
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
    await expect(updateCommercialConfig(db, { ...change, testPaid: false })).rejects.toThrow("PAYMENT_DISABLED");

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

  it("rejects using a festival from another site as a policy scope", async () => {
    await expect(updateCommercialConfig(db, {
      target: { ...mode, festivalId: "site-b-festival" }, expectedVersion: 0,
      action: "update", actor: "operator", testPaid: false, input: "FREE",
    })).rejects.toThrow(/FOREIGN KEY/);
    expect(await readCommercialConfig(db, { ...mode, festivalId: "site-b-festival" })).toBeNull();
  });
});
