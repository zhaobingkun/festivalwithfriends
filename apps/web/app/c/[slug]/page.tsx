import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarBoard } from "../../../components/calendar-board";
import { ReportForm } from "../../../components/report-form";
import { formatDate, type PublicCalendar } from "../../../lib/catalog";
import { siteApi } from "../../../lib/server-api";

export const metadata: Metadata = {
  title: "Shared Countdown Calendar",
  description: "See which days are available in this shared countdown.",
  robots: { index: false, follow: true },
};

export default async function SharedCalendarPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const response = await siteApi(`/api/v1/calendars/${encodeURIComponent(slug)}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("The calendar could not be loaded.");
  const { data: calendar }: { data: PublicCalendar } = await response.json();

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
    <ReportForm slug={calendar.slug} />
    <div className="shared-footer"><Link className="button button-primary" href="/create">Create your own calendar <span aria-hidden="true">↗</span></Link></div>
  </main>;
}
