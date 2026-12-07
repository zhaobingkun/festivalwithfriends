import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { adConfigs, featureConfigs, monetizationConfigs } from "@festival/database/schema";
import {
  adsPolicySchema, type AdsPolicy, checkFeatureAccess, featurePolicySchema, monetizationMode, resolveMonetization,
} from "@festival/monetization";
import type { ApiBindings } from "./http";
import { resolvePaymentRuntime } from "./local-payments";

async function readMonetization(env: ApiBindings, siteId: string, festivalId?: string) {
  const orm = drizzle(env.DB);
  const festivalScope = festivalId ? `festival:${festivalId}` : undefined;
  const scopes = festivalScope ? ["site", festivalScope] : ["site"];
  const [modes, features, [ads]] = await orm.batch([
    orm.select().from(monetizationConfigs).where(and(
      eq(monetizationConfigs.siteId, siteId), inArray(monetizationConfigs.scopeKey, scopes),
    )),
    orm.select().from(featureConfigs).where(and(
      eq(featureConfigs.siteId, siteId), inArray(featureConfigs.scopeKey, scopes),
    )),
    orm.select().from(adConfigs).where(eq(adConfigs.siteId, siteId)),
  ]);
  return { modes, features, ads, festivalScope };
}

function resolvePolicy(env: ApiBindings, { modes, features, ads }: Awaited<ReturnType<typeof readMonetization>>,
  festivalScope?: string) {
  const site = modes.find((row) => row.scopeKey === "site");
  const festival = modes.find((row) => row.scopeKey === festivalScope);
  const siteParsed = monetizationMode.safeParse(site?.active ? site.mode : undefined);
  const festivalParsed = monetizationMode.safeParse(festival?.active ? festival.mode : undefined);
  const invalidMode = !siteParsed.success || (festival?.active && !festivalParsed.success);
  const allowTestPayments = env.APP_ENV === "development" && env.ALLOW_TEST_PAYMENTS === true;
  const allowPayments = allowTestPayments || resolvePaymentRuntime(env).kind === "waffo";
  if (invalidMode) console.warn("Monetization configuration unavailable; using free mode.");

  const modesRequestPayments = [siteParsed.data, festivalParsed.data]
    .some((mode) => mode === "PAID_ONLY" || mode === "HYBRID");
  const useFreeMode = invalidMode || (modesRequestPayments && !allowPayments);
  const mode = resolveMonetization({
    siteMode: useFreeMode ? "FREE" : siteParsed.data,
    festivalMode: useFreeMode ? undefined : festivalParsed.data,
    allowAds: env.APP_ENV === "production" && env.ADS_APPROVED === true,
    allowTestPayments: allowPayments,
  });
  let adsPolicy: AdsPolicy | undefined;
  if (mode.adsEligible && ads?.enabled) {
    try {
      const parsed = adsPolicySchema.safeParse({
        enabled: ads.enabled,
        publisherId: ads.publisherId,
        slots: JSON.parse(ads.slotsJson),
        routeAllowlist: JSON.parse(ads.routeAllowlistJson),
      });
      if (parsed.success) adsPolicy = parsed.data;
      else console.warn("Advertising configuration unavailable; ads disabled.");
    } catch {
      console.warn("Advertising configuration unavailable; ads disabled.");
    }
  }

  const version = `${site?.version ?? 0}.${festival?.version ?? 0}`;
  function quoteFeature(featureKey: string) {
    const base = features.find((row) => row.active && row.scopeKey === "site" && row.featureKey === featureKey);
    const override = features.find((row) => row.active && row.scopeKey === festivalScope && row.featureKey === featureKey);
    const configured = override ?? base;
    const parsed = configured ? featurePolicySchema.safeParse(configured) : undefined;
    if (parsed && !parsed.success) console.warn("Invalid feature policy; using free pricing.");
    return {
      productKey: parsed?.data?.productKey,
      access: checkFeatureAccess({
        available: base?.enabled !== false && override?.enabled !== false,
        policy: parsed?.data,
        paymentsEligible: mode.paymentsEligible,
        configVersion: `${version}.${base?.version ?? 0}.${override?.version ?? 0}`,
      }),
    };
  }
  return {
    ...mode,
    adsConfig: { enabled: Boolean(adsPolicy && env.ADS_CMP_READY === true) },
    adsPolicy,
    quoteFeature,
    checkFeature(featureKey: string) {
      return quoteFeature(featureKey).access;
    },
  };
}

export async function getMonetization(env: ApiBindings, siteId: string, festivalId?: string) {
  const rows = await readMonetization(env, siteId, festivalId);
  return resolvePolicy(env, rows, rows.festivalScope);
}

export async function getCatalogMonetization(env: ApiBindings, siteId: string, primaryFestivalId?: string) {
  const rows = await readMonetization(env, siteId, primaryFestivalId);
  return {
    site: resolvePolicy(env, rows),
    primary: rows.festivalScope ? resolvePolicy(env, rows, rows.festivalScope) : undefined,
  };
}
