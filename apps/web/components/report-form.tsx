"use client";

import { useId, useState, type FormEvent } from "react";
import { mutate } from "../lib/client-api";

export function ReportForm({ slug, giftId }: { slug: string; giftId?: string }) {
  const id = useId();
  const [status, setStatus] = useState<"idle" | "pending" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason")?.toString().trim();
    if (status !== "idle") return;
    if (!reason) {
      setError("Enter a reason for reporting.");
      return;
    }
    setStatus("pending");
    setError("");
    try {
      await mutate("/reports", "POST", { slug, giftId, reason });
      setStatus("sent");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "This report could not be sent.");
      setStatus("idle");
    }
  }

  return <details className="report-panel">
    <summary>Report this {giftId ? "wish" : "calendar"}</summary>
    {status === "sent" ? <p role="status">Thanks. Your report was received.</p> : <form method="post" onSubmit={submit}>
      <div className="field">
        <label htmlFor={id}>Reason for reporting</label>
        <textarea id={id} name="reason" required maxLength={500} rows={3} />
      </div>
      <button className="button button-secondary" type="submit" disabled={status === "pending"}>
        {status === "pending" ? "Sending report…" : "Send report"}
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>}
  </details>;
}
