import { ReadingPage } from "../../components/reading-page";
import { publicMetadata } from "../../lib/publication";

const title = "About Festival With Friends";
const lead = "Festival With Friends makes countdown calendars for friends and families who want to celebrate together from different places.";
export const generateMetadata = () => publicMetadata("/about", title, lead);

export default function AboutPage() {
  return <ReadingPage path="/about" title={title} lead={lead}>
    <section><h2>What you can do here</h2><p>Make a small calendar for a celebration and invite friends to leave something to look forward to. It can be a familiar tradition for a group living across several time zones, or a one-off surprise for someone you miss.</p></section>
    <section><h2>Inspiration</h2><p>Festival With Friends is an independent website we built from scratch, inspired by <a className="text-link" href="https://adventwithfriends.com/" target="_blank" rel="noopener noreferrer">Advent With Friends</a>. We created our own code, themes, and gift wraps to share that countdown spirit across celebrations throughout the year.</p></section>
    <section><h2>How we make the cards</h2><p>We draw the themes and gift wraps for this site. Writing prompts come from a small local collection, and invitation posters are made in your browser.</p></section>
    <nav className="reading-links" aria-label="Related pages"><a className="text-link" href="/how-it-works">How it works</a><a className="text-link" href="/contact">Contact</a></nav>
  </ReadingPage>;
}
