import { Hono, type Context } from "hono";
import { z } from "zod";
import seasonalContent from "../../../../configs/content/festivals.en.json";
import { getCatalog, parseConfig } from "../catalog";
import { getMonetization } from "../monetization";
import { notFound, type ApiEnv } from "../http";

const webSettings = z.object({
  contactEmail: z.email().optional(),
  googleSiteVerification: z.string().regex(/^[a-zA-Z0-9_-]{8,128}$/).optional(),
  gtmContainerId: z.string().regex(/^GTM-[A-Z0-9]{4,20}$/).optional(),
  pvuvSiteId: z.string().regex(/^[a-zA-Z0-9_-]{4,64}$/).optional(),
  analytics: z.object({
    enabled: z.boolean(),
    measurementId: z.string().regex(/^G-[A-Z0-9]{4,20}$/),
  }).optional(),
});

export const publicationRoutes = new Hono<ApiEnv>();

publicationRoutes.get("/site/publication", async (context) => {
  const { DB, APP_ENV, GA4_APPROVED } = context.env;
  const site = context.get("site");
  const hostname = await DB.prepare("SELECT hostname FROM site_domains WHERE site_id = ? AND is_primary = 1")
    .bind(site.id).first<string>("hostname");
  const origin = hostname && /^[a-zA-Z0-9.-]+$/.test(hostname) ? new URL(`https://${hostname}`).origin : null;
  const settings = parseConfig(site.configJson, webSettings);
  const production = APP_ENV === "production" && Boolean(origin);
  return context.json({ data: {
    name: site.name,
    locale: site.locale,
    origin,
    index: production,
    contactEmail: settings?.contactEmail,
    googleSiteVerification: production ? settings?.googleSiteVerification : undefined,
    gtmContainerId: production && GA4_APPROVED === true ? settings?.gtmContainerId : undefined,
    pvuvSiteId: production && GA4_APPROVED === true ? settings?.pvuvSiteId : undefined,
    measurementId: production && GA4_APPROVED === true && settings?.analytics?.enabled
      ? settings.analytics.measurementId : undefined,
  } });
});

async function advertising(context: Context<ApiEnv>, path?: string) {
  const env = context.env;
  if (env.APP_ENV !== "production" || env.ADS_APPROVED !== true) return;
  const site = context.get("site");
  if (!path) return (await getMonetization(env, site.id)).adsPolicy;
  if (env.ADS_CMP_READY !== true) return;
  const catalog = await getCatalog(env.DB, site.id, site.siteKey);
  const festival = catalog.festivals.find(({ row }) =>
    path === `/${row.festivalKey}` || (Object.hasOwn(seasonalContent, row.festivalKey) &&
      path === seasonalContent[row.festivalKey as keyof typeof seasonalContent].landing.path));
  if (!festival && !["/", "/how-it-works"].includes(path)) return;
  const { adsPolicy } = await getMonetization(env, site.id, festival?.row.id);
  return adsPolicy?.routeAllowlist.includes(path) ? adsPolicy : undefined;
}

publicationRoutes.get("/site/advertising", async (context) => {
  const path = context.req.query("path");
  if (!path) throw notFound();
  const ads = await advertising(context, path);
  return context.json({ data: ads?.publisherId ? { publisherId: ads.publisherId, slot: ads.slots[0] } : null });
});

publicationRoutes.get("/site/ads.txt", async (context) => {
  const ads = await advertising(context);
  if (!ads?.publisherId) throw notFound();
  return context.text(`google.com, ${ads.publisherId.slice(3)}, DIRECT, f08c47fec0942fa0\n`);
});
