import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";
import festival from "../configs/festivals/new-year-2027.json" with { type: "json" };

const { values } = parseArgs({ options: { "previous-dir": { type: "string" } } });
if (!values["previous-dir"]) throw new Error("Pass the local build of the prior revision with --previous-dir.");
const current = resolve(".");
const previous = resolve(values["previous-dir"]);
if (current === previous) throw new Error("Use a separate build directory for the prior revision.");
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
const migrationList = (await readdir("migrations")).filter((file) => file.endsWith(".sql")).sort();
const tmp = await mkdtemp(join(tmpdir(), "festival-rollback-"));
const source = join(tmp, "source");
const restored = join(tmp, "restored");
const backup = join(tmp, "fixture.sql");
let child;

const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
const origin = `http://127.0.0.1:${port}`;

function run(command, args, env = process.env) {
  const result = spawnSync(process.execPath, [command, ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env,
  });
  if (result.status !== 0) {
    // The CLI may include an SQL statement with fixture data in error details.
    const setupError = args[1] === "migrations" ? result.stderr.trim() : "";
    throw new Error(`Local rehearsal command failed (${args.slice(0, 2).join(" ")}, ${result.signal ?? result.status}). ${setupError}`.trim());
  }
  return result.stdout;
}

async function configs(configRoot, namespace, directory) {
  await mkdir(directory, { recursive: true });
  const api = JSON.parse(await readFile(join(configRoot, "apps/api/wrangler.jsonc"), "utf8"));
  const web = JSON.parse(await readFile(join(configRoot, "apps/web/wrangler.jsonc"), "utf8"));
  api.main = join(configRoot, "apps/api", api.main);
  api.d1_databases[0].migrations_dir = join(current, "migrations");
  api.vars.APP_ENV = "staging";
  web.main = join(configRoot, "apps/web", web.main);
  web.assets.directory = join(configRoot, "apps/web", web.assets.directory);
  web.vars = { APP_ENV: "staging", SITE_HOSTS: { "127.0.0.1": "new-year" } };
  const apiPath = join(directory, `api-${namespace}.json`);
  const webPath = join(directory, `web-${namespace}.json`);
  await Promise.all([writeFile(apiPath, JSON.stringify(api)), writeFile(webPath, JSON.stringify(web))]);
  return { apiPath, webPath, state: join(directory, ".wrangler/state") };
}

function d1(config, command, ...args) {
  const persist = command[0] === "export" ? [] : ["--persist-to", config.state];
  return run(wrangler, ["d1", ...command, "DB", "--local", "--config", config.apiPath, ...persist, ...args]);
}

async function restoreLocalExport(config) {
  // Initialize a fresh Miniflare database, then apply the dump without the CLI's
  // statement splitting. The logical dump may list child tables before parents.
  d1(config, ["execute"], "--command", "CREATE TABLE restore_probe (id INTEGER); DROP TABLE restore_probe;");
  const directory = join(config.state, "v3/d1/miniflare-D1DatabaseObject");
  const databases = (await readdir(directory)).filter((name) => /^[0-9a-f]{64}\.sqlite$/.test(name));
  assert.equal(databases.length, 1, "Use only the new isolated rehearsal database.");
  const sql = await readFile(backup, "utf8");
  const database = new DatabaseSync(join(directory, databases[0]), { enableForeignKeyConstraints: false });
  try {
    database.exec("BEGIN");
    database.exec(sql);
    assert.equal(database.prepare("PRAGMA foreign_key_check").all().length, 0);
    database.exec("COMMIT");
  } finally {
    database.close();
  }
}

async function stop() {
  if (!child) return;
  if (child.exitCode === null && child.signalCode === null) {
    const finished = once(child, "exit");
    child.kill("SIGTERM");
    await finished;
  }
  child = undefined;
}

async function start(config) {
  child = spawn(process.execPath, [wrangler, "dev", "--local", "-c", config.webPath,
    "-c", config.apiPath, "--persist-to", config.state, "--port", String(port)], { stdio: "ignore" });
  const deadline = Date.now() + 60_000;
  while (child.exitCode === null && Date.now() < deadline) {
    try {
      const check = await call("/api/v1/_health");
      if (check.ok && (await check.json()).data.siteKey === "new-year") return;
    } catch {
      // Wait until the staged configuration is listening.
    }
    await wait(200);
  }
  throw new Error("The local staging configuration did not become ready.");
}

async function call(path, payload, cookie) {
  return fetch(origin + path, {
    method: payload ? "POST" : "GET",
    headers: {
      "CF-Connecting-IP": "192.0.2.10",
      ...(payload && { origin, "content-type": "application/json" }),
      ...(cookie && { cookie }),
    },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(5000),
  });
}

async function body(path, status, payload, cookie) {
  const response = await call(path, payload, cookie);
  assert.equal(response.status, status);
  return (await response.json()).data;
}

