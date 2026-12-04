import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";

it("staging packaging defaults to dry-run and placeholders cannot trigger any Wrangler calls", async () => {
  const sandbox = await mkdtemp(join(tmpdir(), "festival-staging-command-"));
  const command = resolve("scripts/deploy-staging.mjs");
  try {
    for (const file of ["apps/api/wrangler.staging.jsonc", "apps/web/wrangler.staging.jsonc"]) {
      const target = join(sandbox, file);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, await readFile(file, "utf8"));
    }
    const stub = join(sandbox, "node_modules/wrangler/bin/wrangler.js");
    await mkdir(dirname(stub), { recursive: true });
    // Deliberately omit Wrangler itself and give the script a recorder without networking.
    await writeFile(stub, `
      const args = process.argv.slice(2);
      if (args[0] !== "deploy" || !args.includes("--dry-run")) process.exit(3);
      console.log(JSON.stringify(args));
    `);
    const dryRun = spawnSync(process.execPath, [command], { cwd: sandbox, encoding: "utf8" });
    expect(dryRun.status).toBe(0);
    const calls = dryRun.stdout.trim().split("\n").map((line) => JSON.parse(line));
    expect(calls).toHaveLength(2);
    for (const args of calls) expect(args).toContain("--dry-run");

    const blocked = spawnSync(process.execPath, [command, "--apply"], { cwd: sandbox, encoding: "utf8" });
    expect(blocked.status).toBe(1);
    expect(blocked.stdout).toBe("");
    expect(blocked.stderr).toContain("Set the approved staging account");

    const webConfig = join(sandbox, "apps/web/wrangler.staging.jsonc");
    const web = await readFile(webConfig, "utf8");
    await writeFile(webConfig, web.replace('"workers_dev": false', '"workers_dev": true'));
    const unguarded = spawnSync(process.execPath, [command, "--dry-run"], { cwd: sandbox, encoding: "utf8" });
    expect(unguarded.status).toBe(1);
    expect(unguarded.stdout).toBe("");
    expect(unguarded.stderr).toContain("requires the restricted Web entry point");
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

it("checks both staging deployments, migrations and host registration before invoking deployment", async () => {
  const sandbox = await mkdtemp(join(tmpdir(), "festival-staging-preflight-"));
  try {
    const migrations = (await readdir("migrations")).filter((name) => name.endsWith(".sql"));
    const config = {
      account_id: "a".repeat(32), workers_dev: false, preview_urls: false, vars: { APP_ENV: "staging" },
    };
    const host = "staging.festival.test";
    const api = {
      ...config, name: "festival-api-staging",
      d1_databases: [{
        binding: "DB", database_name: "festival-staging", database_id: "00000000-0000-0000-0000-000000000001",
      }],
    };
    const web = {
      ...config, name: "festival-web-staging",
      vars: { ...config.vars, SITE_HOSTS: { [host]: "new-year" } },
      routes: [{ pattern: host, custom_domain: true }],
      services: [{ binding: "API", service: api.name }],
    };
    await mkdir(join(sandbox, "node_modules/wrangler/bin"), { recursive: true });
    await mkdir(join(sandbox, "migrations"));
    await Promise.all([
      writeFile(join(sandbox, "api.json"), JSON.stringify(api)),
      writeFile(join(sandbox, "web.json"), JSON.stringify(web)),
      ...migrations.map((name) => writeFile(join(sandbox, "migrations", name), "")),
    ]);
    // This recorder is the only executable under the mock Wrangler path.
    await writeFile(join(sandbox, "node_modules/wrangler/bin/wrangler.js"), `
      const { appendFileSync } = require("node:fs");
      const { basename } = require("node:path");
      const args = process.argv.slice(2);
      const config = basename(args[args.indexOf("--config") + 1]);
      appendFileSync("calls", [args[0], config].join(" ") + "\\n");
      if (args[0] === "deployments") console.log('[{"id":"prior-version"}]');
      else if (args[0] === "d1") {
        if (!args.includes("--remote") || !args.includes("--json")) process.exit(3);
        const migrations = ${JSON.stringify(migrations)};
        if (process.env.FESTIVAL_TEST_STAGE_STATE === "pending") migrations.pop();
        const hostname = process.env.FESTIVAL_TEST_STAGE_STATE === "wrong-host" ? "other.festival.test" : "${host}";
        console.log(JSON.stringify([
          { results: migrations.map((name) => ({ name })) },
          { results: [{ hostname, site_key: "new-year" }] },
        ]));
      } else if (args[0] !== "deploy") process.exit(3);
    `);
    const run = async (state: string) => {
      await writeFile(join(sandbox, "calls"), "");
      const execution = spawnSync(process.execPath, [
        resolve("scripts/deploy-staging.mjs"), "--apply", "--api-config", "api.json", "--web-config", "web.json",
      ], {
        cwd: sandbox, encoding: "utf8",
        env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: config.account_id, FESTIVAL_TEST_STAGE_STATE: state },
      });
      const calls = (await readFile(join(sandbox, "calls"), "utf8")).trim().split("\n");
      return { execution, calls };
    };
    const preflight = ["deployments api.json", "deployments web.json", "d1 api.json"];
    for (const [state, reason] of [["pending", "reviewed staging migrations"], ["wrong-host", "hostname mappings"]]) {
      const { execution, calls } = await run(state);
      expect(execution.status).toBe(1);
      expect(execution.stderr).toContain(reason);
      expect(calls).toEqual(preflight);
    }
    const { execution, calls } = await run("ready");
    expect(execution.status, execution.stderr).toBe(0);
    expect(calls).toEqual([...preflight, "deploy api.json", "deploy web.json"]);
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});
