import { z } from "zod";

export { verifyPaymentSignature } from "./payment-signature";
export {
  createWaffoCheckoutSession,
  currencyDecimals,
  formatMinorAmount,
  isAllowedWaffoCheckoutUrl,
  parseMinorAmount,
  parseWaffoWebhookEvent,
  signWaffoMerchantRequest,
  verifyWaffoWebhookSignature,
  waffoCheckoutPath,
  waffoHostedOrigins,
  waffoMerchantIdSchema,
  waffoModeSchema,
  waffoOfficialOrigin,
  waffoOrderIdSchema,
  waffoProductIdSchema,
  waffoRuntimeConfigSchema,
  waffoStoreIdSchema,
  waffoStoreSlugSchema,
  type CreateCheckoutInput,
  type ParsedWaffoWebhook,
  type WaffoRuntimeConfig,
} from "./waffo-runtime";

export const monetizationMode = z.enum(["FREE", "ADS_ONLY", "PAID_ONLY", "HYBRID"]);
export const featureKeySchema = z.string().max(128).regex(/^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/);
export const featurePolicySchema = z.object({
  enabled: z.boolean(),
  accessMode: z.enum(["free", "paid"]),
  priceMinor: z.number().int().nonnegative(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  productKey: z.string().min(1).max(128).nullable(),
}).refine((policy) => policy.accessMode === "free" || (policy.priceMinor > 0 && policy.productKey !== null),
  { message: "Paid features require a positive price and product key." });

const privateRoutePrefixes = ["/api", "/c", "/create", "/manage", "/recover", "/auth", "/success", "/error"];

export const adsPolicySchema = z.object({
  enabled: z.boolean(),
  publisherId: z.string().regex(/^ca-pub-\d+$/).nullable(),
  slots: z.array(z.string().regex(/^\d+$/)).max(50),
  routeAllowlist: z.array(z.string().max(160).regex(/^\/(?:[a-z0-9-]+\/?)*$/)).max(100),
}).refine((policy) => !policy.enabled || Boolean(policy.publisherId && policy.slots.length && policy.routeAllowlist.length),
  { message: "Enabled ads require a publisher, slot and explicit route allowlist." })
  .refine(({ routeAllowlist }) => routeAllowlist.every((route) =>
    !privateRoutePrefixes.some((prefix) => route === prefix || route.startsWith(`${prefix}/`))),
  { path: ["routeAllowlist"], message: "Private and operational routes cannot load advertisements." });

export type MonetizationMode = z.infer<typeof monetizationMode>;
export type FeaturePolicy = z.infer<typeof featurePolicySchema>;
export type AdsPolicy = z.infer<typeof adsPolicySchema>;

export const freeAds: AdsPolicy = { enabled: false, publisherId: null, slots: [], routeAllowlist: [] };

const modes = {
  FREE: { ads: false, paid: false },
  ADS_ONLY: { ads: true, paid: false },
  PAID_ONLY: { ads: false, paid: true },
  HYBRID: { ads: true, paid: true },
} satisfies Record<MonetizationMode, { ads: boolean; paid: boolean }>;

export function resolveMonetization(input: {
  siteMode: MonetizationMode | undefined;
  festivalMode?: MonetizationMode;
  allowAds: boolean;
  allowTestPayments: boolean;
}) {
  const site = modes[input.siteMode ?? "FREE"];
  const festival = input.festivalMode ? modes[input.festivalMode] : site;
  const ads = site.ads && festival.ads;
  const paid = site.paid && festival.paid && input.allowTestPayments;
  const mode = paid ? (ads ? "HYBRID" : "PAID_ONLY") : (ads ? "ADS_ONLY" : "FREE");

  return { mode, adsEligible: ads && input.allowAds, paymentsEligible: paid } as const;
}

export function checkFeatureAccess(input: {
  available: boolean;
  paymentsEligible: boolean;
  policy?: FeaturePolicy | null;
  configVersion: string;
}) {
  const enabled = input.available && input.policy !== null && (input.policy?.enabled ?? true);
  const paid = enabled && input.paymentsEligible && input.policy?.accessMode === "paid" ? input.policy : undefined;
  return {
    enabled,
    allowed: enabled && !paid,
    reason: !enabled ? "FEATURE_DISABLED" : paid ? "PAYMENT_DISABLED" : "FREE",
    effectivePrice: {
      amountMinor: paid?.priceMinor ?? 0,
      currency: input.policy?.currency ?? "USD",
    },
    configVersion: input.configVersion,
  } as const;
}

type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface PaymentProvider {
  createCheckout(input: { productKey: string; amountMinor: number; currency: string }): Promise<{ reference: string; url: string }>;
  verifyWebhook(body: string, headers: Headers): Promise<{ eventId: string; reference: string; status: PaymentStatus }>;
  queryPayment(reference: string): Promise<{ status: PaymentStatus }>;
  refund(reference: string): Promise<{ reference: string }>;
}

export class DisabledPaymentProvider implements PaymentProvider {
  async createCheckout(): Promise<never> { throw new Error("PAYMENT_DISABLED"); }
  async verifyWebhook(): Promise<never> { throw new Error("PAYMENT_DISABLED"); }
  async queryPayment(): Promise<never> { throw new Error("PAYMENT_DISABLED"); }
  async refund(): Promise<never> { throw new Error("PAYMENT_DISABLED"); }
}
