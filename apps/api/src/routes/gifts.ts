import { Hono, type Context } from "hono";
import { z } from "zod";
import { configKey } from "@festival/festival-config";
import { findStoredFestival, getCalendar, ownerRequired, ownerSessionSql, requireOwner, sessionIsValid, storedFestival } from "../calendar-store";
import { ApiError, invalidInput, notFound, readJson, type ApiEnv } from "../http";
import { getMonetization } from "../monetization";
import { enforceLimit, ensureVisitor, hash, nowSeconds } from "../security";

import { publicVerification, verificationFailed, verifyTurnstile } from "../turnstile";

export const giftRoutes = new Hono<ApiEnv>();
const giftInput = z.strictObject({
  slotId: z.uuid(),
  senderName: z.string().trim().refine((value) => Array.from(value).length <= 40).optional(),
  anonymous: z.boolean(),
  message: z.string().trim().min(1),
  giftType: configKey,
  turnstileToken: z.string().max(2048).optional(),
}).refine(({ anonymous, senderName }) => anonymous || Boolean(senderName));

export const giftScope = (calendarId: string) => `gift:${calendarId}`;
const giftErrors = {
  SLOT_TAKEN: new ApiError(409, "SLOT_TAKEN", "This day already has a wish. Choose another day."),
  GIFT_LIMIT: new ApiError(429, "GIFT_LIMIT", "You have reached your gift limit for this calendar."),
  CALENDAR_CLOSED: new ApiError(410, "CALENDAR_CLOSED", "This celebration has ended."),
  CALENDAR_PAUSED: new ApiError(409, "CALENDAR_PAUSED", "New wishes are paused for this calendar."),
  FORBIDDEN: new ApiError(403, "FORBIDDEN", "Anonymous wishes are turned off for this calendar."),
};

async function replayGift(context: Context<ApiEnv>, scope: string, keyHash: string, requestHash: string, slotId: string) {
  const receipt = await context.env.DB.prepare(`
    SELECT request_hash, resource_id FROM idempotency_keys WHERE site_id = ? AND scope = ? AND key_hash = ?
  `).bind(context.get("site").id, scope, keyHash).first<{ request_hash: string; resource_id: string }>();
  if (!receipt) return;
  if (receipt.request_hash !== requestHash) {
    throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key was already used for a different gift.");
  }
  return context.json({ data: { giftId: receipt.resource_id, slotId } });
}

function giftAccess(commercial: Awaited<ReturnType<typeof getMonetization>>, giftType: string, animationKey?: string) {
  const wrapping = commercial.checkFeature(`gift.${giftType}`);
  if (!wrapping.allowed || !animationKey) return wrapping;
  return commercial.checkFeature(`animation.${animationKey}`);
}

giftRoutes.get("/calendars/:slug/gift-options", async (context) => {
  const { DB } = context.env;
  const calendar = await getCalendar(DB, context.get("site").id, context.req.param("slug"));
  const [config, commercial] = await Promise.all([
    storedFestival(DB, calendar), getMonetization(context.env, calendar.siteId, calendar.festivalId),
  ]);
  return context.json({ data: {
    allowAnonymous: calendar.allowAnonymous,
    verification: publicVerification(context.env),
    maxMessageLength: config.maxMessageLength,
    items: config.giftTypes.filter((key) => giftAccess(commercial, key, config.giftCatalog?.[key]?.animationKey).allowed)
      .map((key) => ({ key, artwork: config.giftCatalog?.[key] ?? null })),
  } });
});

giftRoutes.post("/calendars/:slug/gifts", async (context) => {
  const { DB } = context.env;
  const input = await readJson(context, giftInput);
  const calendar = await getCalendar(DB, context.get("site").id, context.req.param("slug"));
  const sender = input.anonymous ? null : (input.senderName ?? null);
  const key = context.req.header("Idempotency-Key");
  if (key !== undefined && !/^[\x21-\x7e]{1,128}$/.test(key)) throw invalidInput();
  const scope = giftScope(calendar.id);
  const receipt = key ? {
    keyHash: await hash(key),
    requestHash: await hash(JSON.stringify([input.slotId, sender, input.anonymous, input.message, input.giftType])),
  } : undefined;
  const replay = () => receipt && replayGift(context, scope, receipt.keyHash, receipt.requestHash, input.slotId);
  const prior = await replay();
  if (prior) return prior;

  await enforceLimit(context, "gift");
  const [config, commercial] = await Promise.all([
    storedFestival(DB, calendar), getMonetization(context.env, calendar.siteId, calendar.festivalId),
  ]);
  if (!config.giftTypes.includes(input.giftType) || Array.from(input.message).length > config.maxMessageLength) {
    throw invalidInput();
  }
  const access = giftAccess(commercial, input.giftType, config.giftCatalog?.[input.giftType]?.animationKey);
  if (!access.allowed) throw new ApiError(403, access.reason, "This gift wrapping is unavailable.");

  const challenge = await verifyTurnstile(context, "gift", input.turnstileToken);
  const visitorHash = await hash(JSON.stringify([calendar.siteId, ensureVisitor(context)]));
  const giftId = crypto.randomUUID();
  const now = nowSeconds();
  const statements = [DB.prepare(`
    INSERT INTO gifts (id, slot_id, visitor_hash, sender_name, is_anonymous, message, gift_type, created_at)
    SELECT ?1, s.id, ?2, ?3, ?4, ?5, ?6, ?7 FROM calendar_slots s JOIN calendars c ON c.id = s.calendar_id
    WHERE s.id = ?8 AND s.calendar_id = ?9 AND c.site_id = ?10
  `).bind(giftId, visitorHash, sender, Number(input.anonymous), input.message, input.giftType, now,
    input.slotId, calendar.id, calendar.siteId)];
  if (challenge) statements.push(challenge.statement(giftId));
  if (receipt) statements.push(DB.prepare(`
    INSERT INTO idempotency_keys (site_id, scope, key_hash, request_hash, resource_id, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM gifts WHERE id = ?5)
  `).bind(calendar.siteId, scope, receipt.keyHash, receipt.requestHash, giftId, now));

  try {
    const [inserted] = await DB.batch(statements);
    if (!inserted.meta.changes) throw notFound();
  } catch (error) {
    const duplicate = await replay();
    if (duplicate) return duplicate;
    if (challenge && await challenge.wasUsed()) throw verificationFailed();
    if (error instanceof Error) {
      for (const [code, known] of Object.entries(giftErrors)) {
        if (error.message.includes(code)) throw known;
      }
    }
    throw error;
  }
  return context.json({ data: { giftId, slotId: input.slotId } }, 201);
});

