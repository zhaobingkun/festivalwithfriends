import { expect, test } from "@playwright/test";

const origin = "http://127.0.0.1:8791";
const provider = "https://challenges.cloudflare.com/turnstile/v0/api.js";
const replacement = `
  window.turnstile = {
    render(container, options) {
      window.syntheticWidget = options;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Complete test verification";
      button.onclick = () => options.callback("synthetic-browser-token");
      container.append(button);
      return "synthetic-id";
    },
    remove() {},
  };
`;

test("uses the opted-in challenge on create and resets expired verification without contacting Cloudflare", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 860 });
  const outgoing: string[] = [];
  let submitted = "";
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.url().startsWith(provider + "?")) {
      outgoing.push(request.url());
      return route.fulfill({ contentType: "text/javascript", body: replacement });
    }
    if (request.url().startsWith(origin + "/")) {
      if (request.method() === "POST") {
        submitted = request.postData() ?? "";
        return route.fulfill({ status: 503, body: "The synthetic test intercepted this write." });
      }
      return route.continue();
    }
    return route.abort("blockedbyclient");
  });

  const response = await page.goto(origin + "/create");
  expect(response?.headers()["content-security-policy"]).toContain("frame-src https://challenges.cloudflare.com");
  const confirm = page.getByRole("button", { name: "Complete test verification" });
  await expect(confirm).toBeVisible();
  expect(await page.evaluate<boolean>("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
  expect(await page.evaluate("window.syntheticWidget.action")).toBe("create");
  const send = page.getByRole("button", { name: "Create my calendar" });
  await expect(send).toBeDisabled();
  await confirm.click();
  await expect(send).toBeEnabled();
  await page.evaluate("window.syntheticWidget['expired-callback']()");
  await expect(send).toBeDisabled();
  await expect(page.getByText("Verification expired. Complete it again.")).toBeVisible();

  const form = page.getByRole("form", { name: "Calendar setup" });
  await form.getByRole("textbox", { name: "Your name" }).fill("Test friend");
  await form.getByRole("combobox", { name: /^Time zone/ }).fill("UTC");
  await form.getByRole("checkbox", { name: "I confirm this time zone" }).check();
  await confirm.click();
  await send.click();
  await expect.poll(() => submitted.includes("synthetic-browser-token")).toBe(true);
  expect(outgoing).toEqual([provider + "?render=explicit"]);
});

test("offers a retry when the verification script is unavailable and leaves recovery independent", async ({ page }) => {
  await page.route("**/*", async (route) => {
    if (route.request().url().startsWith(origin + "/")) return route.continue();
    return route.abort("blockedbyclient");
  });
  await page.goto(origin + "/create");
  await expect(page.getByRole("button", { name: "Retry verification" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create my calendar" })).toBeDisabled();
  await page.goto(origin + "/recover");
  await expect(page.getByRole("button", { name: "Recover calendar" })).toBeEnabled();
});
