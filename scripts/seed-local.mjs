import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { getPlatformProxy } from "wrangler";
import { siteConfig, festivalConfig, themeConfig } from "../packages/festival-config/src/index.ts";
import sites from "../configs/sites/development.json" with { type: "json" };
import newYear from "../configs/festivals/new-year-2027.json" with { type: "json" };
import valentine from "../configs/festivals/valentine-2027.json" with { type: "json" };
import midnight from "../configs/themes/midnight-gold.json" with { type: "json" };

import fireworks from "../configs/themes/fireworks-night.json" with { type: "json" };
import winter from "../configs/themes/winter-silver.json" with { type: "json" };
import rose from "../configs/themes/rose-letter.json" with { type: "json" };
import giftCatalog from "../configs/gifts/new-year.json" with { type: "json" };

const { values } = parseArgs({ options: { validation: { type: "boolean" } } });
const validSites = sites.map((site) => siteConfig.parse(site));
const validThemes = [midnight, fireworks, winter, ...(values.validation ? [rose] : [])].map((theme) => themeConfig.parse(theme));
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

const platform = await getPlatformProxy({
  configPath: resolve("apps/api/wrangler.jsonc"),
  persist: { path: resolve(process.env.FESTIVAL_LOCAL_STATE_DIR ?? ".wrangler/state", "v3") },
  remoteBindings: false,
});

try {
  const { DB } = platform.env;
  const upsertSite = DB.prepare(
    "INSERT INTO sites (id, site_key, name, locale) VALUES (?1, ?1, ?2, ?3) ON CONFLICT(site_key) DO NOTHING",
  );
  const insertDomain = DB.prepare(
    "INSERT INTO site_domains (hostname, site_id, is_primary) VALUES (?, ?, ?) ON CONFLICT(hostname) DO NOTHING",
  );
  const insertFestival = DB.prepare(`
    INSERT INTO festivals (id, site_id, festival_key, year, version, start_date, end_date, unlock_mode, config_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(site_id, festival_key, year, version) DO NOTHING
  `);
  const insertTheme = DB.prepare(`
    INSERT INTO themes (id, site_id, theme_key, config_json)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(site_id, theme_key) DO UPDATE SET config_json = excluded.config_json
    WHERE themes.config_json <> excluded.config_json
  `);

  const insertMode = DB.prepare(`
    INSERT INTO monetization_configs (id, site_id, scope_key, mode, version, updated_at)
    VALUES (?1 || '/site', ?1, 'site', 'ADS_ONLY', 1, unixepoch())
    ON CONFLICT(site_id, scope_key) DO NOTHING
  `);
  const insertAds = DB.prepare(`
    INSERT INTO ad_configs (site_id, enabled, version) VALUES (?, 0, 1)
    ON CONFLICT(site_id) DO NOTHING
  `);

  await DB.batch([
    ...validSites.flatMap(({ siteKey, name, locale, hostnames }) => [
      upsertSite.bind(siteKey, name, locale),
      insertMode.bind(siteKey),
      insertAds.bind(siteKey),
      ...hostnames.map((hostname, index) => insertDomain.bind(hostname, siteKey, index === 0 ? 1 : 0)),
    ]),
    ...festivals.map((festival) => insertFestival.bind(
      `${festival.siteKey}/${festival.festivalKey}/${festival.year}/${festival.version}`,
      festival.siteKey, festival.festivalKey, festival.year, festival.version,
      festival.startDate, festival.endDate, festival.unlockMode, JSON.stringify(festival),
    )),
    ...validThemes.map((theme) => insertTheme.bind(
      `${theme.siteKey}/${theme.themeKey}`, theme.siteKey, theme.themeKey, JSON.stringify(theme),
    )),
  ]);
  console.info("Local D1 fixtures are ready.");
} finally {
  await platform.dispose();
}
