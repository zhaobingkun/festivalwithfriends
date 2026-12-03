import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { getPlatformProxy } from "wrangler";
import festival from "../../configs/festivals/new-year-2027.json" with { type: "json" };

const port = process.argv[2] ?? "8789";
const directory = await mkdtemp(join(tmpdir(), "festival-e2e-"));
const state = join(directory, "state");
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
let worker;
const run = (...args) => {
  const result = spawnSync(process.execPath, args, {
    env: { ...process.env, FESTIVAL_LOCAL_STATE_DIR: state }, stdio: "inherit",
  });
  if (result.status !== 0) throw new Error("Local test setup failed.");
};
const stop = () => worker?.kill("SIGTERM");
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

try {
  run(wrangler, "d1", "migrations", "apply", "DB", "--local", "-c", "apps/api/wrangler.jsonc", "--persist-to", state);
  run("scripts/seed-local.mjs");

  // Keep the isolated creation tests usable after the real festival ends.
  if (new Date().toISOString().slice(0, 10) >= festival.endDate) {
    const platform = await getPlatformProxy({
      configPath: resolve("apps/api/wrangler.jsonc"), persist: { path: join(state, "v3") }, remoteBindings: false,
    });
    try {
      const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
      const start = day(-1);
      const end = day(6);
      await platform.env.DB.prepare(`UPDATE festivals SET start_date = ?1, end_date = ?2,
        config_json = json_set(config_json, '$.startDate', ?1, '$.endDate', ?2)
        WHERE site_id = ?3 AND festival_key = ?4 AND year = ?5 AND version = ?6
      `).bind(start, end, festival.siteKey, festival.festivalKey, festival.year, festival.version).run();
    } finally {
      await platform.dispose();
    }
  }

  worker = spawn(process.execPath, [wrangler, "dev", "--local", "-c", "apps/web/wrangler.jsonc",
    "-c", "apps/api/wrangler.jsonc", "--persist-to", state, "--port", port], { stdio: "inherit" });
  process.exitCode = await new Promise((done, fail) => {
    worker.once("error", fail);
    worker.once("exit", (code) => done(code ?? 0));
  });
} finally {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  await rm(directory, { recursive: true, force: true });
}
