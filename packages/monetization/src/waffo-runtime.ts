import { z } from "zod";

export const waffoOfficialOrigin = "https://api.waffo.ai";
export const waffoCheckoutPath = "/v1/actions/checkout/create-session";
export const waffoHostedOrigins = ["https://pancake.waffo.ai", "https://checkout.waffo.ai"] as const;

export const waffoModeSchema = z.enum(["test", "live"]);
export const waffoStoreSlugSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/);
export const waffoStoreIdSchema = z.string().regex(/^STO_[A-Za-z0-9]{1,120}$/);
export const waffoProductIdSchema = z.string().regex(/^PROD_[A-Za-z0-9]{1,120}$/);
export const waffoOrderIdSchema = z.string().regex(/^ORD_[A-Za-z0-9]{1,120}$/);
export const waffoMerchantIdSchema = z.string().regex(/^MER_[A-Za-z0-9]{1,120}$/);
const uuidSchema = z.uuid().transform((value) => value.toLowerCase());
const currencySchema = z.string().regex(/^[A-Z]{3}$/);

export const waffoRuntimeConfigSchema = z.object({
  mode: waffoModeSchema,
  storeSlug: waffoStoreSlugSchema,
  storeId: waffoStoreIdSchema,
  merchantId: waffoMerchantIdSchema,
  merchantPrivateKey: z.string().min(64),
  webhookPublicKey: z.string().min(64),
  apiOrigin: z.url().optional(),
});

export type WaffoRuntimeConfig = z.infer<typeof waffoRuntimeConfigSchema>;

const checkoutReplySchema = z.object({
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  checkoutUrl: z.url(),
});

const encoder = new TextEncoder();

function normalizePem(pem: string) {
  return pem.replace(/\\n/g, "\n").trim();
}

function fromBase64(input: string): Uint8Array {
  const clean = input.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function pemToDer(pem: string, label: "PUBLIC KEY" | "PRIVATE KEY"): Uint8Array {
  const normalized = normalizePem(pem);
  const match = normalized.match(new RegExp(`^-----BEGIN ${label}-----([\\s\\S]+?)-----END ${label}-----$`));
  if (match) return fromBase64(match[1]);
  // Also accept raw Base64 DER strings copied directly from the Waffo Pancake Dashboard.
  const compact = normalized.replace(/\s+/g, "");
  if (/^[A-Za-z0-9+/]{64,}={0,2}$/.test(compact) && !normalized.includes("-----BEGIN ")) {
    return fromBase64(compact);
  }
  throw new Error(`Invalid PEM ${label}.`);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function currencyDecimals(currency: string): number {
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
  return format.resolvedOptions().maximumFractionDigits ?? 2;
}

export function formatMinorAmount(amountMinor: number, currency: string): string {
  const decimals = currencyDecimals(currency);
  if (decimals === 0) return String(amountMinor);
  const scale = 10 ** decimals;
  const whole = Math.floor(amountMinor / scale);
  const fraction = String(amountMinor % scale).padStart(decimals, "0");
  return `${whole}.${fraction}`;
}

export function parseMinorAmount(value: string | number | undefined, currency: string): number | undefined {
  if (value === undefined) return undefined;
  const raw = String(value).trim();
  const decimals = currencyDecimals(currency);
  if (decimals === 0) {
    if (!/^\d{1,12}(?:\.0+)?$/.test(raw)) return undefined;
    return Number(raw.split(".")[0]);
  }
  const pattern = new RegExp(`^\\d{1,12}(?:\\.\\d{1,${decimals}}0*)?$`);
  if (!pattern.test(raw)) return undefined;
  const [whole, fraction = ""] = raw.split(".");
  return Number(whole) * 10 ** decimals + Number(fraction.slice(0, decimals).padEnd(decimals, "0"));
}

export async function signWaffoMerchantRequest(
  path: string,
  body: string,
  timestampSec: string,
  privateKeyPem: string,
): Promise<string> {
  const keyBytes = pemToDer(privateKeyPem, "PRIVATE KEY");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    toArrayBuffer(keyBytes),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(body));
  const canonical = ["POST", path, timestampSec, toBase64(new Uint8Array(digest))].join("\n");
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(canonical));
  return toBase64(new Uint8Array(signature));
}

