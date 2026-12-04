import type { Metadata } from "next";
import { getSiteConfig, siteApi } from "../../lib/server-api";
import type { Feature } from "../../lib/catalog";
import { CreateForm } from "./create-form";

export const metadata: Metadata = {
  title: "Create a Countdown Calendar",
  description: "Choose a festival, time zone, and theme for a calendar to share with friends.",
};

export default async function CreatePage({ searchParams }: {
  searchParams: Promise<{ festival?: string; theme?: string; from?: string }>;
}) {
  const [catalog, query] = await Promise.all([getSiteConfig(), searchParams]);
  const festivals = await Promise.all(catalog.festivals.map(async (festival, index) => {
    let features = catalog.features;
    if (index > 0) {
      const response = await siteApi(`/api/v1/features?festivalId=${encodeURIComponent(festival.id)}`);
      const reply: { data?: { items: Feature[] } } = response.ok ? await response.json() : {};
      features = reply.data?.items ?? [];
    }
    const available = new Set(features.filter((feature) => feature.allowed).map((item) => item.key));
    return { ...festival, allowedThemeKeys: festival.themeKeys.filter((key) => available.has(`theme.${key}`)) };
  }));
  const festival = festivals.find((item) => item.id === query.festival) ?? festivals[0];
  const themeId = query.theme && festival?.allowedThemeKeys.includes(query.theme) ? query.theme : festival?.defaultThemeId;

  return <main className="shell interior" id="main-content">
    {festival && themeId
      ? <CreateForm festivals={festivals} themes={catalog.themes} festivalId={festival.id} themeId={themeId} requestSeed={crypto.randomUUID()} fromGift={query.from === "gift"} verification={catalog.verification} />
      : <section className="interior-heading"><h1>Create your calendar</h1><p>No festival is available right now.</p></section>}
  </main>;
}
