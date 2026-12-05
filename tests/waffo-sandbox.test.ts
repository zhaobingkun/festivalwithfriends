import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createWaffoSandbox, inspectWaffoTestPayment, reconcileWaffoTestOrder, startWaffoMerchantTestCheckout, verifyWaffoSignature } from "../packages/monetization/src/waffo-sandbox";

const offer = { storeSlug: "festival-test", storeId: "STO_Festival", productId: "PROD_Theme", currency: "USD" as const, priceMinor: 299 };
const product = { id: offer.productId, status: "active", prices: [{ currency: "USD", priceInfo: { amount: "2.9900" } }] };
const store = { id: offer.storeId, slug: offer.storeSlug, onetimeProducts: [product] };
const checkoutUrl = "https://pancake.waffo.ai/store/festival-test/checkout/CHK_Session";
const checkout = { sessionId: "CHK_Session", checkoutUrl };
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const reference = "8ea4ca82-26c5-4549-855f-dc8b4fc99418";
const merchant = { id: "MER_Test", privateKey: keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
const payment = { id: "PAY_Example", mode: "test", storeId: offer.storeId, eventType: "order.completed",
  data: { orderId: "ORD_Example", orderStatus: "completed", paymentStatus: "succeeded", currency: "USD", amount: "3.23",
    chargedAmount: "3.23", listPrice: { subtotal: "2.99", total: "3.23" }, buyerName: "示例" },
};

function fake(...data: unknown[]) {
  return vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data: data.shift() }));
}

function notification(value: unknown, time = Date.now()) {
  const body = Buffer.from(JSON.stringify(value, null, 2));
  const signed = sign("RSA-SHA256", Buffer.concat([Buffer.from(`${time}.`), body]), keys.privateKey).toString("base64");
  return { body, header: `t=${time},v1=${signed}` };
}

describe("Waffo Pancake test checkout", () => {
  it("checks the active one-time product and pins the checkout to the Test environment", async () => {
    const send = fake({ store }, checkout);
    await expect(createWaffoSandbox(offer, send).startCheckout()).resolves.toEqual(checkout);
    expect(send.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.waffo.ai/v1/graphql", "https://api.waffo.ai/v1/actions/checkout/create-session",
    ]);
    for (const [, request] of send.mock.calls) {
      expect(new Headers(request?.headers).get("X-Environment")).toBe("test");
      expect(new Headers(request?.headers).get("X-Store-Slug")).toBe(offer.storeSlug);
      expect(request?.redirect).toBe("error");
    }
    expect(JSON.parse(send.mock.calls[1][1]?.body as string)).toEqual({
      productId: offer.productId, productType: "onetime", currency: "USD", allowPromotionCodes: false,
    });
  });

  it.each([{ ...store, id: "STO_Other" }, { ...store, onetimeProducts: [] },
    { ...store, onetimeProducts: [{ ...product, prices: [{ currency: "USD", priceInfo: { amount: "2.991" } }] }] }])(
    "rejects an unexpected store or price before requesting a checkout", async (different) => {
      const send = fake({ store: different });
      await expect(createWaffoSandbox(offer, send).startCheckout()).rejects.toThrow(/product/);
      expect(send).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects a checkout on an unrelated origin or for a different session", async () => {
    for (const url of [checkoutUrl.replace("waffo.ai", "waffo.ai.example.test"), checkoutUrl.replace("CHK_Session", "CHK_Other")]) {
      await expect(createWaffoSandbox(offer, fake({ store }, { ...checkout, checkoutUrl: url })).startCheckout()).rejects.toThrow(/address/);
    }
  });

  it("rejects GraphQL errors without exposing the provider's response body", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: { store }, errors: [{ message: "private" }] }));
    await expect(createWaffoSandbox(offer, send).checkProduct()).rejects.toThrow(/^Waffo rejected the test API request\.$/);
  });
});

describe("Waffo test notifications", () => {
  it("verifies exact bytes and returns a receipt without buyer details", () => {
    const { body, header } = notification(payment);
    expect(inspectWaffoTestPayment(body, header, key, offer, "ORD_Example")).toEqual({
      eventId: "PAY_Example", orderId: "ORD_Example", currency: "USD", subtotalMinor: 299, chargedMinor: 323,
    });
    expect(verifyWaffoSignature(Buffer.from(JSON.stringify(payment)), header, key)).toBe(false);
    expect(() => inspectWaffoTestPayment(body, header, key, offer, "ORD_Other")).toThrow(/expected completed/);
  });

  it("accepts an original signature on a retry and rejects expired and future signatures", () => {
    const now = Date.now();
    for (const [minutes, expected] of [[-31, true], [-46, false], [2, false]] as const) {
      const { body, header } = notification(payment, now + minutes * 60_000);
      expect(verifyWaffoSignature(body, header, key, now)).toBe(expected);
    }
  });

  it.each([{ ...payment, mode: "prod" }, { ...payment, storeId: "STO_Other" },
    { ...payment, data: { ...payment.data, paymentStatus: "failed" } },
    { ...payment, data: { ...payment.data, chargedAmount: "2.00" } }])("rejects a signed but unsuitable notification", (event) => {
    const { body, header } = notification(event);
    expect(() => inspectWaffoTestPayment(body, header, key, offer, "ORD_Example")).toThrow();
  });
});

