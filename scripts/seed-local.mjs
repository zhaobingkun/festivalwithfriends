import { resolve } from "node:path";
import { getPlatformProxy } from "wrangler";
import sites from "../configs/sites/development.json" with { type: "json" };
import festival from "../configs/festivals/new-year-2027.json" with { type: "json" };
import theme from "../configs/themes/midnight-gold.json" with { type: "json" };

const platform = await getPlatformProxy({
  configPath: resolve("apps/api/wrangler.jsonc"),
  persist: { path: resolve(".wrangler/state/v3") },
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
    ON CONFLICT(site_id, theme_key) DO NOTHING
  `);

  await DB.batch([
    ...sites.flatMap(({ siteKey, name, locale, hostnames }) => [
      upsertSite.bind(siteKey, name, locale),
      ...hostnames.map((hostname, index) => insertDomain.bind(hostname, siteKey, index === 0 ? 1 : 0)),
    ]),
    insertFestival.bind(
      `${festival.siteKey}/${festival.festivalKey}/${festival.year}/${festival.version}`,
      festival.siteKey, festival.festivalKey, festival.year, festival.version,
      festival.startDate, festival.endDate, festival.unlockMode, JSON.stringify(festival),
    ),
    insertTheme.bind(`${theme.siteKey}/${theme.themeKey}`, theme.siteKey, theme.themeKey, JSON.stringify(theme)),
  ]);
  console.info("Local D1 fixtures are ready.");
} finally {
  await platform.dispose();
}
