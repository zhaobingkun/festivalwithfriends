import type { MetadataRoute } from "next";
import { getPublication } from "../lib/publication";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const { origin } = await getPublication();
  return { rules: { userAgent: "*", allow: "/" }, sitemap: origin ? `${origin}/sitemap.xml` : undefined };
}
