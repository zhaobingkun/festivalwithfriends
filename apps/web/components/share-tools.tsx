"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { recordInteraction } from "../lib/interaction-events";
import { invitationSvg, type PosterInfo } from "../lib/poster";
import { CopyField } from "./copy-field";

const invitePrompt = "Leave a surprise wish on my countdown calendar — I can’t open it until its date!";
const emailSubject = "Leave a wish on my countdown calendar";

function quickShareLinks(url: string) {
  const message = `${invitePrompt} ${url}`;
  const mailBody = `${invitePrompt}\n\n${url}`;
  return [
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(message)}`, external: true },
    { label: "Text / SMS", href: `sms:?&body=${encodeURIComponent(message)}`, external: false },
    {
      label: "Email",
      href: `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(mailBody)}`,
      external: false,
    },
  ] as const;
}

function moreSocialLinks(url: string) {
  const encodedUrl = encodeURIComponent(url);
  const encodedPrompt = encodeURIComponent(invitePrompt);
  return [
    ["Telegram", `https://t.me/share/url?url=${encodedUrl}&text=${encodedPrompt}`],
    ["X", `https://twitter.com/intent/tweet?text=${encodedPrompt}&url=${encodedUrl}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`],
  ] as const;
}

export function ShareTools({ slug, url, countView = false }: { slug: string; url: string; countView?: boolean }) {
  const [poster, setPoster] = useState<{ download: string; title: string }>();
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const [inviteStatus, setInviteStatus] = useState("");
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

  async function copyInvite() {
    shareClick();
    const message = `${invitePrompt} ${url}`;
    try {
      await navigator.clipboard.writeText(message);
      setInviteStatus("Invite message copied. Paste it into any chat or email.");
    } catch {
      setInviteStatus("Could not access clipboard. Use Copy link above or a share button.");
    }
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
    <CopyField
      label="Public calendar link"
      value={url}
      share={{ title: "Festival With Friends", text: invitePrompt, onClick: shareClick }}
    />
    <nav className="share-quick" aria-label="Quick share with friends">
      {quickShareLinks(url).map(({ label, href, external }) => (
        <a
          className="button button-secondary"
          key={label}
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          onClick={shareClick}
        >
          {label}
        </a>
      ))}
      <button type="button" className="button button-secondary" onClick={() => { void copyInvite(); }}>
        Copy invite message
      </button>
    </nav>
    {inviteStatus && <p className="copy-status" role="status">{inviteStatus}</p>}
    <details className="share-options">
      <summary>More ways to share</summary>
      <nav aria-label="Share on social media">
        {moreSocialLinks(url).map(([label, href]) =>
          <a className="button button-secondary" key={label} href={href} target="_blank" rel="noopener noreferrer" onClick={shareClick}>{label}</a>)}
      </nav>
      <p className="field-help">For Instagram, TikTok, Discord, or WeChat, copy the invite message or download the poster.</p>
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
