"use client";

import { useId, useRef, useState } from "react";

export function CopyField({ label, value, share }: {
  label: string; value: string; share?: { title: string; text?: string; onClick: () => void };
}) {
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

  async function nativeShare() {
    if (!share) return;
    share.onClick();
    const data = { title: share.title, ...(share.text && { text: share.text }), url: value };
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
        await navigator.share(data);
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    await copy();
  }

  return <div className="copy-field">
    <label htmlFor={id}>{label}</label>
    <div className="field-and-button">
      <input id={id} ref={input} value={value} readOnly spellCheck={false} />
      {share && <button className="button button-primary" type="button" onClick={nativeShare}>Share link</button>}
      <button className="button button-secondary" type="button" onClick={() => { share?.onClick(); void copy(); }}>Copy link</button>
    </div>
    <p className="copy-status" role="status">{status}</p>
  </div>;
}
