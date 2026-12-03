"use client";

import { useId, useRef, useState } from "react";

export function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Link copied.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setStatus("Link selected. Copy it using your device.");
    }
  }

  return <div className="copy-field">
    <label htmlFor={id}>{label}</label>
    <div className="field-and-button">
      <input id={id} ref={input} value={value} readOnly spellCheck={false} />
      <button className="button button-secondary" type="button" onClick={copy}>Copy link</button>
    </div>
    <p className="copy-status" role="status">{status}</p>
  </div>;
}
