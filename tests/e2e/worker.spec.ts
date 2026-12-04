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
    festivals: expect.arrayContaining([
      expect.objectContaining({ id: "new-year-2027", unlockMode: "daily" }),
      expect.objectContaining({ id: "valentine-2027", startDate: "2027-02-01", endDate: "2027-02-14" }),
    ]),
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

test("renders fourteen Valentine's days on the main host and preserves site and theme isolation", async ({ page, request }) => {
  const response = await page.goto("/valentine");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["x-robots-tag"]).toBe("noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://new-year.festival.test/valentine");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Valentine’s Day 2027");
  await expect(page.getByRole("region", { name: /Valentine’s Day countdown/i }).getByRole("listitem")).toHaveCount(14);
  await page.getByRole("link", { name: /Make a Valentine’s Day calendar/ }).click();
  await expect(page.getByRole("combobox", { name: "Festival", exact: true })).toHaveValue("valentine-2027");
  await expect(page.getByRole("radio", { name: "Rose Letter" })).toBeChecked();

  const origin = new URL(page.url()).origin;
  const input = { festivalId: "valentine-2027", nickname: "A local test friend", timezone: "UTC", allowAnonymous: true };
  const denied = await page.request.post("/api/v1/calendars", {
    data: { ...input, themeId: "midnight-gold" }, headers: { origin },
  });
  expect(denied.status()).toBe(400);
  const created = await page.request.post("/api/v1/calendars", {
    data: { ...input, themeId: "rose-letter" }, headers: { origin },
  });
  if (Date.now() >= Date.parse("2027-02-15T00:00:00Z")) {
    expect(created.status()).toBe(410);
  } else {
    expect(created.status()).toBe(201);
    const { data: { slug } } = await created.json();
    const shared = await page.request.get(`/api/v1/calendars/${slug}`);
    const { data } = await shared.json();
    expect(data.slots).toHaveLength(14);
    expect(data.dates).toEqual({ startDate: "2027-02-01", endDate: "2027-02-14" });
    const deniedSite = await request.get(`/api/v1/calendars/${slug}`, { headers: { host: "valentine.festival.test" } });
    expect(deniedSite.status()).toBe(404);
  }
  expect((await request.get("/valentine", { headers: { host: "valentine.festival.test" } })).status()).toBe(404);
});

test("issues fresh CSP nonces and keeps recovery documents free of vendor requests and caching", async ({ page, request }) => {
  const external: string[] = [];
  await page.route("**/*", async (route) => {
    const browserUrl = new URL(route.request().url());
    if (browserUrl.hostname === "127.0.0.1") return route.continue();
    external.push(browserUrl.hostname);
    return route.abort("blockedbyclient");
  });
  const browserErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Content Security Policy")) browserErrors.push(message.text());
  });
  const first = await page.goto("/recover");
  expect(first?.headers()["cache-control"]).toBe("private, no-store");
  expect(first?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(first?.headers()["x-frame-options"]).toBe("DENY");
  expect(first?.headers()["permissions-policy"]).toContain("web-share=(self)");
  const csp = first?.headers()["content-security-policy"] ?? "";
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-src 'none'");
  expect(csp).not.toContain("googlesyndication");
  expect(csp).not.toContain("challenges.cloudflare");
  await expect(page.getByRole("button", { name: "Recover calendar" })).toBeEnabled();
  const nonces = await page.evaluate<string[]>("Array.from(document.scripts, script => script.nonce)");
  expect(nonces.length).toBeGreaterThan(1);
  expect(nonces.every((scriptNonce) => scriptNonce === nonce)).toBe(true);
  const secondPolicy = (await request.get("/recover", {
    headers: { "x-nonce": "untrusted-placeholder", "Content-Security-Policy": "script-src *" },
  })).headers()["content-security-policy"];
  expect(secondPolicy).not.toContain(nonce);
  expect(secondPolicy).not.toContain("untrusted-placeholder");
  expect(external).toEqual([]);
  expect(browserErrors).toEqual([]);
});
