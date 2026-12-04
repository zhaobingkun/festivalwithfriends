import { Hono } from "hono";
import { getCatalog } from "../catalog";
import { notFound, type ApiEnv } from "../http";
import { getMonetization } from "../monetization";

import { publicVerification } from "../turnstile";

export const catalogRoutes = new Hono<ApiEnv>();

function featureItems(festival: Awaited<ReturnType<typeof getCatalog>>["festivals"][number],
  commercial: Awaited<ReturnType<typeof getMonetization>>) {
  const animations = new Set(Object.values(festival.config.giftCatalog ?? {}).map(({ animationKey }) => animationKey));
  const keys = [
    ...festival.config.themeKeys.map((id) => `theme.${id}`),
    ...festival.config.giftTypes.map((id) => `gift.${id}`),
    ...[...animations].map((key) => `animation.${key}`),
    "poster.download",
  ];
  return keys.map((key) => ({ key, ...commercial.checkFeature(key) }));
}

catalogRoutes.get("/festivals", async (context) => {
  const { id, siteKey } = context.get("site");
  const catalog = await getCatalog(context.env.DB, id, siteKey);
  return context.json({ data: { items: catalog.festivals.map((festival) => festival.public) } });
});

catalogRoutes.get("/themes", async (context) => {
  const { id, siteKey } = context.get("site");
  const catalog = await getCatalog(context.env.DB, id, siteKey);
  return context.json({ data: { items: catalog.themes.map((theme) => theme.public) } });
});

catalogRoutes.get("/site/config", async (context) => {
  const site = context.get("site");
  const [catalog, commercial] = await Promise.all([
    getCatalog(context.env.DB, site.id, site.siteKey),
    getMonetization(context.env, site.id),
  ]);
  const primary = catalog.festivals[0];
  const primaryCommercial = primary ? await getMonetization(context.env, site.id, primary.row.id) : undefined;
  const festivals = catalog.festivals.map((festival) => festival.public);
  return context.json({ data: {
    name: site.name,
    locale: site.locale,
    festivals,
    themes: catalog.themes.map((theme) => theme.public),
    limits: festivals[0]?.limits ?? null,
    monetizationMode: commercial.mode,
    features: primary && primaryCommercial ? featureItems(primary, primaryCommercial) : [],
    adsConfig: commercial.adsConfig,
    verification: publicVerification(context.env),
  } });
});

catalogRoutes.get("/features", async (context) => {
  const site = context.get("site");
  const festivalId = context.req.query("festivalId");
  const catalog = await getCatalog(context.env.DB, site.id, site.siteKey);
  const festival = festivalId ? catalog.festivals.find((item) => item.public.id === festivalId) : catalog.festivals[0];
  if (!festival) throw notFound();
  const commercial = await getMonetization(context.env, site.id, festival.row.id);
  return context.json({ data: {
    festivalId: festival.public.id,
    monetizationMode: commercial.mode,
    items: featureItems(festival, commercial),
  } });
});
