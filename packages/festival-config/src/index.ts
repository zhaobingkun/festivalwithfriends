import { z } from "zod";
import { dateCount } from "@festival/calendar-engine";

export const configKey = z.string().min(1).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const hostname = z.hostname().or(z.literal("localhost")).or(z.literal("127.0.0.1"));

export const siteConfig = z.object({
  siteKey: configKey,
  name: z.string().min(1).max(120),
  locale: z.literal("en"),
  hostnames: z.array(hostname).min(1),
});

export const giftPresentation = z.object({
  name: z.string().min(1).max(80),
  image: z.string().regex(/^\/gifts\/[a-z0-9-]+\.webp$/),
  animationKey: configKey,
});

export const festivalConfig = z.object({
  siteKey: configKey,
  festivalKey: configKey,
  name: z.string().min(1).max(80).optional(),
  year: z.number().int().min(1).max(9999),
  version: z.number().int().positive(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  unlockMode: z.enum(["daily", "festival_day"]),
  theme: configKey,
  themeKeys: z.array(configKey).min(1).max(50).optional(),
  giftTypes: z.array(configKey).min(1).max(50),
  giftCatalog: z.record(configKey, giftPresentation).optional(),
  maxGiftsPerVisitor: z.number().int().positive(),
  maxMessageLength: z.number().int().min(1).max(500),
}).refine(({ startDate, endDate }) => {
  try {
    const days = dateCount(startDate, endDate);
    return days >= 1 && days <= 31;
  } catch {
    return false;
  }
}, { path: ["endDate"], message: "A festival must span 1–31 days." })
  .refine(({ theme, themeKeys }) => !themeKeys || themeKeys.includes(theme),
    { path: ["theme"], message: "The default theme must appear in the allowed list." })
  .refine(({ themeKeys, giftTypes }) =>
    (!themeKeys || new Set(themeKeys).size === themeKeys.length) && new Set(giftTypes).size === giftTypes.length,
  { message: "Theme keys and gift types must be unique." })
  .refine(({ giftCatalog, giftTypes }) => !giftCatalog ||
    (Object.keys(giftCatalog).length === giftTypes.length && giftTypes.every((key) => Object.hasOwn(giftCatalog, key))),
  { path: ["giftCatalog"], message: "The artwork catalog must match the allowed wrapping keys." })
  .transform((festival) => ({ ...festival, themeKeys: festival.themeKeys ?? [festival.theme] }));

export const themeStyle = z.enum(["classic", "aurora", "lantern", "velvet"]);

export const themeConfig = z.object({
  siteKey: configKey,
  themeKey: configKey,
  name: z.string().min(1).max(80),
  description: z.string().max(160).optional(),
  style: themeStyle.optional(),
  colors: z.object({
    background: z.string().regex(/^#[0-9a-f]{6}$/i),
    accent: z.string().regex(/^#[0-9a-f]{6}$/i),
    text: z.string().regex(/^#[0-9a-f]{6}$/i),
  }),
});

export type FestivalConfig = z.output<typeof festivalConfig>;
