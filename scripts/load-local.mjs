import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";
import { startLocalWorker } from "../tests/helpers/local-worker.mjs";
import { stagingClient } from "./staging-client.mjs";

const { values } = parseArgs({ options: {
  seconds: { type: "string", default: "300" },
  staging: { type: "boolean" },
  connections: { type: "string" },
} });
const seconds = Number(values.seconds);
if (!Number.isSafeInteger(seconds) || seconds < 10 || seconds > 300) {
  throw new Error("Run with --seconds between 10 and 300.");
}

const visitors = 50;
const pace = 5000;
const connections = Number(values.connections ?? 1);
if (values.connections !== undefined && (!values.staging || !Number.isSafeInteger(connections) ||
    connections < 1 || connections > visitors)) {
  throw new Error(`Use --connections with --staging and a count between 1 and ${visitors}.`);
}
const staging = [];
const fixture = values.staging ? undefined : await startLocalWorker();
let stopped = false;
function stop() {
  stopped = true;
  fixture?.child.kill("SIGTERM");
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function request(path, payload, cookie, visitor = 0) {
  if (values.staging) return staging[visitor % staging.length].request(path, { payload, cookie });
  const { origin } = fixture;
  return fetch(origin + path, {
    method: payload ? "POST" : "GET",
    headers: { ...(payload && { origin, "content-type": "application/json" }), ...(cookie && { cookie }) },
    body: payload ? JSON.stringify(payload) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

function endpointCookie(response, prefix) {
  const cookie = response.headers.getSetCookie().find((entry) => entry.startsWith(prefix));
  assert.ok(cookie, "Fixture must establish a visitor or management session.");
  return cookie.split(";", 1)[0];
}

let remoteCleanup;
try {
  if (values.staging) {
    for (let i = 0; i < connections; i++) staging.push(await stagingClient({ multiplex: true }));
    const denied = await staging[0].request("/api/v1/_health", { authenticate: false });
    assert.equal(denied.status, 401, "The staging endpoint must require authentication.");
    await denied.arrayBuffer();
  }
  const created = await request("/api/v1/calendars", {
    festivalId: "new-year-2027", themeId: "midnight-gold", timezone: "UTC",
    nickname: "Load fixture", title: "Load rehearsal calendar", allowAnonymous: true,
  });
  assert.equal(created.status, 201, "The synthetic calendar did not create.");
  const ownerCookie = endpointCookie(created, "__Host-ff_manage_");
  const { data: { slug } } = await created.json();
  const apiPath = `/api/v1/calendars/${slug}`;
  if (values.staging) remoteCleanup = () => staging[0].request(apiPath, { method: "DELETE", cookie: ownerCookie });
  const webPath = `/c/${slug}`;
  const publicCalendar = await request(apiPath);
  const { data: { slots } } = await publicCalendar.json();
  assert.equal(slots.length, 8);
  const owner = await request(`/api/v1/manage/${slug}`, undefined, ownerCookie);
  assert.equal(owner.status, 200);
  const { data: { slots: ownerSlots } } = await owner.json();

  const guestCookies = await Promise.all(slots.map(async () => {
    const view = await request(webPath);
    const visitor = endpointCookie(view, "__Host-ff_visitor=");
    await view.arrayBuffer();
    return visitor;
  }));

  const samples = new Map();
  let inFlight = 0;
  let peak = 0;
  const reads = [
    ["calendar", apiPath], ["calendar", apiPath], ["slots", apiPath + "/slots"],
    ["slots", apiPath + "/slots"], ["catalog", "/api/v1/site/config"], ["sharedHtml", webPath],
  ];
  const start = performance.now();
  const deadline = start + seconds * 1000;
  const environment = values.staging ? "Cloudflare staging via multiplexed HTTP/2" : "local workerd and D1 on loopback";
  console.log(`Measuring ${visitors} virtual visitors for ${seconds} seconds on ${environment}.`);
  if (values.staging) console.log(`Using ${connections} HTTP/2 connections.`);

  async function measure(visitor, name, target, expected, payload, cookie) {
    const started = performance.now();
    peak = Math.max(peak, ++inFlight);
    let status = 0;
    let transportFailure;
    try {
      const response = await request(target, payload, cookie, visitor);
      await response.arrayBuffer();
      status = response.status;
    } catch (error) {
      transportFailure = error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout-or-abort" : "network";
    } finally {
      inFlight--;
    }
    if (!samples.has(name)) samples.set(name, []);
    samples.get(name).push({ elapsed: performance.now() - started, status, ok: status === expected, transportFailure });
  }

  async function visit(id) {
    for (let wave = 0; !stopped && performance.now() < deadline; wave++) {
      if (wave === 0 && id < slots.length) {
        await measure(id, "sendGift", apiPath + "/gifts", 201, {
          slotId: slots[id].id, anonymous: true, message: "Synthetic rehearsal wish", giftType: "gift-box",
        }, guestCookies[id]);
      } else if (wave === 1 && id < 5) {
        const eligible = ownerSlots[id].unlockAt * 1000 <= Date.now();
        await measure(id, eligible ? "openGift" : "lockedGift", `${apiPath}/slots/${slots[id].id}/open`, eligible ? 200 : 403, {}, ownerCookie);
      } else {
        const [name, target] = reads[(id + wave) % reads.length];
        await measure(id, name, target, 200);
      }
      const next = Math.min(start + (wave + 1) * pace, deadline);
      if (next > performance.now()) await wait(next - performance.now());
    }
  }

  await Promise.all(Array.from({ length: visitors }, (_, id) => visit(id)));

  function summarize(rows) {
    const times = rows.map(({ elapsed }) => elapsed).sort((a, b) => a - b);
    const errors = rows.filter(({ ok }) => !ok);
    return {
      requests: rows.length, unexpected: errors.length,
      p95Ms: Math.round(times[Math.ceil(times.length * 0.95) - 1] ?? 0),
      failedStatuses: errors.reduce((counts, { status }) => ({ ...counts, [status]: (counts[status] ?? 0) + 1 }), {}),
      transportFailures: errors.reduce((counts, { transportFailure }) => {
        if (transportFailure) counts[transportFailure] = (counts[transportFailure] ?? 0) + 1;
        return counts;
      }, {}),
    };
  }

  const all = summarize([...samples.values()].flat());
  const core = summarize([...samples].filter(([name]) => name !== "sharedHtml").flatMap(([, rows]) => rows));
  const report = {
    environment,
    ...(values.staging && { connections }),
    plannedSeconds: seconds, elapsedSeconds: Number(((performance.now() - start) / 1000).toFixed(1)),
    visitors, peakInFlight: peak, all, core,
    endpoints: Object.fromEntries([...samples].map(([name, rows]) => [name, summarize(rows)])),
  };
  console.log(JSON.stringify(report, null, 2));
  if (stopped || !all.requests || all.unexpected / all.requests >= 0.01 || core.p95Ms >= 800) process.exitCode = 1;
} finally {
  process.removeListener("SIGINT", stop);
  process.removeListener("SIGTERM", stop);
  try {
    if (remoteCleanup) {
      const response = await remoteCleanup();
      assert.equal(response.status, 200, "The synthetic staging calendar could not be cleaned up.");
      await response.arrayBuffer();
    }
  } finally {
    for (const client of staging) client.close();
    await fixture?.close();
  }
}
