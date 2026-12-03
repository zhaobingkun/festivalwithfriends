"use client";

import { useActionState, useEffect, useState } from "react";
import { CopyField } from "../../../components/copy-field";
import { rotateRecoveryLink } from "./actions";

export function RotationForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(rotateRecoveryLink, {});
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return <details className="recovery-note">
    <summary>Replace your recovery link</summary>
    <p>A replacement closes your other management sessions and expires your old recovery link.</p>
    {state.recoveryUrl && <CopyField label="New private recovery link" value={state.recoveryUrl} />}
    {state.error && <p role="alert" className="form-error">{state.error}</p>}
    <noscript><p>Enable JavaScript to replace your recovery link.</p></noscript>
    <form action={action}>
      <input type="hidden" name="slug" value={slug} />
      <button type="submit" className="button button-secondary" disabled={!ready || pending}>{pending ? "Replacing…" : "Replace recovery link"}</button>
    </form>
  </details>;
}
