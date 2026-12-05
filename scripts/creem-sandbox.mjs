import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { parseEnv } from "node:util";
import { createCreemSandbox, inspectCreemTestEvent } from "../packages/monetization/src/creem-sandbox.ts";
import { verifyPaymentSignature } from "../packages/monetization/src/payment-signature.ts";
import { demoPayment } from "../tests/helpers/payment-fixture.ts";

const [action = "check", ...args] = process.argv.slice(2);
const argCounts = { check: 0, checkout: 1, status: 2, listen: 2 };
if (!Object.hasOwn(argCounts, action) || args.length !== argCounts[action]) {
  console.error("Usage: pnpm creem:sandbox [check | checkout <order-reference> | status <checkout-id> <order-reference> | listen <checkout-id> <order-reference>]");
  process.exit(1);
}

async function listen(offer, [checkoutId, reference], secret) {
  if (typeof secret !== "string" || !secret.trim()) throw new Error("Add the Creem Test Mode webhook signing secret to .wrangler/creem-test.env.");
  let reported = false;
  const server = createServer({ maxHeaderSize: 8192 }, async (request, response) => {
    if (request.method !== "POST" || request.url !== "/webhooks/creem") {
      response.writeHead(404).end();
      return;
    }
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        length += chunk.length;
        if (length > 32_768) {
          response.writeHead(413, { Connection: "close" }).end();
          return;
        }
        chunks.push(chunk);
      }
      const body = Uint8Array.from(Buffer.concat(chunks));
      const signature = request.headers["creem-signature"];
      if (typeof signature !== "string" || !await verifyPaymentSignature(body.buffer, signature, secret)) {
        response.writeHead(401).end();
        return;
      }
      const event = inspectCreemTestEvent(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)),
        offer, checkoutId, reference);
      if (event && !reported) {
        reported = true;
        console.log(JSON.stringify(event));
      }
      response.writeHead(200).end();
    } catch {
      response.writeHead(400).end();
    }
  });
  server.requestTimeout = 15_000;
  server.listen(8793, "127.0.0.1");
  await once(server, "listening");
  console.log("Listening on http://127.0.0.1:8793/webhooks/creem for the matching Creem test checkout.");
}

try {
  const data = await readFile(".wrangler/creem-test.env", "utf8").catch((error) => {
    if (error.code === "ENOENT") throw new Error("Add Creem Test Mode credentials and a test product ID to .wrangler/creem-test.env.");
    throw error;
  });
  const config = parseEnv(data);
  const offer = { productId: config.CREEM_TEST_PRODUCT_ID, priceMinor: demoPayment.priceMinor, currency: demoPayment.currency };
  if (action === "listen") {
    await listen(offer, args, config.CREEM_TEST_WEBHOOK_SECRET);
  } else {
    const creem = createCreemSandbox(config.CREEM_TEST_API_KEY);
    const result = action === "check" ? await creem.checkProduct(offer) : action === "checkout"
      ? await creem.startCheckout(offer, args[0]) : await creem.inspectCheckout(offer, args[0], args[1]);
    console.log(JSON.stringify(result, null, 2));
  }
} catch (error) {
  console.error(error?.name === "ZodError" ? "Check the test product ID, checkout ID or order reference."
    : error instanceof Error ? error.message : "Creem sandbox verification failed.");
  process.exitCode = 1;
}
