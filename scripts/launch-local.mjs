import assert from "node:assert/strict";
import { startLocalWorker } from "../tests/helpers/local-worker.mjs";
import festival from "../configs/festivals/new-year-2027.json" with { type: "json" };
import gifts from "../configs/gifts/new-year.json" with { type: "json" };

const hostname = "staging.festival.test";
const canonical = `https://${hostname}`;
const id = `${festival.festivalKey}-${festival.year}`;
const fixture = await startLocalWorker(hostname);

function request(path, { payload, cookie, host = hostname } = {}) {
  return fixture.client.fetch(path, {
    method: payload ? "POST" : "GET",
    headers: {
      host,
      "CF-Connecting-IP": "192.0.2.10",
      ...(payload && { origin: `http://${host}` }),
      ...(cookie && { cookie }),
    },
    data: payload,
    maxRedirects: 0,
  });
}

async function responseData(path, options) {
  const response = await request(path, options);
  assert.equal(response.status(), 200);
  return (await response.json()).data;
}

try {
  const catalog = await responseData("/api/v1/site/config");
  const dates = { startDate: festival.startDate, endDate: festival.endDate };
  assert.deepEqual(catalog.festivals.map((item) => item.id), [id]);
  assert.equal(catalog.festivals[0].startDate, dates.startDate);
  assert.equal(catalog.festivals[0].endDate, dates.endDate);
  assert.equal(catalog.festivals[0].unlockMode, festival.unlockMode);
  assert.deepEqual(catalog.themes.map(({ id }) => id).sort(), [...festival.themeKeys].sort());
  const animations = new Set(festival.giftTypes.map((gift) => gifts[gift].animationKey));
  const expectedFeatures = [
    ...festival.themeKeys.map((theme) => `theme.${theme}`),
    ...festival.giftTypes.map((gift) => `gift.${gift}`),
    ...[...animations].map((animation) => `animation.${animation}`),
    "poster.download",
  ].sort();
  assert.deepEqual(catalog.features.map(({ key }) => key).sort(), expectedFeatures);
  assert.equal(catalog.monetizationMode, "FREE");
  assert.equal(catalog.adsConfig.enabled, false);
  for (const { key, enabled, allowed, effectivePrice } of catalog.features) {
    assert.ok(enabled && allowed && effectivePrice.amountMinor === 0, `${key} must be available for free`);
  }

  const publication = await responseData("/api/v1/site/publication");
  assert.equal(publication.origin, canonical);
  assert.equal(publication.index, false);
  assert.equal(publication.measurementId, undefined);
  const homepage = await request("/");
  assert.equal(homepage.status(), 200);
  assert.equal(homepage.headers()["x-robots-tag"], "noindex");
  assert.ok((await homepage.text()).includes(`href="${canonical}/"`));
  for (const path of ["/ads.txt", "/valentine"]) assert.equal((await request(path)).status(), 404);
  for (const path of ["/api/v1/orders", "/api/v1/payments/webhook"]) {
    assert.equal((await request(path, { payload: {} })).status(), 404);
  }
  assert.equal((await request("/", { host: "unregistered.festival.test" })).status(), 404);

  const zones = [
    { timezone: "America/Los_Angeles", first: "2026-12-25T08:00:00Z", last: "2027-01-01T08:00:00Z", end: "2027-01-02T08:00:00Z" },
    { timezone: "Asia/Tokyo", first: "2026-12-24T15:00:00Z", last: "2026-12-31T15:00:00Z", end: "2027-01-01T15:00:00Z" },
  ];
  const results = [];
  const giftsPerCalendar = Math.min(8, festival.maxGiftsPerVisitor, festival.giftTypes.length);
  const calendars = Math.max(festival.themeKeys.length, zones.length, Math.ceil(festival.giftTypes.length / giftsPerCalendar));
  for (let index = 0; index < calendars; index++) {
    const zone = zones[index % zones.length];
    const themeId = festival.themeKeys[index % festival.themeKeys.length];
    const giftTypes = festival.giftTypes.slice(index * giftsPerCalendar, (index + 1) * giftsPerCalendar);
    const now = Date.now();
    const created = await request("/api/v1/calendars", { payload: {
      festivalId: id, themeId, timezone: zone.timezone, nickname: "Release rehearsal", allowAnonymous: true,
    } });
    if (now >= Date.parse(zone.end)) {
      assert.equal(created.status(), 410);
      assert.equal((await created.json()).error.code, "CALENDAR_CLOSED");
      results.push({ timezone: zone.timezone, creation: 410 });
      continue;
    }

    assert.equal(created.status(), 201);
    const { data: { slug } } = await created.json();
    const ownerCookie = created.headersArray().find(({ name, value }) =>
      name.toLowerCase() === "set-cookie" && value.startsWith("__Host-ff_manage_"))?.value;
    assert.ok(ownerCookie);
    const cookie = ownerCookie.split(";", 1)[0];
    const calendarPath = `/api/v1/calendars/${slug}`;
    const publicCalendar = await responseData(calendarPath);
    assert.deepEqual(publicCalendar.dates, dates);
    const owner = await responseData(`/api/v1/manage/${slug}`, { cookie });
    assert.equal(owner.testOffers, undefined);
    assert.equal(owner.testOrders, undefined);
    assert.equal(owner.payments, undefined);
    assert.deepEqual(owner.themes.map(({ id }) => id).sort(), [...festival.themeKeys].sort());
    assert.equal((await request(calendarPath + "/poster", { cookie })).status(), 200);
    const options = await responseData(calendarPath + "/gift-options");
    assert.deepEqual(options.items.map(({ key, artwork }) => [key, artwork.animationKey]),
      festival.giftTypes.map((key) => [key, gifts[key].animationKey]));
    assert.equal(owner.slots.length, 8);
    assert.equal(owner.calendar.closesAt, Date.parse(zone.end) / 1000);
    const [first] = owner.slots;
    assert.equal(first.unlockAt, Date.parse(zone.first) / 1000);
    assert.equal(owner.slots.at(-1).unlockAt, Date.parse(zone.last) / 1000);

    const message = "Synthetic launch wish";
    for (const [slotIndex, giftType] of giftTypes.entries()) {
      const slot = owner.slots[slotIndex];
      const gift = await request(calendarPath + "/gifts", {
        payload: { slotId: slot.id, anonymous: true, giftType, message },
      });
      assert.equal(gift.status(), 201, `${giftType} must be sendable for free`);
      const open = await request(`${calendarPath}/slots/${slot.id}/open`, { cookie, payload: {} });
      if (now < slot.unlockAt * 1000) {
        assert.equal(open.status(), 403);
        assert.equal((await open.json()).error.code, "GIFT_LOCKED");
      } else {
        assert.equal(open.status(), 200);
        assert.equal((await open.json()).data.message, message);
      }
    }
    const shared = await request(`/c/${slug}`);
    assert.equal(shared.status(), 200);
    assert.equal(shared.headers()["x-robots-tag"], "noindex");
    assert.ok(!(await shared.text()).includes(message));
    results.push({ timezone: zone.timezone, slots: owner.slots.length, firstUnlock: zone.first,
      finalUnlock: zone.last, closesAt: zone.end, themeId, creation: created.status(), giftsSent: giftTypes });
  }

  console.log(JSON.stringify({
    environment: "isolated local workerd and D1 using staging settings",
    catalog: { festival: id, ...dates, freeItems: expectedFeatures.length },
    seedApplications: 2, monetizationMode: catalog.monetizationMode,
    indexing: publication.index, ads: catalog.adsConfig.enabled, paymentEndpoints: 404, zones: results,
  }, null, 2));
} finally {
  await fixture.close();
}
