import type { CSSProperties } from "react";
import type { Theme } from "../lib/catalog";

function formatPrice(amountMinor: number, currency: string) {
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
  return format.format(amountMinor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

export function ThemeCards({
  themes,
  festivalId,
  premiumPrices,
}: {
  themes: Theme[];
  festivalId: string;
  premiumPrices?: Record<string, { amountMinor: number; currency: string }>;
}) {
  return <ul className="theme-grid">
    {themes.map((theme) => {
      const price = premiumPrices?.[theme.id];
      const href = price
        ? `/create?festival=${festivalId}`
        : `/create?festival=${festivalId}&theme=${theme.id}`;
      return (
        <li key={theme.id}>
          <a className="theme-card" href={href} data-theme-style={theme.style}>
            <span aria-hidden="true" className="theme-swatch" data-theme-style={theme.style} style={{
              "--theme-ink": theme.colors.background,
              "--theme-accent": theme.colors.accent,
              "--theme-text": theme.colors.text,
            } as CSSProperties}>
              <span className="swatch-orbit" />
              <span>{theme.style === "aurora" ? "❄" : theme.style === "lantern" ? "❖" : theme.style === "velvet" ? "✧" : "✦"}</span>
              <span className="swatch-cells"><i /><i /><i /><i /></span>
            </span>
            <span className="theme-card-body">
              <span className="theme-card-heading">
                <strong>{theme.name}</strong>
                {price && <span className="theme-price-badge">{formatPrice(price.amountMinor, price.currency)}</span>}
              </span>
              {theme.description && <span>{theme.description}</span>}
              <span className="text-link">
                {price ? "Unlock after creating" : "Use this theme"} <span aria-hidden="true">→</span>
              </span>
            </span>
          </a>
        </li>
      );
    })}
  </ul>;
}
