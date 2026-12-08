import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { siteConfig, festivalConfig, themeConfig } from "../packages/festival-config/src/index.ts";
import sites from "../configs/sites/development.json" with { type: "json" };
import newYear from "../configs/festivals/new-year-2027.json" with { type: "json" };
import valentine from "../configs/festivals/valentine-2027.json" with { type: "json" };
import midnight from "../configs/themes/midnight-gold.json" with { type: "json" };

import fireworks from "../configs/themes/fireworks-night.json" with { type: "json" };
import winter from "../configs/themes/winter-silver.json" with { type: "json" };
import aurora from "../configs/themes/aurora-frost.json" with { type: "json" };
import crimson from "../configs/themes/crimson-lantern.json" with { type: "json" };
import champagne from "../configs/themes/champagne-velvet.json" with { type: "json" };
import rose from "../configs/themes/rose-letter.json" with { type: "json" };
import giftCatalog from "../configs/gifts/new-year.json" with { type: "json" };

const { values } = parseArgs({ options: {
  validation: { type: "boolean" },
  free: { type: "boolean" },
  hostname: { type: "string" },
  "staging-hostname": { type: "string" },
  "contact-email": { type: "string" },
  "ga4-id": { type: "string" },
  "gtm-id": { type: "string" },
  "pvuv-site": { type: "string" },
  "gsc-verification": { type: "string" },
} });
const stagingHostname = (values.hostname ?? values["staging-hostname"])?.trim().toLowerCase();
const stagingSql = stagingHostname !== undefined;
if (stagingSql && (values.validation || !/\.[a-z][a-z0-9-]*$/.test(stagingHostname))) {
  throw new Error("Release SQL requires a DNS hostname and excludes validation fixtures.");
}
const siteSettings = {};
if (values["contact-email"] !== undefined) {
  const email = values["contact-email"].trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Provide a valid --contact-email address.");
  siteSettings.contactEmail = email;
}
if (values["ga4-id"] !== undefined) {
  const measurementId = values["ga4-id"].trim();
  if (!/^G-[A-Z0-9]{4,20}$/.test(measurementId)) throw new Error("Provide a valid --ga4-id (G-...).");
  siteSettings.analytics = { enabled: true, measurementId };
}
if (values["gtm-id"] !== undefined) {
  const containerId = values["gtm-id"].trim();
  if (!/^GTM-[A-Z0-9]{4,20}$/.test(containerId)) throw new Error("Provide a valid --gtm-id (GTM-...).");
  siteSettings.gtmContainerId = containerId;
}
if (values["pvuv-site"] !== undefined) {
  const siteId = values["pvuv-site"].trim();
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(siteId)) throw new Error("Provide a valid --pvuv-site ID.");
  siteSettings.pvuvSiteId = siteId;
}
if (values["gsc-verification"] !== undefined) {
  const verification = values["gsc-verification"].trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(verification)) throw new Error("Provide a valid --gsc-verification token.");
  siteSettings.googleSiteVerification = verification;
}
const siteConfigJson = JSON.stringify(siteSettings);

const configuredSites = stagingSql
  ? sites.filter(({ siteKey }) => siteKey === newYear.siteKey).map((site) => ({ ...site, hostnames: [stagingHostname] }))
  : sites;
const validSites = configuredSites.map((site) => siteConfig.parse(site));
const validThemes = [midnight, fireworks, winter, aurora, crimson, champagne, ...(values.validation ? [rose] : [])]
  .map((theme) => themeConfig.parse(theme));
const festivals = [newYear, ...(values.validation ? [valentine] : [])].map((item) => festivalConfig.parse({
  ...item, giftCatalog: Object.fromEntries(item.giftTypes.map((key) => [key, giftCatalog[key]])),
}));
for (const festival of festivals) {
  if (!validSites.some((site) => site.siteKey === festival.siteKey) ||
      !festival.themeKeys.every((key) => validThemes.some((theme) =>
        theme.siteKey === festival.siteKey && theme.themeKey === key))) {
    throw new Error("Local fixture site and theme references do not match.");
  }
}

const upsertSite = "INSERT INTO sites (id, site_key, name, locale, config_json) VALUES (?1, ?1, ?2, ?3, ?4) ON CONFLICT(site_key) DO NOTHING";
const insertDomain = "INSERT INTO site_domains (hostname, site_id, is_primary) VALUES (?1, ?2, ?3) ON CONFLICT(hostname) DO NOTHING";
const insertFestival = `
  INSERT INTO festivals (id, site_id, festival_key, year, version, start_date, end_date, unlock_mode, config_json)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
  ON CONFLICT(site_id, festival_key, year, version) DO NOTHING
`;
const insertTheme = `
  INSERT INTO themes (id, site_id, theme_key, config_json)
  VALUES (?1, ?2, ?3, ?4)
  ON CONFLICT(site_id, theme_key) ${stagingSql ? "DO NOTHING" : `DO UPDATE SET config_json = excluded.config_json
  WHERE themes.config_json <> excluded.config_json`}`;
const insertMode = `
  INSERT INTO monetization_configs (id, site_id, scope_key, mode, version, updated_at)
  VALUES (?1 || '/site', ?1, 'site', ?2, 1, unixepoch())
  ON CONFLICT(site_id, scope_key) DO NOTHING
`;
const insertAds = `
  INSERT INTO ad_configs (site_id, enabled, version) VALUES (?1, 0, 1)
  ON CONFLICT(site_id) DO NOTHING
`;

const statements = [
  ...validSites.flatMap(({ siteKey, name, locale, hostnames }) => [
    [upsertSite, siteKey, name, locale, siteConfigJson],
    [insertMode, siteKey, values.free ? "FREE" : "ADS_ONLY"],
    [insertAds, siteKey],
    ...hostnames.map((hostname, index) => [insertDomain, hostname, siteKey, Number(index === 0)]),
  ]),
  ...festivals.map((festival) => [
    insertFestival, `${festival.siteKey}/${festival.festivalKey}/${festival.year}/${festival.version}`,
    festival.siteKey, festival.festivalKey, festival.year, festival.version,
    festival.startDate, festival.endDate, festival.unlockMode, JSON.stringify(festival),
  ]),
  ...validThemes.map((theme) => [
    insertTheme, `${theme.siteKey}/${theme.themeKey}`, theme.siteKey, theme.themeKey, JSON.stringify(theme),
  ]),
];

if (stagingSql) {
  // Render only known SQL templates and quote each literal independently for the reviewable file.
  for (const [query, ...bindings] of statements) {
    const sql = query.trim().replace(/\?(\d+)/g, (_, index) => {
      const value = bindings[Number(index) - 1];
      if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
      if (Number.isSafeInteger(value)) return String(value);
      throw new Error("Unsupported SQL seed value.");
    });
    console.log(`${sql};`);
  }
} else {
  const { getPlatformProxy } = await import("wrangler");
  const platform = await getPlatformProxy({
    configPath: resolve("apps/api/wrangler.jsonc"),
    persist: { path: resolve(process.env.FESTIVAL_LOCAL_STATE_DIR ?? ".wrangler/state", "v3") },
    remoteBindings: false,
  });
  try {
    const { DB } = platform.env;
    await DB.batch(statements.map(([query, ...bindings]) => DB.prepare(query).bind(...bindings)));
    console.info("Local D1 fixtures are ready.");
  } finally {
    await platform.dispose();
  }
}
