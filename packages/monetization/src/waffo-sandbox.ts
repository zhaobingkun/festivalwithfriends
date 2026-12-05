import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { z } from "zod";

const origin = "https://api.waffo.ai";
const graphqlPath = "/v1/graphql";
const checkoutPath = "/v1/actions/checkout/create-session";
const storeId = z.string().regex(/^STO_[A-Za-z0-9]{1,120}$/);
const productId = z.string().regex(/^PROD_[A-Za-z0-9]{1,120}$/);
const orderId = z.string().regex(/^ORD_[A-Za-z0-9]{1,120}$/);
const merchantId = z.string().regex(/^MER_[A-Za-z0-9]{1,120}$/);
const orderReference = z.uuid().transform((value) => value.toLowerCase());
const offerSchema = z.object({
  storeSlug: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/), storeId, productId,
  currency: z.literal("USD"), priceMinor: z.int().positive(),
});
type Offer = z.infer<typeof offerSchema>;
type Merchant = { id: string; privateKey: string };

function usdMinor(value: string) {
  const [whole, decimals = ""] = value.split(".");
  if (!/^\d{1,12}(?:\.\d{1,2}0*)?$/.test(value)) return undefined;
  return Number(whole) * 100 + Number(decimals.slice(0, 2).padEnd(2, "0"));
}

const storeSchema = z.object({ id: storeId, slug: z.string(), onetimeProducts: z.array(z.object({
  id: productId, status: z.string(), prices: z.array(z.object({ currency: z.string(), priceInfo: z.object({ amount: z.string() }) })),
})) });
const publicStore = z.object({ store: storeSchema });
const merchantTestStore = z.object({ store: storeSchema.extend({ prodEnabled: z.literal(false) }) });
const storeFields = "id slug onetimeProducts { id status prices { currency priceInfo { amount } } }";
const checkoutSchema = z.object({ sessionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/), checkoutUrl: z.url() });

async function callWaffo(path: typeof graphqlPath | typeof checkoutPath, body: string,
  credentials: Record<string, string>, send: typeof fetch) {
  const result = await send(new URL(path, origin), {
    method: "POST", headers: { "Content-Type": "application/json", ...credentials },
    body, redirect: "error", signal: AbortSignal.timeout(10_000),
  }).catch(() => { throw new Error("Could not reach the Waffo Pancake test API."); });
  if (!result.ok) {
    await result.body?.cancel();
    throw new Error(`Waffo Pancake test API returned HTTP ${result.status}.`);
  }
  const reply = z.object({ data: z.unknown(), errors: z.array(z.unknown()).optional() })
    .safeParse(await result.json().catch(() => undefined));
  if (!reply.success || reply.data.errors?.length || !reply.data.data) throw new Error("Waffo rejected the test API request.");
  return reply.data.data;
}

function matchesOffer(store: z.infer<typeof storeSchema>, offer: Offer) {
  return store.id === offer.storeId && store.slug === offer.storeSlug &&
    store.onetimeProducts.some((product) => product.id === offer.productId && product.status === "active" &&
      product.prices.some(({ currency, priceInfo }) => currency === offer.currency && usdMinor(priceInfo.amount) === offer.priceMinor));
}

function checkedCheckout(reply: unknown, offer: Offer) {
  const result = checkoutSchema.safeParse(reply);
  if (!result.success) throw new Error("Waffo returned an unexpected test checkout.");
  const { sessionId, checkoutUrl } = result.data;
  const url = new URL(checkoutUrl);
  const hosted = (url.origin === "https://pancake.waffo.ai" && url.pathname === `/store/${offer.storeSlug}/checkout/${sessionId}`) ||
    (url.origin === "https://checkout.waffo.ai" && url.pathname === `/${offer.storeSlug}/checkout/${sessionId}`);
  if (!hosted || url.username || url.password) throw new Error("Unexpected Waffo hosted checkout address.");
  return { sessionId, checkoutUrl };
}

export function createWaffoSandbox(config: Offer, send: typeof fetch = fetch) {
  const offer = offerSchema.parse(config);
  const credentials = { "X-Store-Slug": offer.storeSlug, "X-Environment": "test" };

  async function checkProduct() {
    const result = publicStore.safeParse(await callWaffo(graphqlPath, JSON.stringify({
      query: `query SandboxProduct { store { ${storeFields} } }`,
    }), credentials, send));
    if (!result.success || !matchesOffer(result.data.store, offer)) {
      throw new Error("The active one-time test product did not match the configured store and price.");
    }
    return offer;
  }

  return {
    checkProduct,
    async startCheckout() {
      await checkProduct();
      const reply = await callWaffo(checkoutPath, JSON.stringify({
        productId: offer.productId, productType: "onetime", currency: offer.currency, allowPromotionCodes: false,
      }), credentials, send);
      return checkedCheckout(reply, offer);
    },
  };
}

export function verifyWaffoSignature(raw: Uint8Array, header: string, publicKey: string, now = Date.now()) {
  const fields = header.match(/^t=(\d{13}),\s*v1=([A-Za-z0-9+/=]{1,1024})$/);
  if (!fields) return false;
  const age = now - Number(fields[1]);
  if (age > 45 * 60_000 || age < -60_000) return false;
  try {
    const key = createPublicKey(publicKey);
    return key.asymmetricKeyType === "rsa" && verify("RSA-SHA256", Buffer.concat([Buffer.from(`${fields[1]}.`), raw]),
      key, Buffer.from(fields[2], "base64"));
  } catch {
    return false;
  }
}

