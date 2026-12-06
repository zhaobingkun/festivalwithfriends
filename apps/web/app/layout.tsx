import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { getPublication } from "../lib/publication";
import { publicTagPages } from "../response-security";
import "./site.css";

export const metadata: Metadata = {
  title: { default: "Festival With Friends", template: "%s | Festival With Friends" },
  description: "Make a festival countdown calendar and collect private wishes from friends.",
  icons: { icon: "/icon.png" },
  robots: { index: false, follow: true },
};

const gtmBootstrap = "window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date());";

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  await connection();
  const requestHeaders = await headers();
  const pathname = requestHeaders.get("x-festival-pathname") ?? "";
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const publication = publicTagPages.has(pathname)
    ? await getPublication().catch(() => undefined)
    : undefined;
  const gtmId = publication?.gtmContainerId;
  const pvuvSiteId = publication?.pvuvSiteId;
  return (
    <html lang="en">
      <head>
        {gtmId && <>
          <script nonce={nonce} async src={`https://www.googletagmanager.com/gtm.js?id=${gtmId}`} />
          <script nonce={nonce} dangerouslySetInnerHTML={{ __html: gtmBootstrap }} />
        </>}
        {pvuvSiteId && <script nonce={nonce} defer src="https://www.pvuv.ai/f.js" data-site={pvuvSiteId} data-api="https://in.pvuv.ai" />}
      </head>
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <header className="site-header">
          <div className="shell header-layout">
            <a className="wordmark" href="/">
              <span className="brand-mark" aria-hidden="true">✦</span><span>Festival <small>with friends</small></span>
            </a>
            <nav className="site-nav" aria-label="Main">
              <a href="/how-it-works">How it works</a>
              <a href="/themes">Themes</a>
              <a className="nav-cta" href="/create">Create a calendar</a>
            </nav>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="shell footer-layout">
            <div className="footer-brand">
              <p>Festival With Friends</p>
              <p className="footer-credit">An independent site inspired by <a href="https://adventwithfriends.com/" target="_blank" rel="noopener noreferrer">Advent With Friends</a>.</p>
            </div>
            <nav aria-label="Footer">
              <a href="/recover">Recover a calendar</a><a href="/faq">FAQ</a><a href="/about">About</a>
              <a href="/contact">Contact</a><a href="/privacy#cookie-settings">Privacy and cookies</a><a href="/terms">Terms</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
