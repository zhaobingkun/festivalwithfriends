import { z } from "zod";

const testOrigin = "https://test-api.creem.io";
const apiKeySchema = z.string().min(12).max(256).regex(/^[!-~]+$/);
const productIdSchema = z.string().regex(/^prod_[A-Za-z0-9_-]{1,120}$/);
const referenceSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const checkoutIdSchema = z.string().regex(/^ch(?:k)?_[A-Za-z0-9_-]{1,120}$/);
const currencySchema = z.string().regex(/^[A-Z]{3}$/);
const amountSchema = z.int().nonnegative();
const offerSchema = z.object({ productId: productIdSchema, priceMinor: amountSchema.positive(), currency: currencySchema });
type Offer = z.infer<typeof offerSchema>;

const productSchema = z.object({
  id: productIdSchema, mode: z.literal("test"), object: z.literal("product"),
  billing_type: z.literal("onetime"), status: z.literal("active"),
  price: amountSchema, currency: currencySchema,
});
const receiptSchema = z.object({
  id: z.string().regex(/^ord_[A-Za-z0-9_-]{1,120}$/),
  mode: z.literal("test"), object: z.literal("order"),
  product: productIdSchema, amount: amountSchema, currency: currencySchema,
  type: z.literal("onetime"), status: z.literal("paid"),
  amount_due: amountSchema.positive(), amount_paid: amountSchema.positive(),
  tax_amount: amountSchema.nullish(), discount_amount: z.literal(0).nullish(), fx_currency: currencySchema.nullish(),
});
const checkoutSchema = z.object({
  id: checkoutIdSchema, mode: z.literal("test"), object: z.literal("checkout"),
  status: z.enum(["pending", "processing", "completed", "expired"]),
  product: z.union([productIdSchema, z.object({ id: productIdSchema, mode: z.literal("test") })]),
  request_id: referenceSchema,
  units: z.literal(1).optional(),
  checkout_url: z.string().max(1024).optional(),
  order: z.unknown().optional(),
});
const eventSchema = z.object({ id: referenceSchema, eventType: z.string(), object: z.looseObject({ request_id: referenceSchema.optional() }) });

function validateCheckout(payload: unknown, offer: Offer, reference: string) {
  const result = checkoutSchema.safeParse(payload);
  if (!result.success) throw new Error("Creem returned an unexpected test checkout.");
  const checkout = result.data;
  const productId = typeof checkout.product === "string" ? checkout.product : checkout.product.id;
  if (checkout.request_id !== reference || productId !== offer.productId) {
    throw new Error("Creem test checkout does not match the supplied reference and product.");
  }
  return checkout;
}

function hostedCheckoutUrl(value: string | undefined, checkoutId: string) {
  const url = value && URL.canParse(value) ? new URL(value) : undefined;
  if (!url || url.origin !== "https://checkout.creem.io" || url.username || url.password ||
      url.pathname !== `/${checkoutId}`) {
    throw new Error("Creem returned an unexpected hosted checkout address.");
  }
  return url.href;
}

function paidReceipt(checkout: z.infer<typeof checkoutSchema>, offer: Offer) {
  const parsed = receiptSchema.safeParse(checkout.order);
  if (!parsed.success) throw new Error("Creem test checkout has no matching paid one-time order.");
  const order = parsed.data;
  const dueMatches = order.amount_due === order.amount || order.amount_due === order.amount + (order.tax_amount ?? 0);
  if (order.product !== offer.productId || order.amount !== offer.priceMinor || order.currency !== offer.currency ||
      (order.fx_currency && order.fx_currency !== offer.currency) ||
      order.amount_paid !== order.amount_due || !dueMatches) {
    throw new Error("Creem test order does not match the expected product, currency and amount.");
  }
  return { checkoutId: checkout.id, status: "completed" as const, providerOrderId: order.id,
    priceMinor: order.amount, chargedMinor: order.amount_paid, currency: order.currency };
}

// Call after verifying the provider signature on the raw bytes.
export function inspectCreemTestEvent(payload: unknown, expected: Offer, id: string, reference: string) {
  const offer = offerSchema.parse(expected);
  const envelope = eventSchema.parse(payload);
  if (envelope.eventType !== "checkout.completed" || envelope.object.request_id !== reference) return undefined;
  const checkout = validateCheckout(envelope.object, offer, reference);
  if (checkout.id !== id || checkout.status !== "completed") throw new Error("Creem test event does not match the completed checkout.");
  return { eventId: envelope.id, ...paidReceipt(checkout, offer) };
}

export function createCreemSandbox(apiKey: string, send: typeof fetch = fetch) {
  if (!apiKeySchema.safeParse(apiKey).success) throw new Error("A Creem Test Mode API key is required.");

  async function call(path: string, requestBody?: object) {
    const url = new URL(`${testOrigin}/v1/${path}`);
    const headers = new Headers({ Accept: "application/json", "x-api-key": apiKey });
    if (requestBody) headers.set("Content-Type", "application/json");
    const response = await send(url, {
      method: requestBody ? "POST" : "GET", headers, redirect: "error",
      signal: AbortSignal.timeout(10_000), body: requestBody && JSON.stringify(requestBody),
    }).catch(() => { throw new Error("Could not reach the Creem Test Mode API."); });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Creem Test Mode API returned HTTP ${response.status}.`);
    }
    return await response.json().catch(() => { throw new Error("Creem Test Mode API did not return valid JSON."); }) as unknown;
  }

  async function checkProduct(expected: Offer) {
    const offer = offerSchema.parse(expected);
    const reply = productSchema.safeParse(await call(`products/${offer.productId}`));
    if (!reply.success || reply.data.id !== offer.productId || reply.data.price !== offer.priceMinor ||
        reply.data.currency !== offer.currency) {
      throw new Error("Creem test product must be active, one-time, and match the expected ID, price and currency.");
    }
    return offer;
  }

  return {
    checkProduct,
    async startCheckout(offer: Offer, reference: string) {
      referenceSchema.parse(reference);
      const expected = await checkProduct(offer);
      const checkout = validateCheckout(await call("checkouts", {
        product_id: expected.productId, units: 1, request_id: reference,
      }), expected, reference);
      if (checkout.status !== "pending") throw new Error("Creem test checkout is not awaiting payment.");
      return { checkoutId: checkout.id, reference, checkoutUrl: hostedCheckoutUrl(checkout.checkout_url, checkout.id) };
    },
    async inspectCheckout(expected: Offer, id: string, reference: string) {
      const offer = offerSchema.parse(expected);
      checkoutIdSchema.parse(id);
      referenceSchema.parse(reference);
      const checkout = validateCheckout(await call(`checkouts?${new URLSearchParams({ checkout_id: id })}`), offer, reference);
      if (checkout.id !== id) throw new Error("Creem returned a different test checkout.");
      if (checkout.status !== "completed") return { checkoutId: id, status: checkout.status };

      return paidReceipt(checkout, offer);
    },
  };
}