const notification = z.object({
  id: z.string().min(1).max(128), mode: z.literal("test"), storeId, eventType: z.literal("order.completed"),
  data: z.object({ orderId, orderStatus: z.literal("completed"), paymentStatus: z.literal("succeeded"),
    currency: z.literal("USD"), amount: z.string(), chargedAmount: z.string().optional(),
    listPrice: z.object({ subtotal: z.string(), total: z.string() }).optional(),
    subtotal: z.string().optional(), total: z.string().optional(),
    orderMerchantExternalId: z.string().max(128).nullish(),
  }),
});

export function inspectWaffoTestPayment(raw: Uint8Array, signature: string, publicKey: string, config: Offer, expectedOrder: string) {
  if (!verifyWaffoSignature(raw, signature, publicKey)) throw new Error("Waffo test webhook signature is invalid or expired.");
  const offer = offerSchema.parse(config);
  const event = notification.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(raw)));
  if (!event.success || event.data.storeId !== offer.storeId || event.data.data.orderId !== orderId.parse(expectedOrder)) {
    throw new Error("Waffo notification does not match the expected completed test order.");
  }
  const { data } = event.data;
  const subtotal = usdMinor(data.listPrice?.subtotal ?? data.subtotal ?? "");
  const total = usdMinor(data.listPrice?.total ?? data.total ?? "");
  const charged = usdMinor(data.chargedAmount ?? data.amount);
  if (subtotal !== offer.priceMinor || total === undefined || total < subtotal ||
      charged !== total || usdMinor(data.amount) !== charged) {
    throw new Error("Waffo payment amount does not match the expected price and total.");
  }
  return { eventId: event.data.id, orderId: data.orderId, currency: data.currency, subtotalMinor: subtotal, chargedMinor: charged,
    ...(data.orderMerchantExternalId && { orderReference: data.orderMerchantExternalId }) };
}

const amount = z.union([z.string(), z.number()]).transform((value) => usdMinor(String(value)));
const orderLookup = z.object({ onetimeOrders: z.tuple([z.object({
  id: orderId, status: z.literal("completed"), orderMerchantExternalId: orderReference, currency: z.literal("USD"),
  priceSnapshot: z.object({ currency: z.literal("USD"), subtotal: amount, total: amount }),
})]) });

function merchantRequests(merchant: Merchant, send: typeof fetch) {
  const id = merchantId.parse(merchant.id);
  let key;
  try { key = createPrivateKey(merchant.privateKey); }
  catch { throw new Error("A Waffo merchant Test Mode RSA private key is required."); }
  if (key.asymmetricKeyType !== "rsa") throw new Error("A Waffo merchant Test Mode RSA private key is required.");

  return (path: typeof graphqlPath | typeof checkoutPath, params: object, idempotencyKey?: string) => {
    const body = JSON.stringify(params);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const hash = createHash("sha256").update(body).digest("base64");
    const request = ["POST", path, timestamp, hash].join("\n");
    return callWaffo(path, body, {
      "X-Merchant-Id": id, "X-Timestamp": timestamp, "X-Signature": sign("RSA-SHA256", Buffer.from(request), key).toString("base64"),
      ...(idempotencyKey && { "X-Idempotency-Key": idempotencyKey }),
    }, send);
  };
}

export async function startWaffoMerchantTestCheckout(config: Offer, merchant: Merchant, localOrderId: string, send: typeof fetch = fetch) {
  const offer = offerSchema.parse(config);
  const ref = orderReference.parse(localOrderId);
  const signed = merchantRequests(merchant, send);
  const result = merchantTestStore.safeParse(await signed(graphqlPath, {
    query: `query SandboxMerchantProduct($storeId: String!) { store(id: $storeId) { prodEnabled ${storeFields} } }`,
    variables: { storeId: offer.storeId },
  }));
  // Merchant keys choose the environment. Require an isolated test shop and an independently verified test catalog.
  if (!result.success || !matchesOffer(result.data.store, offer)) {
    throw new Error("Merchant checkout requires a matching test store and product with production payments disabled.");
  }
  await createWaffoSandbox(offer, send).checkProduct();
  const reply = await signed(checkoutPath, {
    productId: offer.productId, currency: offer.currency, orderMerchantExternalId: ref,
    priceSnapshot: { amount: (offer.priceMinor / 100).toFixed(2), taxCategory: "digital_goods", taxIncluded: false },
    allowPromotionCodes: false, expiresInSeconds: 900,
  }, `festival-test-checkout-${offer.storeId}-${ref}`);
  return { orderReference: ref, ...checkedCheckout(reply, offer) };
}

export async function reconcileWaffoTestOrder(input: {
  config: Offer; raw: Uint8Array; signature: string; publicKey: string; providerOrderId: string; localOrderId: string;
  merchant: Merchant;
}, send: typeof fetch = fetch) {
  const ref = orderReference.parse(input.localOrderId);
  const receipt = inspectWaffoTestPayment(input.raw, input.signature, input.publicKey, input.config, input.providerOrderId);
  if (receipt.orderReference !== ref) throw new Error("The test payment does not reference the expected local order.");

  const signed = merchantRequests(input.merchant, send);
  const response = orderLookup.safeParse(await signed(graphqlPath, {
    query: `query SandboxOrder($storeId: String!, $ref: String!) {
      onetimeOrders(storeId: $storeId, filter: { orderMerchantExternalId: { eq: $ref } }, limit: 2) {
        id status orderMerchantExternalId currency priceSnapshot { currency subtotal total }
      }
    }`, variables: { storeId: input.config.storeId, ref },
  }));
  const order = response.success ? response.data.onetimeOrders[0] : undefined;
  if (!order || order.id !== receipt.orderId || order.orderMerchantExternalId !== ref ||
      order.priceSnapshot.subtotal !== receipt.subtotalMinor || order.priceSnapshot.total !== receipt.chargedMinor) {
    throw new Error("Waffo order lookup did not confirm a unique matching completed test order.");
  }
  return receipt;
}
