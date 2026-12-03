import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate, type Feature, type PublicCalendar } from "../../../../../lib/catalog";
import { getSiteConfig, siteApi } from "../../../../../lib/server-api";

export const metadata: Metadata = {
  title: "Preview a Calendar Gift",
  robots: { index: false, follow: true },
};

export default async function GiftPreview({ params }: { params: Promise<{ slug: string; slot: string }> }) {
  const { slug, slot: slotId } = await params;
  const [response, catalog] = await Promise.all([
    siteApi(`/api/v1/calendars/${encodeURIComponent(slug)}`),
    getSiteConfig(),
  ]);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("The calendar could not be loaded.");
  const { data: calendar }: { data: PublicCalendar } = await response.json();
  const slot = calendar.slots.find((item) => item.id === slotId);
  if (!slot) notFound();
  const festival = catalog.festivals.find((item) => calendar.festivalId === item.id);
  const features = festival && festival.id !== catalog.festivals[0]?.id
    ? await siteApi(`/api/v1/features?festivalId=${encodeURIComponent(festival.id)}`) : undefined;
  const available: Feature[] = features
    ? features.ok ? (await features.json()).data.items : []
    : catalog.features;
  const accepting = !calendar.closed && calendar.status === "active";
  const art = Object.entries(festival?.giftCatalog ?? {}).filter(([id]) =>
    available.some((feature) => feature.key === `gift.${id}` && feature.allowed));

  return <main className="shell interior" id="main-content">
    <div className="interior-heading">
      <Link className="text-link" href={`/c/${slug}`}>← Back to calendar</Link>
      <h1>Gift preview for {formatDate(slot.localDate)}</h1>
      <p>{slot.filled ? "This day already has a wish." : !accepting
        ? "This calendar is closed to new wishes."
        : "Preview the gift wrapping for this day. Sending wishes opens in a later update."}</p>
    </div>
    {!slot.filled && accepting && art.length > 0 &&
      <ul className="gift-gallery">
        {art.map(([id, item]) => <li key={id}><Image src={item.image} alt="" width={84} height={84} /><strong>{item.name}</strong></li>)}
      </ul>}
  </main>;
}
