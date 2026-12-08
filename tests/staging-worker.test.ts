import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import stagingWorker from "../apps/web/staging-worker";
import webWorker from "../apps/web/worker";

vi.mock("../apps/web/worker", () => ({
  default: { fetch: vi.fn(async () => new Response("fixture", { headers: { "Cache-Control": "public" } })) },
}));

it("requires staging credentials before routing documents, API requests or assets", async () => {
  const hostname = "festival-web-staging.account.workers.dev";
  const authorization = "Basic " + Buffer.from("staging:synthetic-password").toString("base64");
  const config: Parameters<typeof stagingWorker.fetch>[1] = {
    APP_ENV: "staging",
    SITE_HOSTS: { [hostname]: "new-year" },
    STAGING_ACCESS_HASH: createHash("sha256").update(authorization).digest("hex"),
    API: { route: vi.fn() },
  };
  const context = {} as ExecutionContext;
  const fetch = (path: string, auth?: string, env = config) => stagingWorker.fetch(new Request("https://" + hostname + path, {
    headers: auth ? { Authorization: auth } : {},
  }), env, context);
  for (const path of ["/", "/api/v1/_health", "/art/social-card.jpg", "/_next/static/asset.js"]) {
    const denied = await fetch(path);
    expect(denied.status).toBe(401);
    expect(denied.headers.get("WWW-Authenticate")).toMatch(/^Basic/);
    expect(denied.headers.get("X-Robots-Tag")).toBe("noindex");
  }
  expect((await fetch("/", "Basic invalid")).status).toBe(401);
  expect((await fetch("/", authorization, { ...config, STAGING_ACCESS_HASH: "" })).status).toBe(503);
  expect((await fetch("/", authorization, { ...config, APP_ENV: "production" })).status).toBe(404);
  expect((await fetch("/", authorization, { ...config, SITE_HOSTS: {} })).status).toBe(404);
  expect(webWorker.fetch).not.toHaveBeenCalled();

  const response = await fetch("/", authorization);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
  const called = vi.mocked(webWorker.fetch).mock.calls[0][0];
  expect(called.headers.has("Authorization")).toBe(false);

  // Payment webhooks bypass staging Basic Auth only when PAYMENTS_ENABLED is explicitly true and method is POST.
  expect((await stagingWorker.fetch(new Request(`https://${hostname}/api/v1/payments/webhook`, { method: "POST" }), config, context)).status).toBe(401);
  const webhookEnv = { ...config, PAYMENTS_ENABLED: true };
  expect((await stagingWorker.fetch(new Request(`https://${hostname}/api/v1/payments/webhook`, { method: "GET" }), webhookEnv, context)).status).toBe(401);
  expect((await stagingWorker.fetch(new Request(`https://${hostname}/api/v1/payments/webhook`, { method: "POST" }), webhookEnv, context)).status).toBe(200);
});
