export type TrustedSite = { hostname: string; siteKey: string };

export type SiteHosts = Readonly<Record<string, string>>;

export function resolveSite(url: URL, hosts: SiteHosts): TrustedSite | undefined {
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!Object.hasOwn(hosts, hostname)) return undefined;
  return { hostname, siteKey: hosts[hostname] };
}

export function isApiPath(pathname: string) {
  return pathname === "/api/v1" || pathname.startsWith("/api/v1/");
}

export function isPaymentWebhookPath(request: Request) {
  return request.method === "POST" && new URL(request.url).pathname === "/api/v1/payments/webhook";
}

export function isLocalPaymentWebhook(request: Request, environment: string) {
  return environment === "development" && isPaymentWebhookPath(request);
}

export function acceptsWrite(request: Request, url = new URL(request.url)) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
  const site = request.headers.get("Sec-Fetch-Site");
  return url.origin !== "null" && request.headers.get("Origin") === url.origin &&
    (!site || site === "same-origin");
}
