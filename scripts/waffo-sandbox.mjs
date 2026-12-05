import { readFile, stat } from "node:fs/promises";
import { parseEnv } from "node:util";
import { createWaffoSandbox, inspectWaffoTestPayment } from "../packages/monetization/src/waffo-sandbox.ts";
import { demoPayment } from "../tests/helpers/payment-fixture.ts";

const [action = "check", ...args] = process.argv.slice(2);
const counts = { check: 0, checkout: 0, verify: 3 };
if (!Object.hasOwn(counts, action) || args.length !== counts[action]) {
  console.error("Usage: pnpm waffo:sandbox [check | checkout | verify <order-id> <raw-body-file> <signature-file>]");
  process.exit(1);
}

try {
  const data = await readFile(".wrangler/waffo-test.env", "utf8").catch((error) => {
    if (error.code === "ENOENT") throw new Error("Add the Waffo Pancake test store and product to .wrangler/waffo-test.env.");
    throw error;
  });
  const config = parseEnv(data);
  const offer = {
    storeSlug: config.WAFFO_TEST_STORE_SLUG, storeId: config.WAFFO_TEST_STORE_ID, productId: config.WAFFO_TEST_PRODUCT_ID,
    priceMinor: demoPayment.priceMinor, currency: demoPayment.currency,
  };
  let result;
  if (action === "verify") {
    const [orderId, bodyPath, signaturePath] = args;
    const key = config.WAFFO_TEST_WEBHOOK_PUBLIC_KEY?.replaceAll("\\n", "\n");
    if (!key) throw new Error("Set WAFFO_TEST_WEBHOOK_PUBLIC_KEY to the test webhook's PEM public key.");
    const files = await Promise.all([stat(bodyPath), stat(signaturePath)]);
    if (files.some((file) => !file.isFile()) || files[0].size > 32_768 || files[1].size > 2048) {
      throw new Error("The raw body and signature must be bounded local files.");
    }
    const [body, signature] = await Promise.all([readFile(bodyPath), readFile(signaturePath, "utf8")]);
    result = inspectWaffoTestPayment(body, signature.trim(), key, offer, orderId);
  } else {
    const sandbox = createWaffoSandbox(offer);
    result = action === "check" ? await sandbox.checkProduct() : await sandbox.startCheckout();
  }
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error?.name === "ZodError" ? "Check the Waffo test store slug, store ID, product ID and order ID."
    : error instanceof SyntaxError ? "The webhook body is not valid JSON."
    : error instanceof Error ? error.message : "Waffo test operation failed.");
  process.exitCode = 1;
}
