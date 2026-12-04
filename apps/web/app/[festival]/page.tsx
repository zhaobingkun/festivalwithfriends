import { notFound } from "next/navigation";
import { CalendarBoard } from "../../components/calendar-board";
import { PublicServices } from "../../components/public-services";
import { formatDate, sampleSlots } from "../../lib/catalog";
import { festivalEntrances, publicMetadata, seasonCopy } from "../../lib/publication";
import { getSiteConfig } from "../../lib/server-api";

type Props = { params: Promise<{ festival: string }> };

async function getFestival(key: string) {
  const site = await getSiteConfig();
  const festival = festivalEntrances(site.festivals).find((item) => item.key === key);
  if (!festival) notFound();
  const copy = seasonCopy(key);
  return { site, festival, copy };
}

export async function generateMetadata({ params }: Props) {
  const { festival, copy } = await getFestival((await params).festival);
  return publicMetadata(`/${festival.key}`, `${festival.name} ${festival.year} With Friends`,
    copy?.intro ?? `Share a ${festival.name} countdown and collect private wishes from friends.`, Boolean(copy));
}

export default async function FestivalPage({ params }: Props) {
  const { site, festival, copy } = await getFestival((await params).festival);
  const slots = sampleSlots(festival.startDate, festival.endDate);
  return <main id="main-content" className="shell interior">
    <div className="create-layout">
      <header className="interior-heading">
        <h1>{festival.name} {festival.year} with friends</h1>
        <p>{copy?.intro ?? "Invite a friend to pick a date and leave a wish for you to open on its day."}</p>
        <p className="section-intro">{formatDate(festival.startDate)} – {formatDate(festival.endDate)} · {slots.length} days</p>
        <div className="hero-actions"><a className="button button-primary" href={`/create?festival=${festival.id}`}>Make a {festival.name} calendar</a></div>
      </header>
      <CalendarBoard title={`${festival.name} countdown`} subtitle="Sample calendar" slots={slots}
        theme={site.themes.find((theme) => theme.id === festival.defaultThemeId)}
        artwork={Object.values(festival.giftCatalog)} variant="sample" />
    </div>
    <section className="content-section reading-page">
      <h2>How to invite your friends</h2>
      <p>Share the public calendar link in the chat you already use. Each filled day holds one message. To read the wishes, save the recovery link and return to your private management page when the dates arrive.</p>
      <div className="reading-links">
        {copy && <a className="text-link" href={copy.landing.path}>{copy.landing.title}</a>}
        <a className="text-link" href="/themes">Preview calendar themes</a>
        <a className="text-link" href="/how-it-works">How it works</a>
      </div>
    </section>
    {copy && <PublicServices path={`/${festival.key}`} />}
  </main>;
}
