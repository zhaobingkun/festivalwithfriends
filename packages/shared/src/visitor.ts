export const visitorCookie = "__Host-ff_visitor";
export const visitorCookieLifetime = 365 * 24 * 60 * 60;

export function validVisitor(value: string | undefined) {
  return value && /^[a-zA-Z0-9_-]{22}$/.test(value) ? value : undefined;
}

export function opaqueToken(bytes: number) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
