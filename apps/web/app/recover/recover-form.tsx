"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { recoverCalendar } from "./actions";

export function RecoverForm() {
  const [link, setLink] = useState("");
  const [ready, setReady] = useState(false);
  const [state, action, pending] = useActionState(recoverCalendar, {}, "/recover");
  const error = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (window.location.hash.length > 1) {
      setLink(window.location.href);
      const next = new URL(window.location.href);
      next.hash = "";
      window.history.replaceState(window.history.state, "", next);
    }
    setReady(true);
  }, []);
  useEffect(() => { if (state.error) error.current?.focus(); }, [state]);

  return <form action={action} className="create-panel standalone-form">
    <div className="field">
      <label htmlFor="recovery-link">Private recovery link</label>
      <input id="recovery-link" type="password" name="recoveryLink" spellCheck={false} required
        value={link} onChange={(event) => setLink(event.target.value)} />
    </div>
    {state.error && <p ref={error} className="form-error" tabIndex={-1} role="alert">{state.error}</p>}
    <noscript><p>Enable JavaScript to recover your calendar.</p></noscript>
    <button type="submit" className="button button-primary" disabled={!ready || pending}>{pending ? "Recovering…" : "Recover calendar"}</button>
  </form>;
}
