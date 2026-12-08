import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { festivals, themes } from "@festival/database/schema";
import { festivalConfig, themeConfig } from "@festival/festival-config";
import type { z } from "zod";

export function parseConfig<T extends z.ZodType>(value: string, schema: T): z.output<T> | undefined {
  try {
    const parsed = schema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export async function getCatalog(db: D1Database, siteId: string, siteKey: string) {
  const orm = drizzle(db);
  const [festivalRows, themeRows] = await orm.batch([
    orm.select().from(festivals).where(eq(festivals.siteId, siteId))
      .orderBy(festivals.festivalKey, desc(festivals.year), desc(festivals.version)),
    orm.select().from(themes).where(eq(themes.siteId, siteId)).orderBy(themes.themeKey),
  ]);
  const availableThemes = themeRows.flatMap((row) => {
    const config = parseConfig(row.configJson, themeConfig);
    return config?.siteKey === siteKey && config.themeKey === row.themeKey
      ? [{ row, public: {
        id: config.themeKey, name: config.name, description: config.description, colors: config.colors,
        ...(config.style && { style: config.style }),
      } }]
      : [];
  });
  const themeKeys = new Set(availableThemes.map(({ public: theme }) => theme.id));
  const seen = new Set<string>();
  const availableFestivals = festivalRows.flatMap((row) => {
    const id = `${row.festivalKey}-${row.year}`;
    if (seen.has(id)) return [];
    seen.add(id);

    const config = parseConfig(row.configJson, festivalConfig);
    if (!config || config.siteKey !== siteKey || config.festivalKey !== row.festivalKey ||
      config.year !== row.year || config.version !== row.version || config.startDate !== row.startDate ||
      config.endDate !== row.endDate || config.unlockMode !== row.unlockMode ||
      config.themeKeys.some((themeKey) => !themeKeys.has(themeKey))) {
      return [];
    }

    return [{
      row,
      config,
      public: {
        id,
        key: config.festivalKey,
        name: config.name ?? config.festivalKey.replaceAll("-", " "),
        year: config.year,
        startDate: config.startDate,
        endDate: config.endDate,
        unlockMode: config.unlockMode,
        themeKeys: config.themeKeys,
        defaultThemeId: config.theme,
        giftTypes: config.giftTypes,
        giftCatalog: config.giftCatalog ?? {},
        limits: {
          maxGiftsPerVisitor: config.maxGiftsPerVisitor,
          maxMessageLength: config.maxMessageLength,
        },
      },
    }];
  });
  return { festivals: availableFestivals, themes: availableThemes };
}

export async function getStoredTheme(db: D1Database, siteId: string, themeId: string) {
  const [row] = await drizzle(db).select({ configJson: themes.configJson }).from(themes)
    .where(and(eq(themes.siteId, siteId), eq(themes.id, themeId))).limit(1);
  return storedThemePresentation(row?.configJson);
}

export function storedThemePresentation(configJson: string | null | undefined) {
  const config = configJson ? parseConfig(configJson, themeConfig) : undefined;
  return config && {
    id: config.themeKey, name: config.name, description: config.description, colors: config.colors,
    ...(config.style && { style: config.style }),
  };
}
