import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("ships crawlable content and one site's public canonical URLs without indexing development or private pages", async ({ request }) => {
  const titles = new Set<string>();
  for (const path of ["/", "/new-year", "/new-year-countdown-calendar", "/how-it-works", "/faq", "/themes", "/about", "/contact", "/privacy", "/terms"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["x-robots-tag"]).toBe("noindex");
    const html = await response.text();
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    expect(title, path).toBeTruthy();
    expect(titles.has(title!)).toBe(false);
    titles.add(title!);
    expect(html, path).toContain(`rel="canonical" href="https://new-year.festival.test${path}"`);
    expect(html).toContain('name="description"');
    expect(html).toContain('property="og:image"');
    expect(html).toContain('name="twitter:card"');
    expect(html.match(/<h1(?: |>|\n)/g)).toHaveLength(1);
    expect(html).not.toMatch(/(?:src|href)="https:\/\/(?:www\.googletagmanager|pagead2\.googlesyndication)/);
  }
  const home = await (await request.get("/")).text();
  expect(home).toContain('href="/new-year"');
  expect(home).toContain('application/ld+json');
  expect((await request.get("/art/social-card.jpg")).ok()).toBe(true);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap: https://new-year.festival.test/sitemap.xml");
  expect(robots).not.toContain("Disallow");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://new-year.festival.test/new-year</loc>");
  expect(sitemap).toContain("<loc>https://new-year.festival.test/new-year-countdown-calendar</loc>");
  expect(sitemap).not.toMatch(/\/(?:manage|recover|create|contact|c)(?:\/|<)/);
  const other = await request.get("/sitemap.xml", { headers: { host: "valentine.festival.test" } });
  expect(await other.text()).not.toContain("new-year");
  expect((await request.get("/ads.txt")).status()).toBe(404);
  expect((await request.get("/festival-does-not-exist")).status()).toBe(404);
  for (const path of ["/create", "/recover"]) {
    expect((await request.get(path)).headers()["x-robots-tag"]).toBe("noindex");
  }
});

test("shares only the public link and downloads a local SVG across small viewports", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Testing denied clipboard")) }, configurable: true });
  });
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto("/create?from=gift");
  const form = page.getByRole("form", { name: "Calendar setup" });
  await form.getByRole("textbox", { name: "Your name" }).fill("A & B");
  await form.getByRole("textbox", { name: "Calendar title" }).fill("<Friends> & wishes");
  await form.getByRole("textbox", { name: "Private note" }).fill("Synthetic owner note");
  await form.getByRole("combobox", { name: /^Time zone/ }).fill("UTC");
  await form.getByRole("checkbox", { name: "I confirm this time zone" }).check();
  await form.getByRole("button", { name: "Create my calendar" }).click();
  const publicLink = page.getByRole("textbox", { name: "Public calendar link" });
  const shareUrl = await publicLink.inputValue();
  const recovery = await page.getByRole("textbox", { name: "Private recovery link" }).inputValue();
  const recorded = page.waitForResponse((response) => response.url().endsWith("/api/v1/events"));
  await page.getByRole("button", { name: "Share link" }).click();
  expect((await recorded).ok()).toBe(true);
  await expect(publicLink).toBeFocused();
  await expect(page.getByText("Link selected. Copy it using your device.")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { value: async (payload: { title: string; url: string }) => {
      sessionStorage.setItem("test-native-share", JSON.stringify(payload));
    }, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
  });
  await page.getByRole("button", { name: "Share link" }).click();
  expect(await page.evaluate("JSON.parse(sessionStorage.getItem('test-native-share'))")).toEqual({
    title: "Festival With Friends", url: shareUrl,
  });
  await page.getByText("More ways to share").click();
  const destinations = page.getByRole("navigation", { name: "Share on social media" }).getByRole("link");
  await expect(destinations).toHaveCount(4);
  for (const link of await destinations.all()) {
    const href = await link.getAttribute("href");
    expect(decodeURIComponent(href!)).toContain(shareUrl);
    expect(decodeURIComponent(href!)).not.toContain(recovery);
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  await page.getByRole("button", { name: "Preview invitation poster" }).click();
  await expect(page.getByRole("img", { name: "Invitation poster for <Friends> & wishes" })).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download poster" }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe("festival-invitation.svg");
  const svg = await readFile((await file.path())!, "utf8");
  expect(svg).toContain("&lt;Friends&gt; &amp; wishes");
  expect(svg).toContain("A &amp; B");
  expect(svg).toContain(shareUrl);
  expect(svg).not.toMatch(/recover|manage|Synthetic owner note|<script/i);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate<boolean>("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
  }
  await page.goto(shareUrl);
  const html = await (await page.request.get(shareUrl)).text();
  expect(html).toContain("Shared Countdown Calendar");
  expect(html).not.toContain("Synthetic owner note");
  expect(html).not.toContain(recovery);
});
