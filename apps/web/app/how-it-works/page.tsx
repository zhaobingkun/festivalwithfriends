import { ReadingPage } from "../../components/reading-page";
import { PublicServices } from "../../components/public-services";
import { publicMetadata } from "../../lib/publication";

const title = "How a Countdown Calendar Works";
const lead = "Create a calendar, share its public link, and open your friends’ wishes when their days arrive.";
export const generateMetadata = () => publicMetadata("/how-it-works", title, lead);

export default function HowItWorks() {
  return <ReadingPage path="/how-it-works" title={title} lead={lead}>
    <ol className="reading-steps">
      <li><h2>Create your calendar</h2><p>Pick a celebration and theme, add a title if you want, and confirm your time zone. The dates come from the celebration. Save the private recovery link shown when you finish.</p></li>
      <li><h2>Invite friends to fill the days</h2><p>Share the public link in a chat or send it directly. Friends choose a day with room for a wish, write a short note, and pick the wrapping. If you let them send anonymously, their name is optional.</p></li>
      <li><h2>Return on the scheduled dates</h2><p>Open the management page to find wishes ready to read. The calendar follows your chosen time zone, even if you travel. You can pause new wishes while you’re away.</p></li>
    </ol>
    <PublicServices path="/how-it-works" />
    <nav className="reading-links" aria-label="Next pages">
      <a className="button button-primary" href="/create">Create a calendar</a>
      <a className="text-link" href="/themes">Browse themes</a>
      <a className="text-link" href="/faq">Read common questions</a>
    </nav>
  </ReadingPage>;
}
