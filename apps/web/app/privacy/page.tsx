import { AnalyticsConsent } from "../../components/analytics-consent";
import { ReadingPage } from "../../components/reading-page";
import { getPublication, publicMetadata } from "../../lib/publication";

const title = "Privacy and Cookie Settings";
const lead = "See which parts of a calendar are public, how we use cookies, and how to manage optional analytics.";
export const generateMetadata = () => publicMetadata("/privacy", title, lead);

export default async function PrivacyPage() {
  const site = await getPublication();
  return <ReadingPage path="/privacy" title={title} lead={lead}>
    <section><h2>Calendar information</h2><p>Anyone with the public link can see the calendar’s title, your display name, its theme, the dates, and which days are filled. Your private description and received wishes require a management session. Wishes can be read after their scheduled unlock.</p></section>
    <section><h2>Essential cookies and statistics</h2><p>We use a visitor cookie to apply the gift allowance and a session cookie to let you manage your calendar. The site counts actions such as a successful gift or a first open in daily totals. These totals do not contain wish text, sender names, or recovery links. We also use short-lived identifiers to limit repeated requests.</p></section>
    <section id="cookie-settings"><h2>Optional analytics and advertising</h2>
      <p>On eligible public pages we may use Google Analytics when you allow it. Calendar, gift, management, and recovery pages do not load analytics or ads. Where ads are enabled, Google Privacy &amp; messaging provides the advertising choice on eligible pages.</p>
      <AnalyticsConsent measurementId={site.measurementId} />
    </section>
    <section><h2>Deletion and reports</h2><p>You can delete the calendar or a wish from the management page. Reports can be reviewed by site operators. If you have a privacy question, use the <a className="text-link" href="/contact">contact page</a> for the available options.</p></section>
  </ReadingPage>;
}