try {
  const [latest, legacy, recovered] = await Promise.all([
    configs(current, "current", source), configs(previous, "previous", source), configs(current, "recovered", restored),
  ]);
  d1(latest, ["migrations", "apply"]);
  const migrated = () => JSON.parse(d1(latest, ["execute"], "--json", "--command",
    "SELECT name FROM d1_migrations ORDER BY id;"))[0].results.map(({ name }) => name).sort();
  assert.deepEqual(migrated(), migrationList);
  d1(latest, ["migrations", "apply"]);
  assert.deepEqual(migrated(), migrationList);

  run("scripts/seed-local.mjs", ["--validation"], { ...process.env, FESTIVAL_LOCAL_STATE_DIR: latest.state });
  const day = (offset) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);
  d1(latest, ["execute"], "--command", `UPDATE festivals SET start_date = '${day(-5)}', end_date = '${day(2)}',
    config_json = json_set(config_json, '$.startDate', '${day(-5)}', '$.endDate', '${day(2)}')
    WHERE site_id = '${festival.siteKey}' AND festival_key = '${festival.festivalKey}' AND version = ${festival.version};`);

  await start(latest);
  const created = await call("/api/v1/calendars", {
    festivalId: "new-year-2027", themeId: "midnight-gold", timezone: "UTC",
    nickname: "Rehearsal fixture", title: "A synthetic countdown", allowAnonymous: true,
  });
  assert.equal(created.status, 201);
  const session = created.headers.getSetCookie().find((entry) => entry.startsWith("__Host-ff_manage_")).split(";", 1)[0];
  const { data: { slug, recoveryUrl } } = await created.json();
  const publicPath = `/api/v1/calendars/${slug}`;
  const ownerPath = `/api/v1/manage/${slug}`;
  const { slots } = await body(publicPath, 200);
  assert.equal(slots.length, 8);
  const gift = "Synthetic wish from the release rehearsal";
  const send = (index, message) => body(publicPath + "/gifts", 201, {
    slotId: slots[index].id, anonymous: true, giftType: "gift-box", message,
  });
  const open = (index, cookie = session) => body(`${publicPath}/slots/${slots[index].id}/open`, 200, {}, cookie);
  await send(0, gift);
  const first = await open(0);
  assert.equal(first.message, gift);
  assert.equal(first.firstOpen, true);
  const html = await call(`/c/${slug}`);
  assert.equal(html.headers.get("x-robots-tag"), "noindex");
  assert.ok((await html.text()).includes("A synthetic countdown"));

  await stop();
  d1(latest, ["export"], "--output", backup);
  assert.ok((await stat(backup)).size > 0);

  await start(legacy);
  const old = await body(ownerPath, 200, undefined, session);
  assert.equal(old.slots.length, 8);
  const repeated = await open(0);
  assert.equal(repeated.openedAt, first.openedAt);
  assert.equal(repeated.firstOpen, false);
  await send(1, "Synthetic write during rollback");
  const second = await open(1);
  assert.equal(second.firstOpen, true);
  await stop();

  await start(latest);
  assert.equal((await open(1)).openedAt, second.openedAt);
  await stop();

  await restoreLocalExport(recovered);
  const checks = JSON.parse(d1(recovered, ["execute"], "--json", "--command",
    "PRAGMA foreign_key_check; SELECT event_name, count FROM daily_stats ORDER BY event_name;"));
  assert.deepEqual(checks[0].results, []);
  assert.deepEqual(checks[1].results, [
    { event_name: "calendar_created", count: 1 }, { event_name: "gift_opened", count: 1 }, { event_name: "gift_sent", count: 1 },
  ]);
  await start(recovered);
  const original = await body(publicPath, 200);
  assert.equal(original.slots.filter((slot) => slot.filled).length, 1);
  assert.equal((await open(0)).openedAt, first.openedAt);
  const token = new URLSearchParams(new URL(recoveryUrl).hash.slice(1)).get("token");
  const recovery = await call("/api/v1/auth/recover", { slug, token });
  assert.equal(recovery.status, 200);
  await recovery.arrayBuffer();
  assert.equal((await body(ownerPath, 200, undefined, session)).calendar.title, "A synthetic countdown");

  console.log(JSON.stringify({
    environment: "isolated local staging configuration",
    migrations: migrationList, repeatMigrations: "passed", stagingNoindex: "passed",
    workerRollback: "prior version read and wrote current data",
    workerRollForward: "current version read data written by prior version",
    backupBytes: (await stat(backup)).size, restoredSlots: original.slots.length,
    backupStats: "one create, one send, one first open",
    backupForeignKeys: "passed", recoveryAfterRestore: "passed",
  }, null, 2));
} finally {
  await stop();
  await rm(tmp, { recursive: true, force: true });
}
