import seasonalContent from "../../configs/content/festivals.en.json";

const seasonalPages = Object.entries(seasonalContent)
  .flatMap(([key, { landing }]) => [`/${key}`, landing.path]);
const vendorPages = new Set(["/", "/how-it-works", ...seasonalPages]);
export const publicTagPages = new Set([
  "/", "/themes", "/how-it-works", "/faq", "/about", "/contact", "/privacy", "/terms",
  ...seasonalPages,
]);
const adsOrigins = [
  "https://*.googlesyndication.com", "https://*.doubleclick.net", "https://*.google.com",
  "https://*.googletagservices.com", "https://fundingchoicesmessages.google.com",
];
const analyticsOrigins = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://*.google-analytics.com", "https://*.analytics.google.com",
  "https://www.pvuv.ai", "https://in.pvuv.ai",
];
const turnstile = "https://challenges.cloudflare.com";

export function newNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export function allowsNativePost(path: string) {
  return path === "/create" || /^\/c\/[^/]+\/gift\/[^/]+$/.test(path);
}

export function documentPolicy(
  nonce: string,
  pathname: string,
  production: boolean,
  options?: { paymentsEnabled?: boolean; paymentCheckoutOrigin?: string },
) {
  const adsAllowed = production && vendorPages.has(pathname);
  const analyticsAllowed = production && publicTagPages.has(pathname);
  const challenge = allowsNativePost(pathname) ? [turnstile] : [];
  const ad = adsAllowed ? adsOrigins : [];
  const analytics = analyticsAllowed ? analyticsOrigins : [];
  const frames = [...challenge, ...ad];
  const media = [...ad, ...analytics];
  const manageCheckout = options?.paymentsEnabled === true && /^\/manage\/[^/]+$/.test(pathname);
  const formActions = manageCheckout
    ? ["'self'", "https://pancake.waffo.ai", "https://checkout.waffo.ai", ...(options?.paymentCheckoutOrigin ? [options.paymentCheckoutOrigin] : [])]
    : ["'self'"];
  return [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'self'`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${media.length ? " " + media.join(" ") : ""}`,
    `connect-src 'self' ${[...frames, ...analytics].join(" ")}`.trimEnd(),
    `frame-src ${frames.length ? frames.join(" ") : "'none'"}`,
    "object-src 'none'",
    "base-uri 'none'",
    `form-action ${formActions.join(" ")}`,
    "frame-ancestors 'none'",
  ].join("; ");
}
