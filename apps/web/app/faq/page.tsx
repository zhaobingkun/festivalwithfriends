import { ReadingPage } from "../../components/reading-page";
import { JsonLd, publicMetadata } from "../../lib/publication";

const title = "Countdown Calendar FAQ";
const lead = "Find answers about sending wishes, unlocking gifts, sharing your calendar, optional upgrades, and recovering access.";
export const generateMetadata = () => publicMetadata("/faq", title, lead);

const questions = [
  ["Can I leave more than one wish?", "Yes. Each calendar sets a visitor limit, and one wish fills one day. Choose a different open day each time. Removing a wish returns the day to the calendar but does not restore the sender’s allowance."],
  ["When will my friend read my wish?", "The owner can open it when the scheduled date arrives in the calendar’s time zone. Already-open days can accept a wish until the celebration ends, as long as the day has room."],
  ["I received a calendar link. What will I see?", "The public page shows the calendar title, its owner’s display name, the dates, theme, and which days have a wish. Only the owner can open a wish."],
  ["Can I change the calendar after sharing it?", "Use your management page to edit the title, display name, private description, theme, or anonymous setting. Your link still works and the original dates and time zone still govern when wishes open."],
  ["What if I lose access to my calendar?", "Paste the private recovery link into the recovery page. If you can still manage the calendar on another device, use that device to replace the recovery link. You need one of those two ways to regain access."],
  ["How long is my calendar kept?", "Your calendar stays readable for 365 days after the celebration closes, unless you delete it sooner from your management page. After 365 days, expired calendars and their wishes are removed during scheduled cleanup."],
  ["Are there paid features or subscriptions?", "Creating a calendar, sharing it, sending wishes, and opening gifts are free. When optional upgrades such as premium themes are offered, they are one-time unlocks for a single calendar — never subscriptions or automatic renewals. Payments and tax receipts are handled by Waffo Pancake."],
  ["How do refunds work for optional purchases?", "If you were charged twice, did not receive an unlock after payment, or hit a technical issue using an unlocked theme, contact us within 14 days via the contact page with your Waffo order number and public calendar link (never send your recovery link). Approved refunds are reviewed within 5 business days and returned to your original payment method through Waffo Pancake, alongside any statutory consumer rights."],
  ["What happens to an unlocked theme if I switch browsers or lose my recovery link?", "Your unlocked theme stays tied to the calendar itself, so opening the calendar on another device with your saved private recovery link keeps full access to it. Because there are no user accounts, please keep your recovery link safe — if you lose it or delete the calendar, management access cannot be restored."],
  ["How do I report a problem?", "Use the report form on the public calendar to flag it for review. If you own the calendar, you can also report a wish after opening it."],
];

export default function FaqPage() {
  return <ReadingPage title={title} lead={lead} path="/faq">
    <JsonLd value={{
      "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: questions.map(([name, text]) => ({
        "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text },
      })),
    }} />
    <section className="faqs" aria-label="Calendar questions">
      {questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
    </section>
    <nav className="reading-links" aria-label="Related pages"><a className="text-link" href="/how-it-works">See how it works</a><a className="text-link" href="/recover">Recover a calendar</a><a className="text-link" href="/terms#refunds">Refund policy</a></nav>
  </ReadingPage>;
}
