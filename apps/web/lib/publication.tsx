import type { Metadata } from "next";
import { headers } from "next/headers";
import { cache } from "react";
import seasonalContent from "../../../configs/content/festivals.en.json";
import type { Festival } from "./catalog";
import { siteApi } from "./server-api";

type Publication = {
  name: string;
  locale: string;
  origin: string | null;
  index: boolean;
  contactEmail?: string;
  googleSiteVerification?: string;
  gtmContainerId?: string;
  pvuvSiteId?: string;
  measurementId?: string;
};

export const getPublication = cache(async (): Promise<Publication> => {
  const response = await siteApi("/api/v1/site/publication");
  if (!response.ok) throw new Error("Site publication settings are unavailable.");
  const { data } = await response.json();
  return data;
});

export const contentPaths = ["/", "/themes", "/how-it-works", "/faq", "/about", "/contact", "/privacy", "/terms"] as const;

export function seasonCopy(key: string) {
  return Object.hasOwn(seasonalContent, key) ? seasonalContent[key as keyof typeof seasonalContent] : undefined;
}

export function festivalEntrances(festivals: Festival[]) {
  const seen = new Set<string>([...contentPaths, "/create", "/api", "/c", "/manage", "/recover", "/error", "/success", "/auth",
    ...Object.values(seasonalContent).map(({ landing }) => landing.path)]);
  return festivals.filter(({ key }) => {
    const path = `/${key}`;
    if (seen.has(path)) return false;
    seen.add(path);
    return true;
  });
}

export async function publicMetadata(path: string, title: string, description: string, publish = true): Promise<Metadata> {
  const site = await getPublication();
  const url = site.origin ? new URL(path, site.origin).href : undefined;
  const image = site.origin ? new URL("/art/social-card.jpg", site.origin).href : undefined;
  return {
    title,
    description,
    alternates: url ? { canonical: url } : undefined,
    robots: { index: publish && site.index, follow: true },
    openGraph: {
      type: "website", title, description, url, siteName: site.name, locale: site.locale,
      images: image ? [{ url: image, width: 1200, height: 630, alt: "Festival With Friends countdown invitation" }] : undefined,
    },
    twitter: { card: "summary_large_image", title, description, images: image ? [image] : undefined },
    verification: path === "/" && site.googleSiteVerification ? { google: site.googleSiteVerification } : undefined,
    referrer: "no-referrer",
  };
}

export async function JsonLd({ value }: { value: object }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replaceAll("<", "\\u003c") }} />;
}
