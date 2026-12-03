import Link from "next/link";
import type { CSSProperties } from "react";
import type { Theme } from "../lib/catalog";

export function ThemeCards({ themes, festivalId }: { themes: Theme[]; festivalId: string }) {
  return <ul className="theme-grid">
    {themes.map((theme) => (
      <li key={theme.id}>
        <Link className="theme-card" href={`/create?festival=${festivalId}&theme=${theme.id}`}>
          <span aria-hidden="true" className="theme-swatch" style={{
            "--theme-ink": theme.colors.background,
            "--theme-accent": theme.colors.accent,
            "--theme-text": theme.colors.text,
          } as CSSProperties}>
            <span className="swatch-orbit" />
            <span>✦</span>
            <span className="swatch-cells"><i /><i /><i /><i /></span>
          </span>
          <span className="theme-card-body">
            <strong>{theme.name}</strong>
            {theme.description && <span>{theme.description}</span>}
            <span className="text-link">Use this theme <span aria-hidden="true">→</span></span>
          </span>
        </Link>
      </li>
    ))}
  </ul>;
}
