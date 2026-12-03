import { expect, test } from "@playwright/test";

test("renders a Next.js page in workerd", async ({ request }) => {
  const response = await request.get("/");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('<html lang="en">');
  expect(html).toContain("<main>");
  expect(html).toContain("<h1>Festival With Friends</h1>");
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
