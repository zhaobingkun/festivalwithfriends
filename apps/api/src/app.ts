import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { siteDomains, sites } from "@festival/database/schema";
import type { TrustedSite } from "@festival/shared/routing";

export type ApiBindings = { DB: D1Database };

type ApiEnv = { Bindings: ApiBindings & { trustedSite: TrustedSite } };

export const api = new Hono<ApiEnv>();

api.use("*", async (context, next) => {
  context.header("Cache-Control", "private, no-store");
  await next();
});

api.get("/api/v1/_health", async (context) => {
  const { DB, trustedSite } = context.env;
  const [site] = await drizzle(DB)
    .select({ siteKey: sites.siteKey })
    .from(siteDomains)
    .innerJoin(sites, eq(sites.id, siteDomains.siteId))
    .where(and(
      eq(siteDomains.hostname, trustedSite.hostname),
      eq(sites.siteKey, trustedSite.siteKey),
      eq(sites.active, true),
    ))
    .limit(1);

  if (!site) return notFound(context);
  return context.json({ data: site });
});

function notFound(context: Context<ApiEnv>) {
  return apiError(context, 404, "NOT_FOUND", "The requested resource was not found.");
}

function apiError(context: Context<ApiEnv>, status: 404 | 503, code: string, message: string) {
  return context.json({ error: { code, message, requestId: crypto.randomUUID() } }, status);
}

api.notFound(notFound);
api.onError((_error, context) => (
  apiError(context, 503, "SERVICE_UNAVAILABLE", "Please try again shortly.")
));
