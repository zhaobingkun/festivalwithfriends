import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyField } from "../../../components/copy-field";
import { formatDate, type OwnerCalendar } from "../../../lib/catalog";
import { siteApi } from "../../../lib/server-api";
import { OwnerEditor } from "./owner-editor";
import { OwnerGifts } from "./owner-gifts";
import { RotationForm } from "./rotation-form";

export const metadata: Metadata = { title: "Manage Your Calendar", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ManagePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const response = await siteApi(`/api/v1/manage/${encodeURIComponent(slug)}`, undefined, { cookies: true });
  if (response.status === 404) notFound();
  if (response.status === 401) return <main className="shell interior" id="main-content">
    <div className="interior-heading"><h1>Open your calendar</h1><p>Use your private recovery link to manage this calendar.</p></div>
    <Link className="button button-primary" href="/recover">Recover calendar</Link>
  </main>;
  if (!response.ok) throw new Error("The calendar could not be loaded.");
  const { data: { calendar, slots, themes } }: { data: OwnerCalendar } = await response.json();

  const origin = (await headers()).get("x-festival-origin");

  return <main id="main-content" className="shell interior shared-calendar">
    <div className="interior-heading">
      <p className="overline">Your management view</p>
      <h1>{calendar.title}</h1>
      <p>{formatDate(calendar.dates.startDate)} – {formatDate(calendar.dates.endDate)} · {calendar.timezone.replaceAll("_", " ")}</p>
      {calendar.description && <p className="private-description">{calendar.description}</p>}
    </div>
    <div className="owner-layout">
      <OwnerGifts slug={calendar.slug} slots={slots} />
      <OwnerEditor calendar={calendar} themes={themes} />
    </div>
    {origin && <CopyField label="Public calendar link" value={`${origin}/c/${calendar.slug}`} />}
    <div className="shared-footer"><Link className="button button-secondary" href={`/c/${calendar.slug}`}>Open public calendar</Link></div>
    <RotationForm slug={calendar.slug} />
  </main>;
}
