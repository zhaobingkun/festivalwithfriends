"use client";

export default function PageError({ reset }: { reset: () => void }) {
  return <main className="shell interior" id="main-content">
    <div className="interior-heading"><h1>This page could not load</h1><p role="alert">Try again to reconnect to the calendar service.</p></div>
    <button type="button" className="button button-primary" onClick={reset}>Try again</button>
  </main>;
}
