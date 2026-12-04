import { ReadingPage } from "../../components/reading-page";
import { publicMetadata } from "../../lib/publication";

const title = "Terms of Use";
const lead = "Use Festival With Friends to send kind, original wishes and share your calendar with people you choose.";
export const generateMetadata = () => publicMetadata("/terms", title, lead);

export default function TermsPage() {
  return <ReadingPage path="/terms" title={title} lead={lead}>
    <section><h2>What you can share</h2><p>Share your own messages or material you have permission to use. Keep private details out of messages you send about other people. Harassment, threats, spam, and requests for passwords or payments are prohibited.</p></section>
    <section><h2>Save the right link</h2><p>The public link lets friends view the calendar and add wishes while it is open. The recovery link can grant management access, so keep it private. Site operators may remove reported content.</p></section>
    <section><h2>Availability</h2><p>The website is intended for temporary celebration calendars. Keep your own copy of anything you want to preserve. See <a className="text-link" href="/privacy">Privacy and cookie settings</a> for details about calendar information.</p></section>
  </ReadingPage>;
}
