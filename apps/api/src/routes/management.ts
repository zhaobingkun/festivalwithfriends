import { Hono } from "hono";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { calendars } from "@festival/database/schema";
import { configKey } from "@festival/festival-config";
import { ownerCalendarInfo, ownerRequired, ownerSessionSql, requireOwner, storedFestival } from "../calendar-store";
import { ApiError, invalidInput, readJson, type ApiEnv } from "../http";
import { purchasedFeatures, purchasedThemeGuard } from "../local-payments";
import { getMonetization } from "../monetization";
import { clearSession, nowSeconds } from "../security";
import { giftScope } from "./gifts";

export const managementRoutes = new Hono<ApiEnv>();
const changes = z.strictObject({
  nickname: z.string().trim().min(1).max(40).optional(),
  title: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(200).optional(),
  themeId: configKey.optional(),
  allowAnonymous: z.boolean().optional(),
  status: z.enum(["active", "paused"]).optional(),
}).refine((input) => Object.keys(input).length > 0);

managementRoutes.patch("/calendars/:slug", async (context) => {
  const { DB } = context.env;
  const { calendar, credential } = await requireOwner(context, context.req.param("slug"));
  const { themeId: themeKey, ...fields } = await readJson(context, changes);
  let themeId: string | undefined;
  let entitlementGuard: ReturnType<typeof purchasedThemeGuard> | undefined;
  if (themeKey) {
    const config = await storedFestival(DB, calendar);
    if (!config.themeKeys.includes(themeKey)) throw invalidInput();
    const selected = await DB.prepare("SELECT id FROM themes WHERE site_id = ? AND theme_key = ?")
      .bind(calendar.siteId, themeKey).first<string>("id");
    if (!selected) throw invalidInput();
    if (selected !== calendar.themeId) {
      const commercial = await getMonetization(context.env, calendar.siteId, calendar.festivalId);
      const featureKey = `theme.${themeKey}`;
      const access = commercial.checkFeature(featureKey);
      if (!access.allowed) {
        if (access.reason !== "PAYMENT_DISABLED" || !(await purchasedFeatures(context.env, calendar)).has(featureKey)) {
          throw new ApiError(403, access.reason, "This theme is unavailable.");
        }
        entitlementGuard = purchasedThemeGuard(calendar, featureKey);
      }
      themeId = selected;
    }
  }

  const [updated] = await drizzle(DB).update(calendars).set({ ...fields, themeId, updatedAt: nowSeconds() })
    .where(and(
      eq(calendars.id, calendar.id), eq(calendars.siteId, calendar.siteId), entitlementGuard,
      sql`${calendars.status} <> 'disabled' AND EXISTS (
        SELECT 1 FROM calendar_access a WHERE a.calendar_id = ${calendar.id} AND a.token_hash = ${credential}
          AND a.kind = 'session' AND a.revoked_at IS NULL AND a.expires_at > unixepoch()
      )`,
    )).returning();
  if (!updated) {
    if (entitlementGuard) {
      await requireOwner(context, calendar.slug);
      throw new ApiError(403, "PAYMENT_DISABLED", "The theme entitlement is unavailable.");
    }
    throw ownerRequired();
  }
  return context.json({ data: { calendar: await ownerCalendarInfo(DB, updated) } });
});

managementRoutes.delete("/calendars/:slug", async (context) => {
  const { DB } = context.env;
  const { calendar, credential } = await requireOwner(context, context.req.param("slug"));
  const guard = `id = ? AND site_id = ? AND status <> 'disabled' AND EXISTS (${ownerSessionSql})`;
  const bound = [calendar.id, calendar.siteId, calendar.id, credential];
  // The session still exists when receipts are removed. Both operations commit or roll back together.
  const [, removed] = await DB.batch([
    DB.prepare(`
      DELETE FROM idempotency_keys
      WHERE site_id = ? AND (scope = ? OR (scope = 'create' AND resource_id = ?))
        AND EXISTS (SELECT 1 FROM calendars WHERE ${guard})
    `).bind(calendar.siteId, giftScope(calendar.id), calendar.id, ...bound),
    DB.prepare(`DELETE FROM calendars WHERE ${guard}`).bind(...bound),
  ]);
  if (!removed.meta.changes) throw ownerRequired();
  clearSession(context, calendar.slug);
  return context.json({ data: { deleted: true } });
});
