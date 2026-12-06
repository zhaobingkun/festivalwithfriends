import { ReadingPage } from "../../components/reading-page";
import { publicMetadata } from "../../lib/publication";

const title = "Terms of Use";
const lead = "Use Festival With Friends to send kind, original wishes and share your calendar with people you choose.";
export const generateMetadata = () => publicMetadata("/terms", title, lead);

export default function TermsPage() {
  return <ReadingPage path="/terms" title={title} lead={lead}>
    <section><h2>Eligibility and respectful use</h2><p>You must be at least 13 years old, or meet the minimum age required to use online services where you live. Share your own messages or material you have permission to use. Keep private personal details out of messages about other people. Harassment, threats, hate speech, spam, and requests for passwords or payments are prohibited.</p></section>
    <section><h2>Save the right link</h2><p>The public link lets friends view the calendar and add wishes while it is open. The recovery link grants management access, so keep it private. Because this site does not use accounts, a lost recovery link cannot be restored once your management session expires.</p></section>
    <section><h2>Moderation and retention</h2><p>Anonymous notes hide the sender name on the calendar, but reported content may still be reviewed and removed by site operators. Calendars are temporary and are scheduled for deletion 365 days after the celebration closes. Keep your own copy of any wishes you want to preserve, and see <a className="text-link" href="/privacy">Privacy and cookie settings</a> for retention and cookie details.</p></section>
  </ReadingPage>;
}
