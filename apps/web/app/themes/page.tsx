import Image from "next/image";
import { ThemeCards } from "../../components/theme-cards";
import { publicMetadata } from "../../lib/publication";
import { getSiteConfig } from "../../lib/server-api";

export const generateMetadata = () => publicMetadata("/themes", "Countdown Calendar Themes",
  "Preview themes and gift wrapping for your festival countdown calendar.");

export default async function ThemesPage() {
  const catalog = await getSiteConfig();
  const festival = catalog.festivals[0];
  const themes = catalog.themes.filter((theme) => festival?.themeKeys.includes(theme.id) &&
    catalog.features.find((item) => item.key === `theme.${theme.id}`)?.allowed);
  const artwork = Object.entries(festival?.giftCatalog ?? {}).filter(([key]) =>
    catalog.features.find((item) => item.key === `gift.${key}`)?.allowed);

  return <main className="shell interior" id="main-content">
    <div className="interior-heading">
      <p className="overline">{festival?.name ?? "Festival calendars"}</p>
      <h1>Calendar themes</h1>
      <p>Choose the colors and details your friends will see when they open your calendar.</p>
    </div>
    {festival && themes.length ? <ThemeCards themes={themes} festivalId={festival.id} /> : <p>No themes are available for this festival yet.</p>}
    <p className="section-intro"><a className="text-link" href="/how-it-works">See how friends send their wishes</a></p>
    {artwork.length > 0 && <section className="content-section">
      <h2>Gift wrapping</h2>
      <p className="section-intro">Take a look at the wraps friends can choose for a wish.</p>
      <ul className="gift-gallery">
        {artwork.map(([key, art]) => <li key={key}><Image src={art.image} alt="" width={84} height={84} /><strong>{art.name}</strong></li>)}
      </ul>
    </section>}
  </main>;
}
