import { CalendarBoard } from "../components/calendar-board";
import { GuideVideo } from "../components/guide-video";
import { PublicServices } from "../components/public-services";
import { ThemeCards } from "../components/theme-cards";
import { formatDate, sampleSlots } from "../lib/catalog";
import { festivalEntrances, getPublication, JsonLd, publicMetadata } from "../lib/publication";
import { getSiteConfig } from "../lib/server-api";

export const generateMetadata = () => publicMetadata("/", "Countdown Calendars to Share With Friends",
  "Make a festival countdown calendar, invite friends to leave private wishes, and open them on their dates.");

const steps = [
  ["Make it yours", "Give your countdown a name, pick a theme, and confirm your time zone. Your calendar arrives with a public link for friends and a recovery link for you."],
  ["Send the public link", "Drop the calendar into a group chat or message someone directly. Each open spot can hold a wish. Friends can sign their names or send an anonymous note if you allow it."],
  ["Open a little surprise", "Come back on the dates shown on your calendar. Your time zone controls when each wish is ready. Open it from your private management page when the day comes."],
];

const questions = [
  ["Do my friends need an account?", "Friends open your public calendar, pick an available day, and write a wish. They can add their name or leave it off when you have enabled anonymous wishes. You create your calendar without an account too."],
  ["Who can read what people write?", "Only the calendar owner can read a wish after its scheduled unlock. Visitors see the nickname, title, dates, theme, and which days are filled. The share link is meant to travel. Keep the recovery link somewhere only you can access."],
  ["Which time zone controls the countdown?", "Your confirmed time zone controls the countdown for everyone. If your friend lives across the world, their local midnight can arrive at a different moment. The calendar keeps the time zone you confirmed when you created it."],
  ["What if a friend takes the day I wanted?", "Each day has room for one wish. If a day is already filled, pick another available day. You can send a note to a day that has already arrived while the celebration is still open."],
  ["Can I read wishes after the celebration ends?", "Yes. When the celebration closes, friends can no longer add wishes. You can still return to your calendar and read any wishes that are ready while the calendar is retained."],
  ["What if I switch devices?", "Save the recovery link you receive when you create a calendar. Open that link on your new device to recover your management session. If you still have management access you can create a replacement recovery link from there."],
];

export default async function HomePage() {
  const [catalog, site] = await Promise.all([getSiteConfig(), getPublication()]);
  const entrances = festivalEntrances(catalog.festivals);
  const festival = catalog.festivals[0];
  const slots = festival ? sampleSlots(festival.startDate, festival.endDate) : [];
  const themes = catalog.themes.filter((theme) => festival?.themeKeys.includes(theme.id));
  const available = themes.filter((theme) => catalog.features.find((item) => item.key === `theme.${theme.id}`)?.allowed);
  const illustrated = festival ? Object.values(festival.giftCatalog) : [];

  return (
    <main id="main-content">
      {site.origin && <JsonLd value={{
        "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: site.origin + "/", inLanguage: site.locale,
      }} />}
      <section className="home-hero">
        <picture className="hero-backdrop" aria-hidden="true">
          <source media="(max-width: 40rem)" srcSet="/art/midnight-sky-mobile.webp" width={720} height={440} />
          <img src="/art/midnight-sky.webp" alt="" width={1440} height={880} fetchPriority="high" decoding="sync" />
        </picture>
        <div className="shell hero-layout">
          <div className="hero-copy">
            <p className="overline hero-season"><span aria-hidden="true">✦</span>{festival ? `${festival.name} ${festival.year}` : "Festival countdowns"}</p>
            <h1>Count down<br /> <em>with friends.</em></h1>
            <p className="hero-description">Make a {festival?.name ?? "festival"} countdown calendar. Give your friends a place to leave a wish, then open a little surprise on its date.</p>
            <div className="hero-actions">
              {available.length > 0 && <a className="button button-primary" href="/create">Create my calendar <span aria-hidden="true">↗</span></a>}
              <a className="text-link" href="#how-it-works">See how it works <span aria-hidden="true">↓</span></a>
            </div>
            {festival && <p className="hero-note">{slots.length} days <span aria-hidden="true">·</span> {formatDate(festival.startDate)} – {formatDate(festival.endDate)} <span aria-hidden="true">·</span> No account needed</p>}
          </div>
          {festival && <CalendarBoard title={`Countdown to ${festival.year}`} subtitle="Sample calendar" slots={slots} theme={themes.find((theme) => theme.id === festival.defaultThemeId)} artwork={illustrated} variant="sample" />}
        </div>
      </section>

      <section className="shell content-section" id="how-it-works">
        <p className="overline">How it works</p>
        <h2>From a link to a little surprise</h2>
        <ol className="steps-grid">
          {steps.map(([title, description]) => <li key={title}><h3>{title}</h3><p>{description}</p></li>)}
        </ol>
        <GuideVideo compact id="home-video-guide" heading="Watch the 27-second walkthrough" />
        <a className="text-link" href="/how-it-works">Read the full guide</a>
      </section>

      {festival && available.length > 0 && <section className="theme-section">
        <div className="shell content-section">
          <div className="section-heading">
            <div><p className="overline">Themes</p><h2>Set the scene</h2></div>
            <a className="text-link" href="/themes">Explore all themes <span aria-hidden="true">→</span></a>
          </div>
          <ThemeCards themes={available} festivalId={festival.id} />
        </div>
      </section>}

      <section className="shell content-section reading-panel">
        <div className="section-heading"><h2>A countdown you can share from anywhere</h2></div>
        <div className="two-column-copy">
          <div>
            <h3>Make room for people in different places</h3>
            <p>Use one calendar for your family, your closest friends, or a group that only sees each other online. Friends can visit whenever they have a moment and leave a short wish, a favorite memory, or something they want you to look forward to. The calendar holds those notes until their scheduled dates.</p>
            <p>Share the link a little early if your group is spread across time zones or busy during the holidays. Friends can choose days before the countdown starts, and you have a reason to check in once the first day comes around.</p>
          </div>
          <div>
            <h3>Give friends a starting point</h3>
            <p>The public page shows the days that still have room, so your group can spread their wishes across the countdown. If you want the cards to stay a surprise, share the public link and keep the recovery link separate. Your private management view is where you come back to read what people wrote.</p>
            <p>If someone is unsure what to write, send a prompt with the link. Ask for a song that reminds them of the year, a one-line prediction for next year, or a memory you would both laugh about. A short note can be enough.</p>
          </div>
        </div>
      </section>

      {entrances.length > 0 && <section className="shell content-section reading-panel">
        <h2>Find your celebration</h2>
        <nav className="reading-links" aria-label="Festival calendars">
          {entrances.map(({ id, key, name, year }) => <a key={id} className="text-link" href={`/${key}`}>{name} {year}</a>)}
        </nav>
      </section>}
      <PublicServices path="/" />
      <section className="shell content-section faq-layout" id="faq">
        <div><p className="overline">Questions</p><h2>Before you share</h2></div>
        <div className="faqs">
          {questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          <a className="text-link" href="/faq">Read more calendar questions</a>
        </div>
      </section>
    </main>
  );
}
