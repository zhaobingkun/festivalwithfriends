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

function deferredAnalyticsScript(gtmId?: string, pvuvSiteId?: string) {
  const gtm = gtmId ? JSON.stringify(gtmId) : "null";
  const pvuv = pvuvSiteId ? JSON.stringify(pvuvSiteId) : "null";
  return `(function(){var s=document.currentScript,n=s&&s.nonce,d=0,g=${gtm},p=${pvuv};` +
    `if(g){window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments);};window.gtag('js',new Date());}` +
    `function load(){if(d)return;d=1;` +
    `if(g){var a=document.createElement('script');a.async=1;if(n)a.nonce=n;a.src='https://www.googletagmanager.com/gtm.js?id='+g;document.head.appendChild(a);}` +
    `if(p){var b=document.createElement('script');b.defer=1;if(n)b.nonce=n;b.src='https://www.pvuv.ai/f.js';b.dataset.site=p;b.dataset.api='https://in.pvuv.ai';document.head.appendChild(b);}}` +
    `['pointerdown','keydown','scroll','touchstart'].forEach(function(e){addEventListener(e,load,{once:1,passive:1});});` +
    `addEventListener('load',function(){setTimeout(load,2500);},{once:1});})();`;
}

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
  const analyticsLoader = gtmId || pvuvSiteId ? deferredAnalyticsScript(gtmId, pvuvSiteId) : undefined;
  return (
    <html lang="en">
      <head>
        {analyticsLoader && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: analyticsLoader }} />}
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
              <p className="footer-credit">
                Featured on{" "}
                <a href="https://twelve.tools" target="_blank" rel="noopener">Twelve Tools</a>
                {" · "}
                <a href="https://neeed.directory/products/festival-with-friends?utm_source=festival-with-friends" target="_blank" rel="noopener">Neeed</a>
                {" · "}
                <a href="https://thesaasdir.com/product/festival-with-friends?ref=badge" target="_blank" rel="noopener dofollow">TheSaaSDir</a>
                {" · "}
                <a href="https://indielineup.com/product/festival-with-friends?ref=badge" target="_blank" rel="noopener dofollow">IndieLineup</a>
                {" · "}
                <a href="https://saaslineup.com/product/festival-with-friends?ref=badge" target="_blank" rel="noopener dofollow">SaaSLineup</a>
                {" · "}
                <a href="https://themicrosaasdir.com/product/festival-with-friends?ref=badge" target="_blank" rel="noopener dofollow">TheMicroSaaSDir</a>
                {" · "}
                <a href="https://vibecodinglist.com/projects/festival-with-friends?utm_source=vcl_badge&utm_medium=builder_site&utm_campaign=listed_badge&utm_content=festival-with-friends" target="_blank" rel="noopener">VibeCodingList</a>
              </p>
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
