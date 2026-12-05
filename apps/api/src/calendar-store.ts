import type { Context } from "hono";
import { and, eq, ne, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";
import { calendars, calendarSlots, festivals, gifts, themes } from "@festival/database/schema";
import { festivalConfig } from "@festival/festival-config";
import { getStoredTheme, parseConfig, storedThemePresentation } from "./catalog";
import { ApiError, notFound, type ApiEnv } from "./http";
import { nowSeconds, readSession } from "./security";

export const slugSchema = z.string().regex(/^[a-zA-Z0-9_-]{22}$/);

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

type SlotSummary = Pick<Awaited<ReturnType<typeof getSlots>>[number], "id" | "slotNo" | "localDate" | "presentGiftId">;

export function publicSlot(slot: SlotSummary) {
  return { id: slot.id, slotNo: slot.slotNo, localDate: slot.localDate, filled: slot.presentGiftId !== null };
}

const calendarSummaryFields = {
  slug: calendars.slug,
  nickname: calendars.nickname,
  title: calendars.title,
  startDate: calendars.startDate,
  endDate: calendars.endDate,
  status: calendars.status,
  closesAt: calendars.closesAt,
};

type CalendarSummary = Pick<Awaited<ReturnType<typeof getCalendar>>, keyof typeof calendarSummaryFields>;

function calendarSummary(calendar: CalendarSummary, theme: ReturnType<typeof storedThemePresentation>,
  festivalId: string | undefined) {
  return {
    slug: calendar.slug,
    festivalId,
    nickname: calendar.nickname,
    title: calendar.title,
    theme,
    dates: { startDate: calendar.startDate, endDate: calendar.endDate },
    status: calendar.status,
    closed: calendar.closesAt <= nowSeconds(),
  };
}

function visibleCalendar(siteId: string, slug: string) {
  return and(eq(calendars.siteId, siteId), eq(calendars.slug, slug), ne(calendars.status, "disabled"));
}

function publicSlotsQuery(db: ReturnType<typeof drizzle>, siteId: string, slug: string) {
  return db.select({
    slot: { id: calendarSlots.id, slotNo: calendarSlots.slotNo, localDate: calendarSlots.localDate },
    presentGiftId: sql<string | null>`${gifts.id}`.as("present_gift_id"),
  }).from(calendars)
    .leftJoin(calendarSlots, eq(calendarSlots.calendarId, calendars.id))
    .leftJoin(gifts, eq(gifts.slotId, calendarSlots.id))
    .where(visibleCalendar(siteId, slug)).orderBy(calendarSlots.slotNo);
}

function summarizePublicSlots(rows: Awaited<ReturnType<typeof publicSlotsQuery>>) {
  return rows.flatMap(({ slot, presentGiftId }) => slot ? [publicSlot({ ...slot, presentGiftId })] : []);
}

export async function getPublicCalendar(db: D1Database, siteId: string, slug: string) {
  const orm = drizzle(db);
  const [[calendar], slots] = await orm.batch([
    orm.select({
      ...calendarSummaryFields,
      themeConfig: themes.configJson,
      festival: { key: festivals.festivalKey, year: festivals.year },
    }).from(calendars)
      .leftJoin(themes, and(eq(themes.id, calendars.themeId), eq(themes.siteId, calendars.siteId)))
      .leftJoin(festivals, and(eq(festivals.id, calendars.festivalId), eq(festivals.siteId, calendars.siteId)))
      .where(visibleCalendar(siteId, slug)).limit(1),
    publicSlotsQuery(orm, siteId, slug),
  ]);
  if (!calendar) throw notFound();
  const festivalId = calendar.festival ? `${calendar.festival.key}-${calendar.festival.year}` : undefined;
  return { ...calendarSummary(calendar, storedThemePresentation(calendar.themeConfig), festivalId),
    slots: summarizePublicSlots(slots) };
}

export async function getPublicCalendarSlots(db: D1Database, siteId: string, slug: string) {
  const rows = await publicSlotsQuery(drizzle(db), siteId, slug);
  if (rows.length === 0) throw notFound();
  return summarizePublicSlots(rows);
}

async function calendarInfo(db: D1Database, calendar: Awaited<ReturnType<typeof getCalendar>>) {
  const [theme, [festival]] = await Promise.all([
    getStoredTheme(db, calendar.siteId, calendar.themeId),
    drizzle(db).select({ key: festivals.festivalKey, year: festivals.year }).from(festivals)
      .where(and(eq(festivals.id, calendar.festivalId), eq(festivals.siteId, calendar.siteId))).limit(1),
  ]);
  return calendarSummary(calendar, theme, festival ? `${festival.key}-${festival.year}` : undefined);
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
