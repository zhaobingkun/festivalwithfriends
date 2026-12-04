import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});
