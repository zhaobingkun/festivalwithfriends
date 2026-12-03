import { Hono } from "hono";
import { z } from "zod";
import { getCalendar } from "../calendar-store";
import { ApiError, readJson, type ApiEnv } from "../http";
import { enforceLimit, hash, nowSeconds, opaqueToken, readSession, sessionLifetime, writeSession, recoveryUrl, calendarUrls } from "../security";

const slugSchema = z.string().regex(/^[a-zA-Z0-9_-]{22}$/);
const recoverSchema = z.strictObject({ slug: slugSchema, token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/) });

export const authRoutes = new Hono<ApiEnv>();

authRoutes.post("/auth/recover", async (context) => {
  const { slug, token } = await readJson(context, recoverSchema);
  await enforceLimit(context, "recover");
  const db = context.env.DB;
  const calendar = await getCalendar(db, context.get("site").id, slug);
  const now = nowSeconds();
  const session = opaqueToken(32);
  const [sessionHash, recoveryHash] = await Promise.all([hash(session), hash(token)]);
  const result = await db.prepare(`
    INSERT INTO calendar_access (id, calendar_id, token_hash, kind, expires_at, created_at)
    SELECT ?1, c.id, ?2, 'session', ?3, ?4
    FROM calendars c JOIN calendar_access a ON a.calendar_id = c.id
    WHERE c.id = ?5 AND c.site_id = ?6 AND c.status <> 'disabled'
      AND a.token_hash = ?7 AND a.kind = 'recovery' AND a.revoked_at IS NULL
      AND (a.expires_at IS NULL OR a.expires_at > ?4)
    RETURNING calendar_id
  `).bind(crypto.randomUUID(), sessionHash, now + sessionLifetime, now, calendar.id, calendar.siteId, recoveryHash).first();
  if (!result) throw new ApiError(401, "INVALID_TOKEN", "This recovery link is invalid.");

  writeSession(context, slug, session);
  return context.json({ data: { manageUrl: calendarUrls(context.req.url, slug).manageUrl } });
});

authRoutes.post("/auth/rotate", async (context) => {
  const { slug } = await readJson(context, z.strictObject({ slug: slugSchema }));
  const db = context.env.DB;
  const calendar = await getCalendar(db, context.get("site").id, slug);
  const oldSession = await readSession(context, slug);
  const unauthorized = new ApiError(401, "AUTH_REQUIRED", "Sign in with your calendar recovery link.");
  if (!oldSession) throw unauthorized;

  const now = nowSeconds();
  const session = opaqueToken(32);
  const recovery = opaqueToken(32);
  const [sessionHash, recoveryHash] = await Promise.all([hash(session), hash(recovery)]);
  const [created] = await db.batch([
    db.prepare(`
      INSERT INTO calendar_access (id, calendar_id, token_hash, kind, created_at)
      SELECT ?1, c.id, ?2, 'recovery', ?3
      FROM calendars c JOIN calendar_access a ON a.calendar_id = c.id
      WHERE c.id = ?4 AND c.site_id = ?5 AND c.status <> 'disabled'
        AND a.token_hash = ?6 AND a.kind = 'session' AND a.revoked_at IS NULL AND a.expires_at > ?3
    `).bind(crypto.randomUUID(), recoveryHash, now, calendar.id, calendar.siteId, oldSession),
    db.prepare(`
      UPDATE calendar_access SET revoked_at = ?1
      WHERE calendar_id = ?2 AND revoked_at IS NULL AND token_hash <> ?3
        AND EXISTS (SELECT 1 FROM calendar_access WHERE calendar_id = ?2 AND token_hash = ?3)
    `).bind(now, calendar.id, recoveryHash),
    db.prepare(`
      INSERT INTO calendar_access (id, calendar_id, token_hash, kind, expires_at, created_at)
      SELECT ?1, calendar_id, ?2, 'session', ?3, ?4 FROM calendar_access
      WHERE calendar_id = ?5 AND token_hash = ?6
    `).bind(crypto.randomUUID(), sessionHash, now + sessionLifetime, now, calendar.id, recoveryHash),
  ]);
  if (!created.meta.changes) throw unauthorized;

  writeSession(context, slug, session);
  return context.json({ data: { recoveryUrl: recoveryUrl(context.req.url, slug, recovery) } });
});
