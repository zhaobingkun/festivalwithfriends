import type { MetadataRoute } from "next";
import { contentPaths, festivalEntrances, getPublication, seasonCopy } from "../lib/publication";
import { getSiteConfig } from "../lib/server-api";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ origin, contactEmail }, { festivals }] = await Promise.all([getPublication(), getSiteConfig()]);
  if (!origin) return [];
  const publicPages = [...contentPaths.filter((path) => path !== "/contact" || Boolean(contactEmail))];
  const calendarPages = festivalEntrances(festivals).flatMap(({ key }) => {
    const copy = seasonCopy(key);
    return copy ? [`/${key}`, copy.landing.path] : [];
  });
  return [...new Set([...publicPages, ...calendarPages])].map((path) => ({ url: new URL(path, origin).href }));
}
