import Image from "next/image";
import type { CSSProperties } from "react";
import { formatDate, type GiftArtwork, type Slot, type Theme } from "../lib/catalog";

type Props = {
  title: string;
  subtitle: string;
  slots: Slot[];
  theme?: Theme | null;
  artwork?: GiftArtwork[];
  publicSlug?: string;
  variant?: "sample" | "preview" | "public";
};

export function CalendarBoard({ title, subtitle, slots, theme, artwork = [], publicSlug, variant = "preview" }: Props) {
  const colors = theme ? {
    "--theme-ink": theme.colors.background,
    "--theme-accent": theme.colors.accent,
    "--theme-text": theme.colors.text,
  } as CSSProperties : undefined;

  return (
    <section
      className={`calendar-board calendar-board--${variant}`}
      data-theme-style={theme?.style}
      style={colors}
      aria-label={title}
    >
      <div className="board-inner">
        <div className="board-header">
          <p className="overline">{subtitle}</p>
          <p className="board-title">{title}</p>
        </div>
        <ol className="window-grid">
          {slots.map((slot, index) => {
            const gift = artwork.length ? artwork[index % artwork.length] : undefined;
            const label = slot.filled ? "Wish received" : publicSlug ? "Available" : "Empty";
            const date = formatDate(slot.localDate);
            const inside = <>
              <time dateTime={slot.localDate}>{date}</time>
              {variant === "sample" && gift
                ? <Image className="window-gift" src={gift.image} alt="" width={64} height={64} loading="eager" decoding="async" />
                : <span className="window-symbol" aria-hidden="true">{slot.filled ? "✦" : "·"}</span>}
              {variant === "public" && <span className="window-status">{label}</span>}
            </>;
            return <li key={slot.id} className={`calendar-window${slot.filled ? " is-filled" : ""}`}>
              {publicSlug && !slot.filled
                ? <a href={`/c/${publicSlug}/gift/${slot.id}`} aria-label={`Send a wish for ${date}`} className="window-content window-link">{inside}</a>
                : <div className="window-content">{inside}</div>}
            </li>;
          })}
        </ol>
      </div>
    </section>
  );
}
