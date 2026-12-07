import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { siteDomains, sites } from "@festival/database/schema";
import { protectedHeaders } from "../../../packages/shared/src/response-security";
import { acceptsWrite, isLocalPaymentWebhook, isPaymentWebhookPath } from "@festival/shared/routing";
import { ApiError, apiError, notFound, type ApiEnv } from "./http";
import { localPaymentSecret, resolvePaymentRuntime } from "./local-payments";
import { authRoutes } from "./routes/auth";
import { calendarRoutes } from "./routes/calendars";
import { catalogRoutes } from "./routes/catalog";
import { eventRoutes } from "./routes/events";
import { giftRoutes } from "./routes/gifts";
import { localPaymentRoutes } from "./routes/local-payments";
import { managementRoutes } from "./routes/management";
import { publicationRoutes } from "./routes/publication";
import { reportRoutes } from "./routes/reports";

export const api = new Hono<ApiEnv>();

api.use("*", async (context, next) => {
  context.set("requestId", crypto.randomUUID());
  context.set("startedAt", Date.now());
  for (const [key, value] of Object.entries(protectedHeaders)) context.header(key, value);
  context.header("X-Request-Id", context.get("requestId"));
  context.header("Vary", "Origin, Sec-Fetch-Site");
  const signedLocalWebhook = isLocalPaymentWebhook(context.req.raw, context.env.APP_ENV) && localPaymentSecret(context.env);
  const signedWaffoWebhook = isPaymentWebhookPath(context.req.raw) && resolvePaymentRuntime(context.env).kind === "waffo";
  if (!signedLocalWebhook && !signedWaffoWebhook && !acceptsWrite(context.req.raw)) {
    throw new ApiError(403, "FORBIDDEN", "This request must originate from the current site.");
  }
  const { DB, trustedSite } = context.env;
  const [site] = await drizzle(DB)
    .select({ site: sites })
    .from(siteDomains)
    .innerJoin(sites, eq(sites.id, siteDomains.siteId))
    .where(and(
      eq(siteDomains.hostname, trustedSite.hostname),
      eq(sites.siteKey, trustedSite.siteKey),
      eq(sites.active, true),
    )).limit(1);
  if (!site) throw notFound();

  context.set("site", site.site);
  await next();
});

api.use("/api/v1/*", bodyLimit({
  maxSize: 16_384,
  onError: (context) => apiError(context, new ApiError(413, "INVALID_INPUT", "This request is too large.")),
}));

api.get("/api/v1/_health", (context) => context.json({ data: { siteKey: context.get("site").siteKey } }));
api.route("/api/v1", catalogRoutes);
api.route("/api/v1", calendarRoutes);
api.route("/api/v1", authRoutes);
api.route("/api/v1", giftRoutes);
api.route("/api/v1", managementRoutes);
api.route("/api/v1", reportRoutes);
api.route("/api/v1", eventRoutes);
api.route("/api/v1", publicationRoutes);
api.route("/api/v1", localPaymentRoutes);

api.notFound((context) => apiError(context, notFound()));
api.onError((error, context) => {
  const response = error instanceof ApiError ? error : new ApiError(503, "SERVICE_UNAVAILABLE", "Please try again shortly.");
  if (response.status >= 500) console.warn(JSON.stringify({
    requestId: context.get("requestId"), status: response.status, elapsedMs: Date.now() - context.get("startedAt"),
  }));
  return apiError(context, response);
});
