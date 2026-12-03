"use client";

import { useId, useRef, useState } from "react";

export function ConfirmDelete({ title, description, label, onDelete, disabled }: {
  title: string; description: string; label: string; onDelete: () => Promise<void>; disabled?: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setPending(true);
    setError("");
    try {
      await onDelete();
      modal.current?.close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The deletion could not be completed.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <button className="text-link delete-link" type="button" disabled={disabled} onClick={() => {
      setError("");
      modal.current?.showModal();
      cancel.current?.focus();
    }}>{label}</button>
    <dialog className="wish-dialog" ref={modal} aria-labelledby={id} onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h2 id={id}>{title}</h2>
      <p>{description}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button ref={cancel} className="button button-secondary" type="button" onClick={() => modal.current?.close()} disabled={pending}>Cancel</button>
        <button className="button button-danger" type="button" onClick={remove} disabled={pending}>{pending ? "Deleting…" : label}</button>
      </div>
    </dialog>
  </>;
}
