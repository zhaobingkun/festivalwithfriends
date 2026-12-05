"use client";

import { useFormStatus } from "react-dom";

export function LocalPaymentSubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="button button-secondary" disabled={pending}>
    {pending ? "Creating test order…" : label}
  </button>;
}
