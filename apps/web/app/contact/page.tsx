import { ReadingPage } from "../../components/reading-page";
import { getPublication, publicMetadata } from "../../lib/publication";

const title = "Contact Festival With Friends";
const lead = "Find help with a public calendar, a private wish, a billing or refund request, or a lost recovery link.";

export async function generateMetadata() {
  const site = await getPublication();
  return publicMetadata("/contact", title, lead, Boolean(site.contactEmail));
}

export default async function ContactPage() {
  const { contactEmail } = await getPublication();
  return <ReadingPage path="/contact" title={title} lead={lead}>
    <section><h2>Report a calendar or wish</h2><p>Open the calendar and use “Report this calendar.” If you own it, open the wish from your management page and select “Report this wish.” Please keep recovery links out of reports.</p></section>
    <section><h2>Restore management access</h2><p>Use the <a className="text-link" href="/recover">recovery page</a> with your saved private link. The <a className="text-link" href="/faq">FAQ</a> explains what to do if you’re still signed in on another device.</p></section>
    {contactEmail && <section><h2>Billing, refunds, and general questions</h2><p>Email <a className="text-link" href={`mailto:${contactEmail}`}>{contactEmail}</a> for billing help, refund requests, or general questions. For order support, include your Waffo receipt or order number and the public calendar link — never share your private recovery link. See <a className="text-link" href="/terms#refunds">Refunds and payment disputes</a> for policy details.</p></section>}
  </ReadingPage>;
}
