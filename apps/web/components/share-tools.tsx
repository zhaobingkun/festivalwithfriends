"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { recordInteraction } from "../lib/interaction-events";
import { invitationSvg, type PosterInfo } from "../lib/poster";
import { CopyField } from "./copy-field";

function socialLinks(url: string) {
  const encoded = encodeURIComponent(url);
  return [
    ["WhatsApp", `https://wa.me/?text=${encoded}`],
    ["Telegram", `https://t.me/share/url?url=${encoded}`],
    ["X", `https://twitter.com/intent/tweet?url=${encoded}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${encoded}`],
  ] as const;
}

export function ShareTools({ slug, url, countView = false }: { slug: string; url: string; countView?: boolean }) {
  const [poster, setPoster] = useState<{ download: string; title: string }>();
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const lastViewed = useRef<string>(null);

  useEffect(() => {
    if (countView && lastViewed.current !== slug) {
      lastViewed.current = slug;
      recordInteraction("shared_calendar_viewed", slug);
    }
  }, [slug, countView]);

  useEffect(() => {
    if (poster) return () => URL.revokeObjectURL(poster.download);
  }, [poster]);

  function shareClick() {
    recordInteraction("share_clicked", slug);
  }

  async function preparePoster() {
    if (preparing || poster) return;
    setPreparing(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/calendars/${encodeURIComponent(slug)}/poster`, {
        cache: "no-store", referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw new Error("Poster unavailable");
      const { data }: { data: PosterInfo } = await response.json();
      const svg = invitationSvg(data);
      setPoster({ title: data.title, download: URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })) });
    } catch {
      setError("The poster is unavailable right now. You can still share the link.");
    } finally {
      setPreparing(false);
    }
  }

  return <section className="share-tools" aria-label="Share this calendar">
    <CopyField label="Public calendar link" value={url} share={{ title: "Festival With Friends", onClick: shareClick }} />
    <details className="share-options">
      <summary>More ways to share</summary>
      <nav aria-label="Share on social media">
        {socialLinks(url).map(([label, href]) =>
          <a className="button button-secondary" key={label} href={href} target="_blank" rel="noopener noreferrer" onClick={shareClick}>{label}</a>)}
      </nav>
      <p className="field-help">For Instagram or TikTok, copy the link or download the invitation.</p>
      {poster ? <div className="poster-preview">
        <Image unoptimized src={poster.download} width={216} height={270} alt={`Invitation poster for ${poster.title}`} />
        <a download="festival-invitation.svg" href={poster.download} className="button button-secondary">Download poster</a>
      </div> : <button type="button" className="button button-secondary" onClick={preparePoster} disabled={preparing}>
        {preparing ? "Preparing poster…" : "Preview invitation poster"}
      </button>}
      {error && <p className="field-help" role="status">{error}</p>}
    </details>
  </section>;
}
