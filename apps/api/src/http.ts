import type { Context } from "hono";
import type { sites } from "@festival/database/schema";
import type { TrustedSite } from "@festival/shared/routing";
import type { z } from "zod";

export type ApiBindings = {
  DB: D1Database;
  APP_ENV: string;
  RATE_LIMIT_HMAC_KEY?: string;
  ALLOW_TEST_PAYMENTS?: boolean;
  LOCAL_PAYMENT_WEBHOOK_SECRET?: string;
  PAYMENTS_ENABLED?: boolean;
  WAFFO_MODE?: "test" | "live";
  WAFFO_STORE_SLUG?: string;
  WAFFO_STORE_ID?: string;
  WAFFO_MERCHANT_ID?: string;
  WAFFO_MERCHANT_PRIVATE_KEY?: string;
  WAFFO_WEBHOOK_PUBLIC_KEY?: string;
  WAFFO_API_ORIGIN?: string;
  ADS_APPROVED?: boolean;
  ADS_CMP_READY?: boolean;
  GA4_APPROVED?: boolean;
  TURNSTILE_ENABLED?: boolean;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  CLEANUP_MODE?: string;
  CLEANUP_RETENTION_DAYS?: number | string;
};

export type ApiEnv = {
  Bindings: ApiBindings & { trustedSite: TrustedSite };
  Variables: { site: typeof sites.$inferSelect; requestId: string; startedAt: number };
};

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 410 | 413 | 429 | 503;

export class ApiError extends Error {
  constructor(public readonly status: ErrorStatus, public readonly code: string, message: string) {
    super(message);
  }
}

export const notFound = () => new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
export const invalidInput = () => new ApiError(400, "INVALID_INPUT", "Check the submitted fields and try again.");

export function apiError(context: Context<ApiEnv>, error: ApiError) {
  return context.json({
    error: { code: error.code, message: error.message, requestId: context.get("requestId") },
  }, error.status);
}

export async function readJson<T extends z.ZodType>(context: Context<ApiEnv>, schema: T): Promise<z.output<T>> {
  const contentType = context.req.header("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") throw invalidInput();
  const input: unknown = await context.req.json().catch(() => undefined);
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw invalidInput();
  return parsed.data;
}