giftRoutes.post("/calendars/:slug/slots/:slotId/open", async (context) => {
  const { DB } = context.env;
  const { calendar, credential } = await requireOwner(context, context.req.param("slug"));
  const slot = z.uuid().safeParse(context.req.param("slotId"));
  if (!slot.success) throw notFound();
  const config = await findStoredFestival(DB, calendar);
  const now = nowSeconds();
  const slotGate = `
    SELECT s.id FROM calendar_slots s JOIN calendars c ON c.id = s.calendar_id
    WHERE s.id = ? AND s.calendar_id = ? AND c.site_id = ? AND c.status <> 'disabled'
      AND s.unlock_at <= ? AND EXISTS (${ownerSessionSql})
  `;
  const args = [slot.data, calendar.id, calendar.siteId, now, calendar.id, credential];
  const [opened, result] = await DB.batch<{
    id: string; message: string; senderName: string | null; anonymous: number; giftType: string; openedAt: number;
  }>([
    DB.prepare(`
      UPDATE gifts SET opened_at = ? WHERE opened_at IS NULL AND moderation_status = 'visible'
      AND slot_id IN (${slotGate})
    `).bind(now, ...args),
    DB.prepare(`
      SELECT id, message, sender_name AS senderName, is_anonymous AS anonymous,
        gift_type AS giftType, opened_at AS openedAt
      FROM gifts WHERE slot_id IN (${slotGate}) AND moderation_status = 'visible' AND opened_at IS NOT NULL
    `).bind(...args),
  ]);
  const gift = result.results[0];
  if (!gift) {
    if (!await sessionIsValid(DB, calendar.id, credential, nowSeconds())) throw ownerRequired();
    const state = await DB.prepare(`
      SELECT s.unlock_at FROM calendar_slots s JOIN gifts g ON g.slot_id = s.id
      WHERE s.id = ? AND s.calendar_id = ? AND g.moderation_status = 'visible'
    `).bind(slot.data, calendar.id).first<number>("unlock_at");
    if (state !== null && state > now) throw new ApiError(403, "GIFT_LOCKED", "This wish is not ready to open.");
    throw notFound();
  }
  return context.json({ data: {
    giftId: gift.id, message: gift.message, senderName: gift.anonymous ? null : gift.senderName,
    anonymous: Boolean(gift.anonymous), giftType: gift.giftType, openedAt: gift.openedAt,
    firstOpen: Boolean(opened.meta.changes), artwork: config?.giftCatalog?.[gift.giftType] ?? null,
  } });
});

giftRoutes.delete("/calendars/:slug/slots/:slotId/gift", async (context) => {
  const { DB } = context.env;
  const { calendar, credential } = await requireOwner(context, context.req.param("slug"));
  const slot = z.uuid().safeParse(context.req.param("slotId"));
  if (!slot.success) throw notFound();
  const deleted = await DB.prepare(`
    DELETE FROM gifts WHERE slot_id IN (
      SELECT s.id FROM calendar_slots s JOIN calendars c ON c.id = s.calendar_id
      WHERE s.id = ? AND s.calendar_id = ? AND c.site_id = ? AND c.status <> 'disabled'
        AND EXISTS (${ownerSessionSql})
    ) RETURNING id
  `).bind(slot.data, calendar.id, calendar.siteId, calendar.id, credential).first();
  if (!deleted) {
    if (!await sessionIsValid(DB, calendar.id, credential, nowSeconds())) throw ownerRequired();
    throw notFound();
  }
  return context.json({ data: { deleted: true } });
});
