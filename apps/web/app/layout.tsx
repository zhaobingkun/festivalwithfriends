import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./site.css";

export const metadata: Metadata = {
  title: { default: "Festival With Friends", template: "%s | Festival With Friends" },
  description: "Make a festival countdown calendar and collect private wishes from friends.",
  icons: { icon: "/icon.png" },
  robots: { index: false, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <header className="site-header">
          <div className="shell header-layout">
            <Link className="wordmark" href="/">
              <span className="brand-mark" aria-hidden="true">✦</span><span>Festival <small>with friends</small></span>
            </Link>
            <nav className="site-nav" aria-label="Main">
              <Link href="/#how-it-works">How it works</Link>
              <Link href="/themes">Themes</Link>
              <Link className="nav-cta" href="/create">Create a calendar</Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="shell footer-layout">
            <p>Festival With Friends</p>
            <nav aria-label="Footer"><Link href="/recover">Recover a calendar</Link><Link href="/#faq">FAQ</Link></nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
