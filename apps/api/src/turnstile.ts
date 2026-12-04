import type { Context } from "hono";
import { z } from "zod";
import { ApiError, type ApiBindings, type ApiEnv } from "./http";
import { hash, nowSeconds } from "./security";

type Action = "create" | "gift";
const siteverify = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const keyPattern = /^[a-zA-Z0-9_-]{10,120}$/;
const responseSchema = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
  "error-codes": z.array(z.string()).optional(),
});

export const verificationFailed = () => new ApiError(403, "VERIFICATION_FAILED", "Complete a fresh verification and try again.");
const unavailable = () => new ApiError(503, "VERIFICATION_UNAVAILABLE", "Verification is temporarily unavailable. Please try again later.");

export function publicVerification(env: ApiBindings) {
  if (env.TURNSTILE_ENABLED !== true) return null;
  const siteKey = env.TURNSTILE_SITE_KEY;
  const secret = env.TURNSTILE_SECRET_KEY;
  return { siteKey: siteKey && keyPattern.test(siteKey) && secret && keyPattern.test(secret) ? siteKey : null };
}

export async function verifyTurnstile(context: Context<ApiEnv>, action: Action, token?: string) {
  const { env } = context;
  const settings = publicVerification(env);
  if (!settings) return;
  if (!settings.siteKey || !env.TURNSTILE_SECRET_KEY) throw unavailable();
  if (!token?.trim()) throw verificationFailed();

  const siteId = context.get("site").id;
  const digest = await hash(token);
  const wasUsed = async () => (await env.DB.prepare(`
    SELECT 1 FROM idempotency_keys WHERE site_id = ? AND scope = 'turnstile' AND key_hash = ?
  `).bind(siteId, digest).first()) !== null;
  if (await wasUsed()) throw verificationFailed();

  let verification: z.infer<typeof responseSchema>;
  try {
    const response = await fetch(siteverify, {
      method: "POST",
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw unavailable();
    verification = responseSchema.parse(await response.json());
  } catch {
    throw unavailable();
  }
  if (!verification.success && verification["error-codes"]?.some((code) =>
    ["internal-error", "missing-input-secret", "invalid-input-secret"].includes(code))) throw unavailable();
  if (!verification.success || verification.action !== action || verification.hostname !== env.trustedSite.hostname) {
    throw verificationFailed();
  }
  return {
    wasUsed,
    // Commit the one-use token hash with the business write so concurrent retries cannot redeem it twice.
    statement: (resourceId: string) => env.DB.prepare(`
      INSERT INTO idempotency_keys (site_id, scope, key_hash, request_hash, resource_id, created_at)
      SELECT ?1, 'turnstile', ?2, ?2, ?3, ?4
      WHERE EXISTS (SELECT 1 FROM ${action === "create" ? "calendars" : "gifts"} WHERE id = ?5)
    `).bind(siteId, digest, action, nowSeconds(), resourceId),
  };
}