export async function verifyWaffoWebhookSignature(
  raw: ArrayBuffer | Uint8Array,
  header: string,
  publicKeyPem: string,
  now = Date.now(),
): Promise<boolean> {
  const fields = header.match(/^t=(\d{13}),\s*v1=([A-Za-z0-9+/=]{1,1024})$/);
  if (!fields) return false;
  const age = now - Number(fields[1]);
  if (age > 45 * 60_000 || age < -60_000) return false;
  try {
    const keyBytes = pemToDer(publicKeyPem, "PUBLIC KEY");
    const key = await crypto.subtle.importKey(
      "spki",
      toArrayBuffer(keyBytes),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const prefix = encoder.encode(`${fields[1]}.`);
    const bodyBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    const signed = new Uint8Array(prefix.byteLength + bodyBytes.byteLength);
    signed.set(prefix, 0);
    signed.set(bodyBytes, prefix.byteLength);
    const signature = fromBase64(fields[2]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, toArrayBuffer(signature), toArrayBuffer(signed));
  } catch {
    return false;
  }
}

export function isAllowedWaffoCheckoutUrl(
  checkoutUrl: string,
  storeSlug: string,
  sessionId: string,
  mockOrigin?: string,
): boolean {
  let url: URL;
  try {
    url = new URL(checkoutUrl);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  const officialHosted =
    (url.origin === "https://pancake.waffo.ai" && url.pathname === `/store/${storeSlug}/checkout/${sessionId}`) ||
    (url.origin === "https://checkout.waffo.ai" && url.pathname === `/${storeSlug}/checkout/${sessionId}`);
  if (officialHosted) return true;
  if (mockOrigin && mockOrigin !== waffoOfficialOrigin) {
    try {
      const allowed = new URL(mockOrigin);
      return url.origin === allowed.origin && url.pathname === `/store/${storeSlug}/checkout/${sessionId}`;
    } catch {
      return false;
    }
  }
  return false;
}

export type CreateCheckoutInput = {
  orderId: string;
  providerProductId: string;
  priceMinor: number;
  currency: string;
  successUrl?: string;
  cancelUrl?: string;
  expiresInSeconds?: number;
  idempotencyKey?: string;
};

export async function createWaffoCheckoutSession(
  config: WaffoRuntimeConfig,
  input: CreateCheckoutInput,
  send: typeof fetch = fetch,
): Promise<{ sessionId: string; checkoutUrl: string; expiresAt: number }> {
  const parsedConfig = waffoRuntimeConfigSchema.parse(config);
  const orderId = uuidSchema.parse(input.orderId);
  const productId = waffoProductIdSchema.parse(input.providerProductId);
  const currency = currencySchema.parse(input.currency);
  const expiresInSeconds = input.expiresInSeconds ?? 900;
  const apiOrigin = parsedConfig.apiOrigin ?? waffoOfficialOrigin;

  const payload: Record<string, unknown> = {
    productId,
    currency,
    orderMerchantExternalId: orderId,
    priceSnapshot: {
      amount: formatMinorAmount(input.priceMinor, currency),
      taxCategory: "digital_goods",
      taxIncluded: false,
    },
    allowPromotionCodes: false,
    expiresInSeconds,
    ...(input.successUrl && { successUrl: input.successUrl }),
    ...(input.cancelUrl && { cancelUrl: input.cancelUrl }),
  };

  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = await signWaffoMerchantRequest(waffoCheckoutPath, body, timestamp, parsedConfig.merchantPrivateKey);
  const idempotencyKey = input.idempotencyKey ?? `festival-checkout-${parsedConfig.storeId}-${orderId}`;

  const response = await send(new URL(waffoCheckoutPath, apiOrigin), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Merchant-Id": parsedConfig.merchantId,
      "X-Timestamp": timestamp,
      "X-Signature": signature,
      "X-Idempotency-Key": idempotencyKey,
    },
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {
    throw new Error("Could not reach the Waffo Pancake API.");
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Waffo Pancake API returned HTTP ${response.status}.`);
  }

  const envelope = z.object({ data: z.unknown(), errors: z.array(z.unknown()).optional() })
    .safeParse(await response.json().catch(() => undefined));
  if (!envelope.success || envelope.data.errors?.length || !envelope.data.data) {
    throw new Error("Waffo Pancake API rejected the checkout session request.");
  }

  const checkout = checkoutReplySchema.safeParse(envelope.data.data);
  if (!checkout.success) {
    throw new Error("Waffo Pancake API returned an unexpected checkout payload.");
  }
  const { sessionId, checkoutUrl } = checkout.data;
  if (!isAllowedWaffoCheckoutUrl(checkoutUrl, parsedConfig.storeSlug, sessionId, parsedConfig.apiOrigin)) {
    throw new Error("Unexpected Waffo hosted checkout address.");
  }

  return {
    sessionId,
    checkoutUrl,
    expiresAt: Math.floor(Date.now() / 1000) + expiresInSeconds,
  };
}

const baseWebhookEnvelope = z.object({
  id: z.string().min(1).max(128),
  mode: waffoModeSchema,
  storeId: waffoStoreIdSchema,
  eventType: z.string().min(1).max(128),
  data: z.record(z.string(), z.unknown()),
});

const completedOrderData = z.object({
  orderId: waffoOrderIdSchema,
  orderStatus: z.literal("completed"),
  paymentStatus: z.literal("succeeded"),
  currency: currencySchema,
  amount: z.union([z.string(), z.number()]),
  chargedAmount: z.union([z.string(), z.number()]).optional(),
  listPrice: z.object({
    subtotal: z.union([z.string(), z.number()]),
    total: z.union([z.string(), z.number()]),
  }).optional(),
  subtotal: z.union([z.string(), z.number()]).optional(),
  total: z.union([z.string(), z.number()]).optional(),
  productId: waffoProductIdSchema.optional(),
  orderMerchantExternalId: uuidSchema,
});

const lifecycleOrderData = z.object({
  orderId: waffoOrderIdSchema.optional(),
  orderMerchantExternalId: uuidSchema.nullish(),
});

export type ParsedWaffoWebhook =
  | { kind: "ignored"; eventId: string; eventType: string }
  | {
    kind: "paid";
    eventId: string;
    providerOrderId: string;
    localOrderId: string;
    currency: string;
    subtotalMinor: number;
    chargedMinor: number;
    providerProductId?: string;
  }
  | {
    kind: "lifecycle";
    status: "cancelled" | "refunded" | "disputed";
    eventId: string;
    providerOrderId?: string;
    localOrderId?: string;
  };

const lifecycleEventMap: Record<string, "cancelled" | "refunded" | "disputed"> = {
  "order.cancelled": "cancelled",
  "order.expired": "cancelled",
  "order.refunded": "refunded",
  "refund.succeeded": "refunded",
  "charge.refunded": "refunded",
  "order.disputed": "disputed",
  "dispute.created": "disputed",
  "chargeback.created": "disputed",
  "chargeback.filed": "disputed",
};

export function parseWaffoWebhookEvent(
  raw: ArrayBuffer | Uint8Array,
  expected: { mode: "test" | "live"; storeId: string },
): ParsedWaffoWebhook | { kind: "invalid"; reason: string } | { kind: "mismatch"; reason: string } {
  let decoded: unknown;
  try {
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    decoded = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    return { kind: "invalid", reason: "Malformed JSON payload." };
  }

  const envelope = baseWebhookEnvelope.safeParse(decoded);
  if (!envelope.success) return { kind: "invalid", reason: "Invalid webhook envelope." };
  const { id: eventId, mode, storeId, eventType, data } = envelope.data;
  if (mode !== expected.mode || storeId !== expected.storeId) {
    return { kind: "mismatch", reason: "Webhook mode or store does not match configuration." };
  }

  if (eventType === "order.completed") {
    const parsed = completedOrderData.safeParse(data);
    if (!parsed.success) return { kind: "invalid", reason: "Invalid completed order notification." };
    const order = parsed.data;
    const subtotal = parseMinorAmount(order.listPrice?.subtotal ?? order.subtotal ?? order.amount, order.currency);
    const total = parseMinorAmount(order.listPrice?.total ?? order.total ?? order.chargedAmount ?? order.amount, order.currency);
    const charged = parseMinorAmount(order.chargedAmount ?? order.amount, order.currency);
    const amount = parseMinorAmount(order.amount, order.currency);
    if (
      subtotal === undefined || subtotal <= 0 ||
      total === undefined || total < subtotal ||
      charged !== total || amount !== charged
    ) {
      return { kind: "mismatch", reason: "Webhook payment amount is inconsistent." };
    }
    return {
      kind: "paid",
      eventId,
      providerOrderId: order.orderId,
      localOrderId: order.orderMerchantExternalId,
      currency: order.currency,
      subtotalMinor: subtotal,
      chargedMinor: charged,
      providerProductId: order.productId,
    };
  }

  const mappedStatus = lifecycleEventMap[eventType];
  if (mappedStatus) {
    const parsed = lifecycleOrderData.safeParse(data);
    if (!parsed.success || (!parsed.data.orderId && !parsed.data.orderMerchantExternalId)) {
      return { kind: "invalid", reason: "Lifecycle notification missing order reference." };
    }
    return {
      kind: "lifecycle",
      status: mappedStatus,
      eventId,
      providerOrderId: parsed.data.orderId,
      localOrderId: parsed.data.orderMerchantExternalId ?? undefined,
    };
  }

  return { kind: "ignored", eventId, eventType };
}
