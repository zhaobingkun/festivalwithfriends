import seasonalContent from "../../configs/content/festivals.en.json";

const vendorPages = new Set(["/", "/how-it-works", ...Object.entries(seasonalContent)
  .flatMap(([key, { landing }]) => [`/${key}`, landing.path])]);
const adsOrigins = [
  "https://*.googlesyndication.com", "https://*.doubleclick.net", "https://*.google.com",
  "https://*.googletagservices.com", "https://fundingchoicesmessages.google.com",
];
const analyticsOrigins = ["https://*.google-analytics.com", "https://*.analytics.google.com"];
const turnstile = "https://challenges.cloudflare.com";

export function newNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export function allowsNativePost(path: string) {
  return path === "/create" || /^\/c\/[^/]+\/gift\/[^/]+$/.test(path);
}

export function documentPolicy(nonce: string, pathname: string, production: boolean) {
  const google = production && vendorPages.has(pathname);
  const challenge = allowsNativePost(pathname) ? [turnstile] : [];
  const ad = google ? adsOrigins : [];
  const analytics = google ? analyticsOrigins : [];
  const frames = [...challenge, ...ad];
  return [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'self'`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${google ? " " + [...ad, ...analytics].join(" ") : ""}`,
    `connect-src 'self' ${[...frames, ...analytics].join(" ")}`.trimEnd(),
    `frame-src ${frames.length ? frames.join(" ") : "'none'"}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
