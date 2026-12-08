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
  for (const media of ["/video/how-it-works.mp4", "/video/how-it-works-poster.jpg", "/video/how-it-works.en.vtt"]) {
    expect((await request.get(media)).ok(), media).toBe(true);
  }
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

test.describe("local production publication settings", () => {
  test.use({ baseURL: "http://127.0.0.1:8790", javaScriptEnabled: false });

  test("lists only indexable canonical pages and keeps private, trial and error pages out of search", async ({ page, request, baseURL }) => {
    const canonical = "https://new-year.festival.test";
    const outsideRequests: string[] = [];
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      outsideRequests.push(url.origin);
      return route.abort();
    });

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    const locations = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    const paths = ["/", "/themes", "/how-it-works", "/faq", "/about", "/contact", "/privacy", "/terms",
      "/new-year", "/new-year-countdown-calendar"];
    expect(locations.sort()).toEqual(paths.map((path) => canonical + path).sort());
    const descriptions = new Set<string>();
    const titles = new Set<string>();
    const links = new Set<string>();
    for (const path of paths) {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(200);
      expect(response?.headers()["x-robots-tag"]).toBeUndefined();
      const title = await page.title();
      const description = await page.locator('meta[name="description"]').getAttribute("content");
      expect(title, path).toBeTruthy();
      expect(description, path).toBeTruthy();
      titles.add(title);
      descriptions.add(description!);
      await expect(page.locator('head meta[name="robots"]')).toHaveAttribute("content", "index, follow");
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", canonical + path);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", canonical + path);
      await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "Festival With Friends");
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", canonical + "/art/social-card.jpg");
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /\S/);
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description!);
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
      await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute("content", /\S/);
      await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute("content", description!);
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", canonical + "/art/social-card.jpg");
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /width=device-width/);
      await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute("href", /\/icon\.png/);
      await expect(page.locator("main h1")).toHaveCount(1);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator("main img:not([alt])")).toHaveCount(0);
      const verification = page.locator('meta[name="google-site-verification"]');
      if (path === "/") {
        await expect(verification).toHaveAttribute("content", "synthetic-search-console");
        await expect(page.getByRole("link", { name: "New Year 2027" })).toHaveAttribute("href", "/new-year");
      } else {
        await expect(verification).toHaveCount(0);
      }
      if (path === "/about") {
        const credit = page.locator("main").getByRole("link", { name: "Advent With Friends" });
        await expect(credit).toHaveAttribute("href", "https://adventwithfriends.com/");
        await expect(credit).toHaveAttribute("rel", "noopener noreferrer");
      }
      if (path === "/" || path === "/how-it-works") {
        await expect(page.locator('main video[poster="/video/how-it-works-poster.jpg"]')).toHaveCount(1);
        await expect(page.locator('main video source[src="/video/how-it-works.mp4"]')).toHaveCount(1);
        await expect(page.locator('main video track[src="/video/how-it-works.en.vtt"]')).toHaveCount(1);
      }
      if (path === "/contact") {
        await expect(page.getByRole("link", { name: "help@festival.test" })).toHaveAttribute("href", "mailto:help@festival.test");
        await expect(page.locator('main a[href="/terms#refunds"]')).toHaveCount(1);
      }
      if (path === "/privacy") {
        await expect(page.locator("main")).toContainText("365 days");
        await expect(page.locator("main")).toContainText("13 and older");
        await expect(page.locator("main")).toContainText("Waffo Pancake");
        await expect(page.locator("main")).toContainText("never sent to the payment provider");
      }
      if (path === "/terms") {
        await expect(page.locator("main")).toContainText("365 days");
        await expect(page.locator("main")).toContainText("at least 13");
        await expect(page.locator("main")).toContainText("Waffo Pancake");
        await expect(page.locator("main")).toContainText("one-time payment");
        await expect(page.locator("main")).toContainText("14 days");
        await expect(page.locator("main")).toContainText("5 business days");
      }
      if (path === "/faq") {
        await expect(page.locator("main")).toContainText("365 days");
        await expect(page.locator("main")).toContainText("Waffo Pancake");
        await expect(page.locator('main a[href="/terms#refunds"]')).toHaveCount(1);
      }
      const footerCredit = page.locator("footer").getByRole("link", { name: "Advent With Friends" });
      await expect(footerCredit).toHaveAttribute("href", "https://adventwithfriends.com/");
      await expect(footerCredit).toHaveAttribute("rel", "noopener noreferrer");
      if (path === "/new-year") {
        await expect(page.locator('main a[href="/new-year-countdown-calendar"]')).toHaveCount(1);
      }
      if (path === "/new-year-countdown-calendar") {
        await expect(page.locator('main a[href="/new-year"]')).toHaveCount(1);
      }

      for (const href of await page.locator('a[href^="/"]:not([href^="//"])').evaluateAll((anchors) =>
        anchors.map((anchor) => anchor.getAttribute("href")!))) {
        const url = new URL(href, canonical);
        links.add(url.pathname + url.search);
      }
    }
    expect(titles.size).toBe(paths.length);
    expect(descriptions.size).toBe(paths.length);
    expect(links.size).toBeGreaterThanOrEqual(paths.length);
    for (const path of links) {
      expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
    }

    const created = await request.post("/api/v1/calendars", {
      headers: { origin: baseURL! },
      data: {
        festivalId: "new-year-2027", themeId: "midnight-gold", timezone: "UTC", nickname: "Search rehearsal",
        allowAnonymous: true,
      },
    });
    expect(created.status()).toBe(201);
    const { data: { slug } } = await created.json();
    for (const path of ["/create", "/recover", `/c/${slug}`, `/manage/${slug}`]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()["x-robots-tag"], path).toBe("noindex");
    }
    const trial = await request.get("/valentine");
    expect(trial.status()).toBe(200);
    expect(await trial.text()).toMatch(/<meta name="robots" content="noindex, follow"/);
    const missing = await request.get("/festival-does-not-exist");
    expect(missing.status()).toBe(404);
    expect(missing.headers()["x-robots-tag"]).toBe("noindex");
    const robots = await request.get("/robots.txt");
    expect(await robots.text()).toContain("Sitemap: " + canonical + "/sitemap.xml");
    expect(outsideRequests).toEqual([]);
  });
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
    title: "Festival With Friends",
    text: "Leave a surprise wish on my countdown calendar — I can’t open it until its date!",
    url: shareUrl,
  });
  const quickLinks = page.getByRole("navigation", { name: "Quick share with friends" }).getByRole("link");
  await expect(quickLinks).toHaveCount(3);
  for (const link of await quickLinks.all()) {
    const href = await link.getAttribute("href");
    expect(decodeURIComponent(href!)).toContain(shareUrl);
    expect(decodeURIComponent(href!)).not.toContain(recovery);
  }
  await expect(page.getByRole("navigation", { name: "Quick share with friends" }).getByRole("link", { name: "Email" }))
    .toHaveAttribute("href", /^mailto:\?subject=/);
  await expect(page.getByRole("navigation", { name: "Quick share with friends" }).getByRole("link", { name: "Text / SMS" }))
    .toHaveAttribute("href", /^sms:\?&body=/);
  await expect(page.getByRole("button", { name: "Copy invite message" })).toBeVisible();
  await page.getByText("More ways to share").click();
  const destinations = page.getByRole("navigation", { name: "Share on social media" }).getByRole("link");
  await expect(destinations).toHaveCount(3);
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
