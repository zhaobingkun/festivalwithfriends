"use client";

import { useEffect, useRef, useState } from "react";
import { attachDocumentNonce } from "../lib/script-nonce";

type Choice = "allow" | "deny";
const preference = "festival.analytics.v1";

function savedChoice(): Choice | undefined {
  try {
    const value = localStorage.getItem(preference);
    return value === "allow" || value === "deny" ? value : undefined;
  } catch {
    return undefined;
  }
}

type AnalyticsWindow = Window & { dataLayer?: unknown[] };

function stopAnalytics(measurementId: string) {
  Reflect.set(window, `ga-disable-${measurementId}`, true);
  for (const cookie of ["_ga", `_ga_${measurementId.slice(2)}`]) {
    document.cookie = `${cookie}=; Max-Age=0; Path=/; Secure; SameSite=Lax`;
  }
}

export function AnalyticsConsent({ measurementId, pageLocation, pageTitle }: {
  measurementId?: string;
  pageLocation?: string;
  pageTitle?: string;
}) {
  const [choice, setChoice] = useState<Choice>();
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    function syncChoice() {
      const value = savedChoice();
      if (measurementId && value !== "allow") stopAnalytics(measurementId);
      setChoice(value);
    }
    syncChoice();
    setHydrated(true);
    window.addEventListener("storage", syncChoice);
    window.addEventListener("pageshow", syncChoice);
    return () => {
      window.removeEventListener("storage", syncChoice);
      window.removeEventListener("pageshow", syncChoice);
    };
  }, [measurementId]);

  useEffect(() => {
    if (!measurementId || !pageLocation || choice !== "allow" || location.search || location.hash) return;
    const browser = window as AnalyticsWindow;
    Reflect.set(window, `ga-disable-${measurementId}`, false);
    if (started.current) return;
    started.current = true;
    const dataLayer = browser.dataLayer ??= [];
    function tag(...parameters: unknown[]) {
      // The gtag.js command queue uses the arguments object.
      // eslint-disable-next-line prefer-rest-params
      if (parameters.length) dataLayer.push(arguments);
    }
    tag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
    tag("js", new Date());
    tag("config", measurementId, {
      send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
      cookie_domain: "none", page_location: pageLocation, page_referrer: "", page_title: pageTitle,
    });
    tag("event", "page_view", { page_location: pageLocation, page_referrer: "", page_title: pageTitle });

    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    script.onerror = () => { started.current = false; };
    attachDocumentNonce(script);
    document.head.append(script);
    return () => script.remove();
  }, [choice, measurementId, pageLocation, pageTitle]);

  function choose(value: Choice) {
    if (!measurementId) return;
    if (value === "deny") stopAnalytics(measurementId);
    try {
      localStorage.setItem(preference, value);
      setChoice(value);
      setError(false);
    } catch {
      setChoice("deny");
      setError(true);
    }
  }

  if (!measurementId) return <p>Optional analytics are off on this site.</p>;
  return <div className="analytics-settings">
    <p>Optional analytics measure visits to public information pages.</p>
    <div className="reading-links">
      <button type="button" className="button button-secondary" disabled={!hydrated}
        onClick={() => choose("allow")} aria-pressed={choice === "allow"}>Allow analytics</button>
      <button type="button" className="button button-secondary" disabled={!hydrated}
        onClick={() => choose("deny")} aria-pressed={choice === "deny"}>Keep analytics off</button>
    </div>
    <p role="status">{error ? "This browser could not save your choice. Analytics are off." :
      choice === "allow" ? "Optional analytics allowed." : choice === "deny" ? "Optional analytics turned off." : ""}</p>
  </div>;
}
