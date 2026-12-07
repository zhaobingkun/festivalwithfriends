"use client";

import { useFormStatus } from "react-dom";

export function PaymentSubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="button button-primary" disabled={pending}>
    {pending ? "Opening checkout…" : label}
  </button>;
}
