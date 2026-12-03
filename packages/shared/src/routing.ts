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
