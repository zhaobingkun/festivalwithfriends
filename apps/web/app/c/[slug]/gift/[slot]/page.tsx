import type { Metadata } from "next";
import { notFound } from "next/navigation";
import templates from "../../../../../../../configs/gifts/wishes.en.json";
import { formatDate, type GiftOptions, type PublicCalendar } from "../../../../../lib/catalog";
import { siteApi } from "../../../../../lib/server-api";
import { GiftForm } from "./gift-form";

export const metadata: Metadata = {
  title: "Send a Calendar Wish",
  robots: { index: false, follow: true },
};

export default async function GiftPage({ params }: { params: Promise<{ slug: string; slot: string }> }) {
  const { slug, slot: slotId } = await params;
  const path = `/api/v1/calendars/${encodeURIComponent(slug)}`;
  const response = await siteApi(path);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("The calendar could not be loaded.");
  const { data: calendar }: { data: PublicCalendar } = await response.json();
  const slot = calendar.slots.find((item) => item.id === slotId);
  if (!slot) notFound();

  const unavailable = slot.filled ? "This day already has a wish. Try another day."
    : calendar.closed ? "This celebration has ended."
    : calendar.status !== "active" ? "New wishes are paused for this calendar." : undefined;
  let options: GiftOptions = { allowAnonymous: false, maxMessageLength: 0, items: [] };
  if (!unavailable) {
    const available = await siteApi(`${path}/gift-options`);
    if (!available.ok) throw new Error("Gift wrapping could not be loaded.");
    const { data }: { data: GiftOptions } = await available.json();
    options = data;
  }

  return <main className="shell interior" id="main-content">
    <GiftForm slug={slug} slotId={slotId} date={formatDate(slot.localDate)} nickname={calendar.nickname}
      requestSeed={crypto.randomUUID()} options={options}
      unavailable={unavailable ?? (options.items.length === 0 ? "Gift wrapping is unavailable." : undefined)}
      templates={templates.filter((item) => Array.from(item.text).length <= options.maxMessageLength)} />
  </main>;
}
