"use client";

import { useEffect, useRef, useState } from "react";
import type { Verification } from "../lib/catalog";
import { attachDocumentNonce } from "../lib/script-nonce";

type Widget = {
  render(container: HTMLElement, options: {
    sitekey: string;
    action: "create" | "gift";
    size: "compact";
    "response-field": false;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }): string;
  remove(id: string): void;
};
type TurnstileWindow = Window & { turnstile?: Widget };
let loading: Promise<Widget> | undefined;

function loadWidget(): Promise<Widget> {
  const browser = window as TurnstileWindow;
  if (browser.turnstile) return Promise.resolve(browser.turnstile);
  return loading ??= new Promise<Widget>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.referrerPolicy = "no-referrer";
    attachDocumentNonce(script);
    function fail() {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error("Verification could not load."));
    }
    const timer = window.setTimeout(fail, 8000);
    script.onerror = fail;
    script.onload = () => {
      if (!browser.turnstile) return fail();
      window.clearTimeout(timer);
      resolve(browser.turnstile);
    };
    document.head.append(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
}

export function TurnstileChallenge({ config, action, refresh, onToken }: {
  config: Verification; action: "create" | "gift"; refresh: object; onToken: (token: string) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const siteKey = config.siteKey;

  useEffect(() => {
    const element = holder.current;
    if (!siteKey || !element) return;
    let active = true;
    let widget: Widget | undefined;
    let id: string | undefined;
    onToken("");
    setMessage("Loading verification…");
    setFailed(false);
    const fail = () => {
      if (!active) return;
      onToken("");
      setFailed(true);
      setMessage("Verification is temporarily unavailable.");
    };
    void loadWidget().then((api) => {
      if (!active) return;
      widget = api;
      setMessage("Complete the verification to continue.");
      id = api.render(element, {
        sitekey: siteKey,
        action,
        size: "compact",
        "response-field": false,
        callback: (token) => {
          if (!active) return;
          onToken(token);
          setFailed(false);
          setMessage("Verification complete.");
        },
        "expired-callback": () => {
          if (!active) return;
          onToken("");
          setMessage("Verification expired. Complete it again.");
        },
        "error-callback": fail,
      });
    }).catch(fail);
    return () => {
      active = false;
      if (id !== undefined) widget?.remove(id);
    };
  }, [siteKey, action, refresh, onToken, attempt]);

  if (!siteKey) return <p className="form-error">Verification is temporarily unavailable. Please try again later.</p>;
  return <div className="turnstile-check">
    <div ref={holder} />
    <p role="status" className="field-help">{message}</p>
    {failed && <button type="button" className="button button-secondary" onClick={() => setAttempt((value) => value + 1)}>Retry verification</button>}
    <noscript><p>Enable JavaScript to complete verification.</p></noscript>
  </div>;
}
