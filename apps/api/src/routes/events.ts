import { Hono } from "hono";
import { z } from "zod";
import { interactionEvents } from "../../../../packages/shared/src/events";
import { getCalendar } from "../calendar-store";
import { readJson, type ApiEnv } from "../http";
import { enforceLimit, nowSeconds } from "../security";

const eventInput = z.strictObject({
  eventName: z.enum(interactionEvents),
  slug: z.string().regex(/^[a-zA-Z0-9_-]{22}$/).optional(),
});

export const eventRoutes = new Hono<ApiEnv>();

eventRoutes.post("/events", async (context) => {
  const data = await readJson(context, eventInput);
  const site = context.get("site");
  if (data.slug) await getCalendar(context.env.DB, site.id, data.slug);
  await enforceLimit(context, "event");
  await context.env.DB.prepare(`
    INSERT INTO daily_stats (site_id, day, event_name, count) VALUES (?, date(?, 'unixepoch'), ?, 1)
    ON CONFLICT (site_id, day, event_name) DO UPDATE SET count = count + 1
  `).bind(site.id, nowSeconds(), data.eventName).run();
  return context.json({ data: { accepted: true } });
});
