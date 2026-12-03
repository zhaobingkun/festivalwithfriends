import Link from "next/link";

export default function NotFound() {
  return <main className="shell interior" id="main-content">
    <div className="interior-heading"><h1>Calendar not found</h1><p>Check the link you received, or create a new calendar.</p></div>
    <Link className="button button-primary" href="/create">Create a calendar</Link>
  </main>;
}
