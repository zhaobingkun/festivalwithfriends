"use client";

import { useEffect, useRef, useState } from "react";
import { attachDocumentNonce } from "../lib/script-nonce";
import { permitsAdvertising, type AdConsentValues } from "../lib/ad-consent";

type Callback = { CONSENT_API_READY?: () => void; CONSENT_MODE_DATA_READY?: () => void };
type AdvertisingWindow = Window & {
  adsbygoogle?: { pauseAdRequests?: number; push: (placement: object) => void };
  googlefc?: {
    callbackQueue?: { push: (callback: Callback) => void };
    getGoogleConsentModeValues?: () => AdConsentValues;
    showRevocationMessage?: () => void;
  };
  __tcfapi?: (command: "addEventListener" | "removeEventListener", version: number,
    callback: (data: { eventStatus?: string; listenerId?: number }, success: boolean) => void, listenerId?: number) => void;
};

export function AdPlacement({ publisherId, slot }: { publisherId: string; slot: string }) {
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const requested = useRef(false);
  const changing = useRef(false);

  useEffect(() => {
    const browser = window as AdvertisingWindow;
    const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
    if (gpc || location.search || location.hash) return;
    const queue: NonNullable<AdvertisingWindow["adsbygoogle"]> = browser.adsbygoogle ??= [] as object[];
    queue.pauseAdRequests = 1;
    const cmp = browser.googlefc ??= {};
    const callbacks = cmp.callbackQueue ??= [] as Callback[];
    let active = true;
    let listenerId: number | undefined;

    function updateConsent() {
      if (!active) return;
      try {
        const grant = permitsAdvertising((window as AdvertisingWindow).googlefc?.getGoogleConsentModeValues?.(), gpc);
        if (!grant) queue.pauseAdRequests = 1;
        setAllowed(grant && !changing.current);
      } catch {
        queue.pauseAdRequests = 1;
        setAllowed(false);
      }
    }

    callbacks.push({
      CONSENT_API_READY: () => {
        if (!active) return;
        setReady(typeof browser.googlefc?.showRevocationMessage === "function");
        browser.__tcfapi?.("addEventListener", 2, (data, success) => {
          if (!active || !success) return;
          listenerId = data.listenerId ?? listenerId;
          if (data.eventStatus === "cmpuishown") {
            queue.pauseAdRequests = 1;
            setAllowed(false);
          } else {
            browser.googlefc?.callbackQueue?.push({ CONSENT_MODE_DATA_READY: updateConsent });
          }
        });
      },
    });
    callbacks.push({ CONSENT_MODE_DATA_READY: updateConsent });

    // The official publisher tag starts the configured CMP. Ad requests stay paused.
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "no-referrer";
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${publisherId}`;
    script.onload = () => { if (active) setLoaded(true); };
    script.onerror = () => { if (active) setLoaded(false); };
    attachDocumentNonce(script);
    document.head.append(script);
    return () => {
      active = false;
      queue.pauseAdRequests = 1;
      if (listenerId !== undefined) browser.__tcfapi?.("removeEventListener", 2, () => {}, listenerId);
      script.remove();
    };
  }, [publisherId]);

  useEffect(() => {
    const queue = (window as AdvertisingWindow).adsbygoogle;
    if (!allowed || !loaded || !queue || requested.current || changing.current) return;
    requested.current = true;
    try {
      queue.pauseAdRequests = 0;
      queue.push({});
    } catch {
      queue.pauseAdRequests = 1;
      setLoaded(false);
    }
  }, [allowed, loaded]);

  function changeChoice() {
    const browser = window as AdvertisingWindow;
    changing.current = true;
    if (browser.adsbygoogle) browser.adsbygoogle.pauseAdRequests = 1;
    setAllowed(false);
    browser.googlefc?.showRevocationMessage?.();
  }

  return <section className="public-services" aria-label="Advertising preferences">
    <div className="ad-space">
      {allowed && loaded && <ins className="adsbygoogle" data-ad-client={publisherId} data-ad-slot={slot} />}
    </div>
    <div className="ad-controls">
      {ready && <button type="button" className="text-link" onClick={changeChoice}>Change advertising preferences</button>}
    </div>
  </section>;
}