describe("Waffo merchant test checkout", () => {
  const testStore = { ...store, prodEnabled: false };

  it("locks the price and local order using a signed, idempotent request after two catalog checks", async () => {
    const send = fake({ store: testStore }, { store }, checkout, { store: testStore }, { store }, checkout);
    for (const ref of [reference, reference.toUpperCase()]) {
      await expect(startWaffoMerchantTestCheckout(offer, merchant, ref, send)).resolves.toEqual({ ...checkout, orderReference: reference });
    }
    const paths = send.mock.calls.map(([url]) => new URL(String(url)).pathname);
    expect(paths).toEqual([
      "/v1/graphql", "/v1/graphql", "/v1/actions/checkout/create-session",
      "/v1/graphql", "/v1/graphql", "/v1/actions/checkout/create-session",
    ]);
    const lookup = send.mock.calls[0][1];
    expect(JSON.parse(lookup?.body as string)).toMatchObject({ variables: { storeId: offer.storeId }, query: expect.stringContaining("prodEnabled") });
    const publicHeaders = new Headers(send.mock.calls[1][1]?.headers);
    expect(publicHeaders.get("X-Environment")).toBe("test");
    expect(publicHeaders.get("X-Store-Slug")).toBe(offer.storeSlug);
    for (const index of [0, 2, 5]) {
      const request = send.mock.calls[index][1];
      const headers = new Headers(request?.headers);
      const body = request?.body as string;
      expect(headers.get("X-Merchant-Id")).toBe(merchant.id);
      expect(headers.has("X-Environment")).toBe(false);
      const canonical = ["POST", paths[index], headers.get("X-Timestamp"), createHash("sha256").update(body).digest("base64")].join("\n");
      expect(verify("RSA-SHA256", Buffer.from(canonical), keys.publicKey, Buffer.from(headers.get("X-Signature")!, "base64"))).toBe(true);
      if (index === 0) {
        expect(headers.has("X-Idempotency-Key")).toBe(false);
      } else {
        expect(headers.get("X-Idempotency-Key")).toBe(`festival-test-checkout-${offer.storeId}-${reference}`);
        expect(JSON.parse(body)).toEqual({
          productId: offer.productId, currency: "USD", orderMerchantExternalId: reference,
          priceSnapshot: { amount: "2.99", taxCategory: "digital_goods", taxIncluded: false },
          allowPromotionCodes: false, expiresInSeconds: 900,
        });
      }
    }
  });

  it.each([
    { ...testStore, prodEnabled: true }, store, { ...testStore, slug: "wrong-store" },
    { ...testStore, onetimeProducts: [{ ...product, status: "inactive" }] },
  ])("blocks checkout when the signed store cannot be confirmed as eligible", async (unexpectedStore) => {
    const send = fake({ store: unexpectedStore });
    await expect(startWaffoMerchantTestCheckout(offer, merchant, reference, send)).rejects.toThrow(/production payments disabled/);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("blocks checkout when the merchant product is absent from the public test catalog", async () => {
    const send = fake({ store: testStore }, { store: { ...store, onetimeProducts: [] } });
    await expect(startWaffoMerchantTestCheckout(offer, merchant, reference, send)).rejects.toThrow(/active one-time test product/);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("rejects a malformed local order before contacting the provider", async () => {
    const send = fake();
    await expect(startWaffoMerchantTestCheckout(offer, merchant, "ORD_Waffo", send)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("Waffo merchant test reconciliation", () => {
  const linked = { ...payment, data: { ...payment.data, orderMerchantExternalId: reference } };
  const order = { id: "ORD_Example", status: "completed", orderMerchantExternalId: reference, currency: "USD",
    priceSnapshot: { currency: "USD", subtotal: "2.99", total: 3.23 }, buyerEmail: "private@example.test" };
  function reconcile(send: typeof fetch, event = linked, localOrderId = reference) {
    const { body, header } = notification(event);
    return reconcileWaffoTestOrder({ raw: body, signature: header, publicKey: key, config: offer,
      localOrderId, providerOrderId: "ORD_Example", merchant }, send);
  }

  it("signs the exact read-only request and confirms the order without fetching or returning buyer details", async () => {
    const send = fake({ onetimeOrders: [order] });
    await expect(reconcile(send)).resolves.toEqual({
      eventId: "PAY_Example", orderId: "ORD_Example", orderReference: reference, currency: "USD", subtotalMinor: 299, chargedMinor: 323,
    });
    expect(send).toHaveBeenCalledTimes(1);
    const [url, request] = send.mock.calls[0];
    const headers = new Headers(request?.headers);
    const body = request?.body as string;
    expect(String(url)).toBe("https://api.waffo.ai/v1/graphql");
    expect(headers.get("X-Merchant-Id")).toBe("MER_Test");
    expect(headers.has("X-Store-Slug")).toBe(false);
    expect(headers.has("X-Environment")).toBe(false);
    expect(JSON.parse(body)).toMatchObject({ variables: { storeId: offer.storeId, ref: reference } });
    expect(body).not.toMatch(/buyerEmail|mutation/);
    const canonical = ["POST", "/v1/graphql", headers.get("X-Timestamp"), createHash("sha256").update(body).digest("base64")].join("\n");
    expect(verify("RSA-SHA256", Buffer.from(canonical), keys.publicKey, Buffer.from(headers.get("X-Signature")!, "base64"))).toBe(true);
  });

  it("requires a signed test notification linked to this local order before remote lookup", async () => {
    const send = fake();
    await expect(reconcile(send, { ...linked, mode: "prod" })).rejects.toThrow(/expected completed/);
    await expect(reconcile(send, linked, "1ea4ca82-26c5-4549-855f-dc8b4fc99418")).rejects.toThrow(/expected local order/);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([[], [order, order], [{ ...order, id: "ORD_Other" }], [{ ...order, status: "pending" }],
    [{ ...order, priceSnapshot: { ...order.priceSnapshot, total: 3.22 } }]].map((rows) => ({ rows })))
  ("rejects stale or ambiguous lookup results %j", async ({ rows }) => {
    await expect(reconcile(fake({ onetimeOrders: rows }))).rejects.toThrow(/unique matching/);
  });
});
