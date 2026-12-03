import { expect, test } from "@playwright/test";

test("renders a Next.js page in workerd", async ({ request }) => {
  const response = await request.get("/", { headers: {
    "x-festival-origin": "https://other.test",
    "x-festival-hostname": "other.test",
    "x-festival-site-key": "valentine",
  } });
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('<html lang="en">');
  expect(html).toContain('<main id="main-content">');
  expect(html).toContain("<h1>Count down");
  const asset = html.match(/src="(\/_next\/static\/[^"]+)"/)?.[1];
  expect(asset).toBeDefined();
  expect((await request.get(asset!)).status()).toBe(200);
  expect((await request.get(asset!, { headers: { host: "unknown.festival.test" } })).status()).toBe(404);
});

test("resolves the site through Web, API and D1", async ({ request }) => {
  for (const siteKey of ["new-year", "valentine"]) {
    const response = await request.get("/api/v1/_health", {
      headers: { host: `${siteKey}.festival.test`, "x-site-id": "forged-site" },
    });
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(await response.json()).toEqual({ data: { siteKey } });
  }
});

test("rejects an unknown hostname before routing", async ({ request }) => {
  for (const path of ["/", "/api/v1/_health"]) {
    const response = await request.get(path, { headers: {
      host: "unknown.festival.test",
      "x-forwarded-host": "new-year.festival.test",
      "x-site-id": "new-year",
    } });
    expect(response.status()).toBe(404);
  }
});

test("serves the seeded catalog and free feature prices through the Worker", async ({ request }) => {
  const site = await request.get("/api/v1/site/config");
  expect(site.status()).toBe(200);
  expect((await site.json()).data).toMatchObject({
    monetizationMode: "ADS_ONLY",
    adsConfig: { enabled: false },
    festivals: [{ id: "new-year-2027", unlockMode: "daily" }],
    features: expect.arrayContaining([
      expect.objectContaining({ key: "theme.midnight-gold", effectivePrice: { amountMinor: 0, currency: "USD" } }),
    ]),
  });
});

test("enforces the request origin on calendar writes through the Worker", async ({ request }) => {
  const rejected = await request.post("/api/v1/calendars", {
    data: {}, headers: { origin: "https://other.test" },
  });
  expect(rejected.status()).toBe(403);

  const malformed = await request.post("/api/v1/calendars", {
    data: {}, headers: { origin: "http://127.0.0.1:8789" },
  });
  expect(malformed.status()).toBe(400);
});
