import type { Context } from "hono";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { calendars, calendarSlots, festivals, gifts } from "@festival/database/schema";
import { festivalConfig } from "@festival/festival-config";
import { getStoredTheme, parseConfig } from "./catalog";
import { ApiError, notFound, type ApiEnv } from "./http";
import { nowSeconds, readSession } from "./security";

export async function getCalendar(db: D1Database, siteId: string, slug: string) {
  const [calendar] = await drizzle(db).select().from(calendars)
    .where(and(eq(calendars.siteId, siteId), eq(calendars.slug, slug))).limit(1);
  if (!calendar || calendar.status === "disabled") throw notFound();
  return calendar;
}

export async function getSlots(db: D1Database, calendarId: string) {
  return drizzle(db).select({
    id: calendarSlots.id,
    slotNo: calendarSlots.slotNo,
    localDate: calendarSlots.localDate,
    unlockAt: calendarSlots.unlockAt,
    presentGiftId: gifts.id,
    openedAt: gifts.openedAt,
    moderationStatus: gifts.moderationStatus,
  }).from(calendarSlots).leftJoin(gifts, eq(calendarSlots.id, gifts.slotId))
    .where(eq(calendarSlots.calendarId, calendarId)).orderBy(calendarSlots.slotNo);
}

export function publicSlot(slot: Awaited<ReturnType<typeof getSlots>>[number]) {
  return { id: slot.id, slotNo: slot.slotNo, localDate: slot.localDate, filled: slot.presentGiftId !== null };
}

export async function calendarInfo(db: D1Database, calendar: Awaited<ReturnType<typeof getCalendar>>) {
  const [theme, [festival]] = await Promise.all([
    getStoredTheme(db, calendar.siteId, calendar.themeId),
    drizzle(db).select({ key: festivals.festivalKey, year: festivals.year }).from(festivals)
      .where(and(eq(festivals.id, calendar.festivalId), eq(festivals.siteId, calendar.siteId))).limit(1),
  ]);
  return {
    slug: calendar.slug,
    festivalId: festival ? `${festival.key}-${festival.year}` : undefined,
    nickname: calendar.nickname,
    title: calendar.title,
    theme,
    dates: { startDate: calendar.startDate, endDate: calendar.endDate },
    status: calendar.status,
    closed: calendar.closesAt <= nowSeconds(),
  };
}

export async function sessionIsValid(db: D1Database, calendarId: string, sessionHash: string | undefined, now: number) {
  if (!sessionHash) return false;
  return (await db.prepare(`
    SELECT id FROM calendar_access WHERE calendar_id = ? AND kind = 'session'
      AND token_hash = ? AND revoked_at IS NULL AND expires_at > ?
  `).bind(calendarId, sessionHash, now).first()) !== null;
}

export const ownerRequired = () => new ApiError(401, "AUTH_REQUIRED", "Sign in with your calendar recovery link.");

export async function requireOwner(context: Context<ApiEnv>, slug: string) {
  const calendar = await getCalendar(context.env.DB, context.get("site").id, slug);
  const credential = await readSession(context, slug);
  if (!credential || !await sessionIsValid(context.env.DB, calendar.id, credential, nowSeconds())) {
    throw ownerRequired();
  }
  return { calendar, credential };
}

// Mutation queries already constrain the calendar and site before using this session predicate.
export const ownerSessionSql = `
  SELECT 1 FROM calendar_access a WHERE a.calendar_id = ? AND a.token_hash = ?
    AND a.kind = 'session' AND a.revoked_at IS NULL AND a.expires_at > unixepoch()
`;

export async function findStoredFestival(db: D1Database, calendar: Awaited<ReturnType<typeof getCalendar>>) {
  const [row] = await drizzle(db).select().from(festivals)
    .where(and(eq(festivals.id, calendar.festivalId), eq(festivals.siteId, calendar.siteId))).limit(1);
  return row && parseConfig(row.configJson, festivalConfig);
}

export async function storedFestival(db: D1Database, calendar: Awaited<ReturnType<typeof getCalendar>>) {
  const config = await findStoredFestival(db, calendar);
  if (!config) throw new ApiError(503, "SERVICE_UNAVAILABLE", "The festival configuration is temporarily unavailable.");
  return config;
}

export async function ownerCalendarInfo(db: D1Database, calendar: Awaited<ReturnType<typeof getCalendar>>) {
  return {
    ...await calendarInfo(db, calendar),
    description: calendar.description,
    timezone: calendar.timezone,
    allowAnonymous: calendar.allowAnonymous,
    closesAt: calendar.closesAt,
  };
}
