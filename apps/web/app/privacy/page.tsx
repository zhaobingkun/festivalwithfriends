import { AnalyticsConsent } from "../../components/analytics-consent";
import { ReadingPage } from "../../components/reading-page";
import { getPublication, publicMetadata } from "../../lib/publication";

const title = "Privacy and Cookie Settings";
const lead = "See which parts of a calendar are public, how we use cookies, and how to manage optional analytics.";
export const generateMetadata = () => publicMetadata("/privacy", title, lead);

export default async function PrivacyPage() {
  const site = await getPublication();
  return <ReadingPage path="/privacy" title={title} lead={lead}>
    <section><h2>Calendar information and anonymity</h2><p>Anyone with the public link can see the calendar’s title, your display name, its theme, the dates, and which days are filled. Your private description and received wishes require a management session. Wishes can be read after their scheduled unlock.</p><p>Anonymous wishes do not store or display a sender name, but anonymity is not absolute untraceability: the site still applies short-lived hashed rate-limit and visitor identifiers to enforce gift allowances and prevent abuse.</p></section>
    <section><h2>Essential cookies, security, and statistics</h2><p>We use a visitor cookie to apply the gift allowance and a session cookie to let you manage your calendar. The site counts actions such as a successful gift or a first open in daily totals. These totals do not contain wish text, sender names, or recovery links. We also use short-lived hashed identifiers to limit repeated requests, and where enabled, Cloudflare Turnstile verifies calendar creation and gift submissions against automated abuse.</p></section>
    <section id="cookie-settings"><h2>Optional analytics and advertising</h2>
      <p>On eligible public pages we may use Google Analytics when you allow it. Calendar, gift, management, and recovery pages do not load analytics or ads. Where ads are enabled, Google Privacy &amp; messaging provides the advertising choice on eligible pages.</p>
      <AnalyticsConsent measurementId={site.measurementId} />
    </section>
    <section id="payments"><h2>Optional purchases and payment records</h2><p>When you start an optional paid upgrade, we send only the minimum checkout details required to open the session — the selected product, price snapshot, currency, and an internal order reference — to Waffo Pancake. Wish text, sender names, private descriptions, management cookies, and private recovery links are never sent to the payment provider.</p><p>Payment methods, billing email, tax details, and receipts entered on Waffo’s hosted checkout are handled directly by Waffo Pancake as Merchant of Record under its privacy policy. Festival With Friends does not receive or store full card numbers. We keep only minimal order and entitlement records (order ID, calendar reference, product version, currency, listed and tax-inclusive amounts, status, and unlock timestamps) to deliver unlocks, prevent duplicate charges, and resolve refunds, disputes, or tax and accounting obligations.</p></section>
    <section><h2>Data retention and deletion</h2><p>Calendars are temporary. Unless you delete a calendar earlier from your management page, we retain each calendar and its wishes for 365 days after the celebration closes, after which expired calendars, gifts, and access credentials are removed by scheduled cleanup. Expired management sessions, rate-limit records, and 24-hour idempotency records are cleaned up routinely. Minimal order receipts and payment audit records may be retained separately from deleted calendar content as needed for tax, fraud-prevention, and dispute resolution. Database backups expire automatically on their backup schedule.</p></section>
    <section><h2>Children’s privacy</h2><p>Festival With Friends is intended for users aged 13 and older, or the minimum digital consent age where you live. We do not knowingly collect personal information from children. If you believe a child has submitted personal details on a calendar, report the calendar or use the <a className="text-link" href="/contact">contact page</a> so operators can review and remove it.</p></section>
    <section><h2>Reports and questions</h2><p>You can delete your calendar or an individual wish at any time from the management page. Reports are reviewed by site operators with minimal access to content. If you have a privacy or billing question, use the <a className="text-link" href="/contact">contact page</a> for the available options.</p></section>
  </ReadingPage>;
}
