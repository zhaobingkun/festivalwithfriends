import seasonalContent from "../../../../configs/content/festivals.en.json";
import { notFound } from "next/navigation";
import { PublicServices } from "../../components/public-services";
import { ReadingPage } from "../../components/reading-page";
import { formatDate } from "../../lib/catalog";
import { publicMetadata } from "../../lib/publication";
import { getSiteConfig } from "../../lib/server-api";

const key = "new-year";
const { landing } = seasonalContent[key];

async function festivalForPage() {
  const site = await getSiteConfig();
  const festival = site.festivals.find((item) => item.key === key);
  if (!festival) notFound();
  return festival;
}

export async function generateMetadata() {
  await festivalForPage();
  return publicMetadata(landing.path, landing.title, landing.description);
}

export default async function CountdownGuide() {
  const festival = await festivalForPage();
  return <ReadingPage path={landing.path} title={landing.title} lead={landing.lead}>
    <section className="public-notice">
      <h2>{festival.name} {festival.year} calendar dates</h2>
      <p>{formatDate(festival.startDate)} to {formatDate(festival.endDate)}. Wishes open at midnight in the time zone selected when you create the calendar.</p>
    </section>
    {landing.sections.map(({ heading, text }) => <section key={heading}><h2>{heading}</h2><p>{text}</p></section>)}
    <PublicServices path={landing.path} />
    <nav className="reading-links" aria-label="New Year calendar links">
      <a className="button button-primary" href={`/create?festival=${festival.id}`}>Create a New Year calendar</a>
      <a className="text-link" href={`/${festival.key}`}>See this year’s calendar</a>
      <a className="text-link" href="/faq">Read the FAQ</a>
    </nav>
  </ReadingPage>;
}
