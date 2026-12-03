import { Hono } from "hono";
import { z } from "zod";
import { getCalendar, ownerRequired, ownerSessionSql, requireOwner, sessionIsValid } from "../calendar-store";
import { notFound, readJson, type ApiEnv } from "../http";
import { enforceLimit, nowSeconds } from "../security";

export const reportRoutes = new Hono<ApiEnv>();
const reportInput = z.strictObject({
  slug: z.string().regex(/^[a-zA-Z0-9_-]{22}$/),
  giftId: z.uuid().optional(),
  reason: z.string().trim().min(1).max(500),
});

reportRoutes.post("/reports", async (context) => {
  const { DB } = context.env;
  const { slug, giftId, reason } = await readJson(context, reportInput);
  const owner = giftId ? await requireOwner(context, slug) : undefined;
  const calendar = owner?.calendar ?? await getCalendar(DB, context.get("site").id, slug);
  await enforceLimit(context, "report");

  const reportId = crypto.randomUUID();
  const giftCheck = giftId && owner
    ? `AND EXISTS (${ownerSessionSql}) AND EXISTS (
        SELECT 1 FROM gifts g JOIN calendar_slots s ON s.id = g.slot_id
        WHERE g.id = ? AND s.calendar_id = c.id
      )`
    : "";
  const result = await DB.prepare(`
    INSERT INTO reports (id, calendar_id, gift_id, reason, created_at)
    SELECT ?, c.id, ?, ?, ? FROM calendars c
    WHERE c.id = ? AND c.site_id = ? AND c.status <> 'disabled' ${giftCheck}
    RETURNING id
  `).bind(reportId, giftId ?? null, reason, nowSeconds(), calendar.id, calendar.siteId,
    ...(giftId && owner ? [calendar.id, owner.credential, giftId] : [])).first();
  if (!result) {
    if (owner && !await sessionIsValid(DB, calendar.id, owner.credential, nowSeconds())) throw ownerRequired();
    throw notFound();
  }
  return context.json({ data: { reportId } }, 201);
});
