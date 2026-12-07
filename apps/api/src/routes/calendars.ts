import { Hono, type Context } from "hono";
import { z } from "zod";
import { calendarSchedule, normalizeTimezone } from "@festival/calendar-engine";
import { configKey } from "@festival/festival-config";
import {
  findStoredFestival, getCalendar, getPublicCalendar, getPublicCalendarSlots, getSlots, ownerCalendarInfo,
  publicSlot, requireOwner, sessionIsValid,
} from "../calendar-store";
import { getCatalog } from "../catalog";
import { ApiError, invalidInput, notFound, readJson, type ApiEnv } from "../http";
import {
  findProducts, localOrderHistory, purchasedFeatures, resolvePaymentRuntime, waffoOrderHistory,
} from "../local-payments";
import { getMonetization } from "../monetization";
import { calendarUrls, recoveryUrl, enforceLimit, ensureVisitor, hash, nowSeconds, opaqueToken, readSession, sessionLifetime, writeSession } from "../security";

import { verificationFailed, verifyTurnstile } from "../turnstile";

const createSchema = z.strictObject({
  festivalId: z.string().min(1).max(80),
  nickname: z.string().trim().min(1).max(40),
  title: z.string().trim().max(80).default(""),
  description: z.string().trim().max(200).default(""),
  themeId: configKey,
  timezone: z.string().max(100).transform((value, context) => {
    const timezone = normalizeTimezone(value);
    if (timezone) return timezone;
    context.addIssue({ code: "custom", message: "Choose a valid IANA time zone." });
    return z.NEVER;
  }),
  allowAnonymous: z.boolean(),
  turnstileToken: z.string().max(2048).optional(),
  source: z.literal("gift").optional(),
});

type IdempotentCreate = { hash: string; requestHash: string };
const scope = "create";
export const calendarRoutes = new Hono<ApiEnv>();

async function replayCreate(context: Context<ApiEnv>, claim: IdempotentCreate) {
  const { DB } = context.env;
  const record = await DB.prepare(`
    SELECT i.request_hash, c.slug, c.id FROM idempotency_keys i
    LEFT JOIN calendars c ON c.id = i.resource_id AND c.site_id = i.site_id AND c.status <> 'disabled'
    WHERE i.site_id = ? AND i.scope = ? AND i.key_hash = ?
  `).bind(context.get("site").id, scope, claim.hash)
    .first<{ request_hash: string; slug: string | null; id: string | null }>();
  if (!record) return;
  if (record.request_hash !== claim.requestHash) {
    throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key was already used for different calendar details.");
  }
  const sessionHash = record.slug ? await readSession(context, record.slug) : undefined;
  if (!record.id || !record.slug || !await sessionIsValid(DB, record.id, sessionHash, nowSeconds())) {
    throw new ApiError(409, "RECOVERY_UNAVAILABLE", "Create a new calendar if you did not receive its management link.");
  }
  return context.json({ data: calendarUrls(context.req.url, record.slug) });
}

