import { cookies } from "next/headers";
import { siteApi } from "./server-api";

export function textField(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function saveApiCookies(response: Response) {
  const store = await cookies();
  for (const cookie of response.headers.getSetCookie()) {
    const value = /^(__Host-ff_(?:visitor|manage_[a-zA-Z0-9_-]+))=([a-zA-Z0-9_-]+);/.exec(cookie);
    const age = /;\s*Max-Age=(\d+)/i.exec(cookie);
    if (value && age) {
      store.set(value[1], value[2], {
        maxAge: Number(age[1]), httpOnly: true, secure: true, sameSite: "lax", path: "/",
      });
    }
  }
}

export function submitApi(path: string, input: unknown, idempotencyKey?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  return siteApi(path, { method: "POST", headers, body: JSON.stringify(input) }, { cookies: true });
}

export async function errorMessage(response: Response) {
  const reply: { error?: { message?: string } } | undefined = await response.json().catch(() => undefined);
  return reply?.error?.message ?? "The service is temporarily unavailable. Try again in a moment.";
}

export async function formRequestKey(seed: string, payload: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([seed, payload])));
  return Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, "0")).join("");
}
