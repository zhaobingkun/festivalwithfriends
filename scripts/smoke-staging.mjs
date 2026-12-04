import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { stagingClient } from "./staging-client.mjs";

const { values } = parseArgs({ options: { verify: { type: "boolean" }, "expect-first-open": { type: "boolean" } } });
const client = await stagingClient();
const record = ".wrangler/staging/smoke-fixture.json";
const wish = "A synthetic staging wish";

async function response(path, expected, options) {
  const result = await client.request(path, options);
  assert.equal(result.status, expected, "Unexpected staging response status.");
  return result;
}
async function data(path, expected, options) {
  return (await (await response(path, expected, options)).json()).data;
}
function manageCookie(result) {
  const value = result.headers.getSetCookie().find((item) => item.startsWith("__Host-ff_manage_"));
  assert.ok(value);
  return value.split(";", 1)[0];
}

for (const path of ["/", "/api/v1/_health", "/art/social-card.jpg"]) {
  const denied = await response(path, 401, { authenticate: false });
  assert.match(denied.headers.get("WWW-Authenticate") ?? "", /^Basic/);
  assert.equal(denied.headers.get("X-Robots-Tag"), "noindex");
  await denied.arrayBuffer();
}
assert.equal((await data("/api/v1/_health", 200)).siteKey, "new-year");
const home = await response("/", 200);
assert.equal(home.headers.get("X-Robots-Tag"), "noindex");
assert.ok((await home.text()).includes(`href="${client.origin}/"`));
await (await response("/art/social-card.jpg", 200)).arrayBuffer();
await (await response("/ads.txt", 404)).arrayBuffer();
const config = await data("/api/v1/site/config", 200);
assert.equal(config.adsConfig.enabled, false);
assert.deepEqual(config.festivals.map(({ id }) => id), ["new-year-2027"]);

if (values.verify) {
  const { slug, slot, token } = JSON.parse(await readFile(record, "utf8"));
  const calendarPath = `/api/v1/calendars/${slug}`;
  const recovery = await response("/api/v1/auth/recover", 200, { payload: { slug, token } });
  const cookie = manageCookie(recovery);
  await recovery.arrayBuffer();
  const open = await data(`${calendarPath}/slots/${slot}/open`, 200, { cookie, payload: {} });
  assert.equal(open.message, wish);
  assert.equal(open.firstOpen, Boolean(values["expect-first-open"]));
  const repeated = await data(`${calendarPath}/slots/${slot}/open`, 200, { cookie, payload: {} });
  assert.equal(repeated.openedAt, open.openedAt);
  assert.equal(repeated.firstOpen, false);
  const shared = await response(`/c/${slug}`, 200);
  assert.equal(shared.headers.get("X-Robots-Tag"), "noindex");
  assert.ok(!(await shared.text()).includes(wish));
  console.log("Staging recovery, management, historical gift and repeat open passed.");
} else {
  const created = await response("/api/v1/calendars", 201, {
    payload: { festivalId: "new-year-2027", themeId: "midnight-gold", timezone: "UTC",
      nickname: "Staging smoke", title: "Synthetic remote acceptance fixture", allowAnonymous: true },
  });
  const cookie = manageCookie(created);
  const { data: { slug, recoveryUrl } } = await created.json();
  assert.match(slug, /^[A-Za-z0-9_-]{22}$/);
  const token = new URLSearchParams(new URL(recoveryUrl).hash.slice(1)).get("token");
  assert.ok(token);
  const calendarPath = `/api/v1/calendars/${slug}`;
  const calendar = await data(calendarPath, 200);
  assert.deepEqual(calendar.dates, { startDate: "2026-12-25", endDate: "2027-01-01" });
  assert.equal(calendar.slots.length, 8);
  const slot = calendar.slots[0].id;
  const delivery = await data(calendarPath + "/gifts", 201, {
    payload: { slotId: slot, anonymous: true, giftType: "gift-box", message: wish },
  });
  await data("/api/v1/reports", 201, { payload: { slug, giftId: delivery.giftId, reason: "Synthetic staging report" }, cookie });
  const shared = await response(`/c/${slug}`, 200);
  assert.equal(shared.headers.get("X-Robots-Tag"), "noindex");
  assert.ok(!(await shared.text()).includes(wish));
  await (await response(`/api/v1/manage/${slug}`, 401)).arrayBuffer();
  const owner = await data(`/api/v1/manage/${slug}`, 200, { cookie });
  assert.equal(owner.slots[0].state, "locked");
  const early = await response(`${calendarPath}/slots/${slot}/open`, 403, { cookie, payload: {} });
  assert.equal((await early.json()).error.code, "GIFT_LOCKED");
  await writeFile(record, JSON.stringify({ slug, slot, token }) + "\n", { mode: 0o600, flag: "wx" });
  console.log("Staging access, HTTPS, assets, index exclusion, calendar creation, sharing, gift, timed lock and reporting passed.");
}