calendarRoutes.post("/calendars", async (context) => {
  const site = context.get("site");
  const { DB } = context.env;
  const data = await readJson(context, createSchema);
  const input = {
    festivalId: data.festivalId, nickname: data.nickname, title: data.title, description: data.description,
    themeId: data.themeId, timezone: data.timezone, allowAnonymous: data.allowAnonymous, source: data.source,
  };
  const key = context.req.header("Idempotency-Key");
  if (key !== undefined && !/^[\x21-\x7e]{1,128}$/.test(key)) throw invalidInput();
  const claim = key ? { hash: await hash(key), requestHash: await hash(JSON.stringify(input)) } : undefined;
  if (claim) {
    const prior = await replayCreate(context, claim);
    if (prior) return prior;
  }

  await enforceLimit(context, "create");
  const catalog = await getCatalog(DB, site.id, site.siteKey);
  const festival = catalog.festivals.find(({ public: details }) => details.id === data.festivalId);
  if (!festival) throw notFound();
  const theme = catalog.themes.find(({ row }) => row.themeKey === data.themeId);
  if (!theme || !festival.config.themeKeys.includes(data.themeId)) throw invalidInput();
  const schedule = calendarSchedule(festival.config, data.timezone);
  if (schedule.closesAt <= nowSeconds()) {
    throw new ApiError(410, "CALENDAR_CLOSED", "This festival has ended.");
  }

  const commercial = await getMonetization(context.env, site.id, festival.row.id);
  const access = commercial.checkFeature(`theme.${data.themeId}`);
  if (!access.allowed) {
    throw new ApiError(403, access.reason, "This theme is unavailable.");
  }

  const challenge = await verifyTurnstile(context, "create", data.turnstileToken);
  ensureVisitor(context);
  const now = nowSeconds();
  const id = crypto.randomUUID();
  const slug = opaqueToken(16);
  const session = opaqueToken(32);
  const recovery = opaqueToken(32);
  const [sessionHash, recoveryHash] = await Promise.all([hash(session), hash(recovery)]);
  const insertSlot = DB.prepare(`
    INSERT INTO calendar_slots (id, calendar_id, slot_no, local_date, unlock_at) VALUES (?, ?, ?, ?, ?)
  `);
  const insertAccess = DB.prepare(`
    INSERT INTO calendar_access (id, calendar_id, token_hash, kind, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const countCreation = DB.prepare(`
    INSERT INTO daily_stats (site_id, day, event_name, count) VALUES (?, date(?, 'unixepoch'), ?, 1)
    ON CONFLICT (site_id, day, event_name) DO UPDATE SET count = count + 1
  `);
  const statements = [
    DB.prepare(`
      INSERT INTO calendars (
        id, site_id, festival_id, theme_id, slug, nickname, title, description, timezone, start_date,
        end_date, unlock_mode, max_gifts_per_visitor, closes_at, allow_anonymous, created_at, updated_at
      ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17
      WHERE ?14 > unixepoch()
    `).bind(
      id, site.id, festival.row.id, theme.row.id, slug, data.nickname, data.title || Array.from(site.name).slice(0, 80).join(""),
      data.description, data.timezone, festival.row.startDate, festival.row.endDate, festival.row.unlockMode,
      festival.config.maxGiftsPerVisitor, schedule.closesAt, Number(data.allowAnonymous), now, now,
    ),
    ...schedule.slots.map((slot) => insertSlot.bind(crypto.randomUUID(), id, slot.slotNo, slot.localDate, slot.unlockAt)),
    insertAccess.bind(crypto.randomUUID(), id, sessionHash, "session", now + sessionLifetime, now),
    insertAccess.bind(crypto.randomUUID(), id, recoveryHash, "recovery", null, now),
    countCreation.bind(site.id, now, "calendar_created"),
    ...(data.source === "gift" ? [countCreation.bind(site.id, now, "create_from_gift_success")] : []),
  ];
  if (challenge) statements.push(challenge.statement(id));
  if (claim) statements.push(DB.prepare(`
    INSERT INTO idempotency_keys (site_id, scope, key_hash, request_hash, resource_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(site.id, scope, claim.hash, claim.requestHash, id, now));
  try {
    await DB.batch(statements);
  } catch (error) {
    if (claim) {
      const prior = await replayCreate(context, claim);
      if (prior) return prior;
    }
    if (challenge && await challenge.wasUsed()) throw verificationFailed();
    if (schedule.closesAt <= nowSeconds()) {
      throw new ApiError(410, "CALENDAR_CLOSED", "This festival has ended.");
    }
    throw error;
  }

  writeSession(context, slug, session);
  return context.json({ data: { ...calendarUrls(context.req.url, slug), recoveryUrl: recoveryUrl(context.req.url, slug, recovery) } }, 201);
});

calendarRoutes.get("/calendars/:slug", async (context) => {
  const data = await getPublicCalendar(context.env.DB, context.get("site").id, context.req.param("slug"));
  return context.json({ data });
});

calendarRoutes.get("/calendars/:slug/slots", async (context) => {
  const items = await getPublicCalendarSlots(context.env.DB, context.get("site").id, context.req.param("slug"));
  return context.json({ data: { items } });
});

calendarRoutes.get("/calendars/:slug/poster", async (context) => {
  const { DB } = context.env;
  const calendar = await getCalendar(DB, context.get("site").id, context.req.param("slug"));
  const [festival, policy] = await Promise.all([
    findStoredFestival(DB, calendar), getMonetization(context.env, calendar.siteId, calendar.festivalId),
  ]);
  const access = policy.checkFeature("poster.download");
  if (!access.allowed) throw new ApiError(403, access.reason, "The invitation poster is unavailable for this calendar.");
  return context.json({ data: {
    title: calendar.title,
    nickname: calendar.nickname,
    festival: festival ? `${festival.name ?? festival.festivalKey.replaceAll("-", " ")} ${festival.year}` : undefined,
    url: calendarUrls(context.req.url, calendar.slug).shareUrl,
  } });
});

calendarRoutes.get("/manage/:slug", async (context) => {
  const db = context.env.DB;
  const { calendar } = await requireOwner(context, context.req.param("slug"));
  const runtime = resolvePaymentRuntime(context.env);
  const [info, slots, config, catalog, commercial, purchased, products, testOrders, waffoOrders] = await Promise.all([
    ownerCalendarInfo(db, calendar), getSlots(db, calendar.id), findStoredFestival(db, calendar),
    getCatalog(db, calendar.siteId, context.get("site").siteKey),
    getMonetization(context.env, calendar.siteId, calendar.festivalId),
    purchasedFeatures(context.env, calendar), findProducts(context.env, calendar),
    localOrderHistory(context.env, calendar), waffoOrderHistory(context.env, calendar),
  ]);
  const now = nowSeconds();
  const themes: (typeof catalog.themes)[number]["public"][] = [];
  const themeNames = new Map(catalog.themes.map(({ public: theme }) => [`theme.${theme.id}`, theme.name]));
  const testOffers: { theme: string; name: string; priceMinor: number; currency: string }[] = [];
  const waffoOffers: { theme: string; name: string; description?: string; priceMinor: number; currency: string }[] = [];
  const activeWaffoPending = new Set(
    (waffoOrders ?? [])
      .filter((order) => order.status === "pending" && (!order.checkoutExpiresAt || order.checkoutExpiresAt > now - 60))
      .map((order) => order.featureKey),
  );

  for (const { row, public: theme } of catalog.themes) {
    if (row.id === calendar.themeId) themes.push(theme);
    else if (config?.themeKeys.includes(theme.id)) {
      const featureKey = `theme.${theme.id}`;
      const { access, productKey } = commercial.quoteFeature(featureKey);
      if (access.allowed || (access.reason === "PAYMENT_DISABLED" && purchased.has(featureKey))) {
        themes.push(theme);
      } else if (access.reason === "PAYMENT_DISABLED") {
        const offer = products.find((item) => item.featureKey === featureKey && item.productKey === productKey &&
          item.priceMinor === access.effectivePrice.amountMinor && item.currency === access.effectivePrice.currency);
        if (offer && runtime.kind === "local" &&
            !testOrders?.some((order) => order.featureKey === featureKey && order.status === "pending")) {
          testOffers.push({ theme: theme.id, name: theme.name, priceMinor: offer.priceMinor, currency: offer.currency });
        }
        if (offer && runtime.kind === "waffo" && !activeWaffoPending.has(featureKey)) {
          waffoOffers.push({
            theme: theme.id, name: theme.name, description: theme.description,
            priceMinor: offer.priceMinor, currency: offer.currency,
          });
        }
      }
    }
  }

  const payments = runtime.kind === "waffo" && waffoOrders ? {
    mode: runtime.config.mode,
    offers: waffoOffers,
    orders: waffoOrders.map((order) => {
      const activeCheckout = order.status === "pending" && order.checkoutUrl &&
        order.checkoutExpiresAt && order.checkoutExpiresAt > now;
      return {
        id: order.id,
        featureKey: order.featureKey,
        themeName: themeNames.get(order.featureKey) ?? order.featureKey.replace(/^theme\./, ""),
        priceMinor: order.priceMinor,
        chargedMinor: order.chargedMinor,
        currency: order.currency,
        status: order.status,
        ...(activeCheckout && { checkoutUrl: order.checkoutUrl, checkoutExpiresAt: order.checkoutExpiresAt }),
      };
    }),
  } : undefined;

  return context.json({ data: {
    calendar: info,
    themes,
    ...(testOrders && { testOrders, testOffers }),
    ...(payments && { payments }),
    slots: slots.map((slot) => ({
      ...publicSlot(slot), unlockAt: slot.unlockAt, opened: slot.openedAt !== null,
      state: !slot.presentGiftId ? "empty" : slot.moderationStatus === "hidden" ? "hidden" :
        slot.unlockAt > now ? "locked" : slot.openedAt === null ? "available" : "opened",
    })),
  } });
});
