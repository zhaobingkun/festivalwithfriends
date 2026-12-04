import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { opaqueToken, validVisitor, visitorCookie, visitorCookieLifetime } from "../../../packages/shared/src/visitor";
import { ApiError, type ApiEnv } from "./http";

const cookieOptions = { secure: true, httpOnly: true, sameSite: "Lax", path: "/" } as const;
export { opaqueToken };
export const sessionLifetime = 30 * 24 * 60 * 60;

export const nowSeconds = () => Math.floor(Date.now() / 1000);

export async function hash(value: string) {
  const result = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readSession(context: Context<ApiEnv>, slug: string) {
  const token = getCookie(context, `__Host-ff_manage_${slug}`);
  return token && /^[a-zA-Z0-9_-]{43}$/.test(token) ? hash(token) : undefined;
}

export function writeSession(context: Context<ApiEnv>, slug: string, token: string) {
  setCookie(context, `__Host-ff_manage_${slug}`, token, { ...cookieOptions, maxAge: sessionLifetime });
}

export function clearSession(context: Context<ApiEnv>, slug: string) {
  setCookie(context, `__Host-ff_manage_${slug}`, "", { ...cookieOptions, maxAge: 0 });
}

export function ensureVisitor(context: Context<ApiEnv>) {
  const present = validVisitor(getCookie(context, visitorCookie));
  if (present) return present;
  const token = opaqueToken(16);
  setCookie(context, visitorCookie, token, { ...cookieOptions, maxAge: visitorCookieLifetime });
  return token;
}

const limits = {
  create: { window: 3600, limit: 10 },
  recover: { window: 900, limit: 5 },
  gift: { window: 3600, limit: 30 },
  report: { window: 3600, limit: 10 },
  event: { window: 3600, limit: 60 },
};

export async function enforceLimit(context: Context<ApiEnv>, action: keyof typeof limits) {
  const { DB, RATE_LIMIT_HMAC_KEY, APP_ENV } = context.env;
  const ip = context.req.header("CF-Connecting-IP") ?? (APP_ENV === "development" ? "loopback" : undefined);
  if (!RATE_LIMIT_HMAC_KEY || !ip) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "Please try again shortly.");
  }
  const now = nowSeconds();
  const { window, limit } = limits[action];
  const end = now - (now % window) + window;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(RATE_LIMIT_HMAC_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const siteId = context.get("site").id;
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(
    JSON.stringify([siteId, action, Math.floor(now / 86400), ip]),
  ));
  const subject = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const result = await DB.prepare(`
    INSERT INTO request_limits (site_id, action, subject, used, expires_at) VALUES (?1, ?2, ?3, 1, ?4)
    ON CONFLICT (site_id, action, subject) DO UPDATE SET
      used = CASE WHEN expires_at <= ?5 THEN 1 ELSE used + 1 END,
      expires_at = ?4
    WHERE expires_at <= ?5 OR used < ?6
    RETURNING used
  `).bind(siteId, action, subject, end, now, limit).first("used");
  if (result === null) {
    context.header("Retry-After", String(end - now));
    throw new ApiError(429, "RATE_LIMITED", "Too many attempts. Please try again later.");
  }
}

export function calendarUrls(url: string, slug: string) {
  const origin = new URL(url).origin;
  return { slug, shareUrl: `${origin}/c/${slug}`, manageUrl: `${origin}/manage/${slug}` };
}

export function recoveryUrl(url: string, slug: string, token: string) {
  const target = new URL("/recover", url);
  target.hash = new URLSearchParams({ slug, token }).toString();
  return target.toString();
}
