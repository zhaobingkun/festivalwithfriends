import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CalendarBoard } from "../../../components/calendar-board";
import { ShareTools } from "../../../components/share-tools";
import { ReportForm } from "../../../components/report-form";
import { formatDate, type PublicCalendar } from "../../../lib/catalog";
import { siteApi } from "../../../lib/server-api";

export async function generateMetadata(): Promise<Metadata> {
  const origin = (await headers()).get("x-festival-origin");
  const title = "Shared Countdown Calendar";
  const description = "Choose a day and leave a wish for a friend.";
  const images = origin ? [new URL("/art/social-card.jpg", origin).href] : undefined;
  return {
    title, description, robots: { index: false, follow: true },
    openGraph: { type: "website", siteName: "Festival With Friends", title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function SharedCalendarPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const response = await siteApi(`/api/v1/calendars/${encodeURIComponent(slug)}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("The calendar could not be loaded.");
  const { data: calendar }: { data: PublicCalendar } = await response.json();

  const origin = (await headers()).get("x-festival-origin");

  return <main id="main-content" className="shell interior shared-calendar">
    <div className="interior-heading">
      <p className="overline">{calendar.nickname}&apos;s countdown</p>
      <h1>{calendar.title}</h1>
      <p>{formatDate(calendar.dates.startDate)} – {formatDate(calendar.dates.endDate)}</p>
    </div>
    {calendar.closed && <p className="public-notice">This celebration has ended.</p>}
    {!calendar.closed && calendar.status === "paused" && <p className="public-notice">New wishes are paused for this calendar.</p>}
    <CalendarBoard title={calendar.theme?.name ?? "Shared calendar"} subtitle="Calendar days"
      slots={calendar.slots} theme={calendar.theme} variant="public" publicSlug={!calendar.closed && calendar.status === "active" ? calendar.slug : undefined} />
    {origin && <ShareTools slug={calendar.slug} url={`${origin}/c/${calendar.slug}`} countView />}
    <ReportForm slug={calendar.slug} />
    <div className="shared-footer"><a className="button button-primary" href="/create">Create your own calendar <span aria-hidden="true">↗</span></a></div>
  </main>;
}
