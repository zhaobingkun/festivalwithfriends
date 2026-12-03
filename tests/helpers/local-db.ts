import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getPlatformProxy } from "wrangler";

export async function localDatabase() {
  const platform = await getPlatformProxy<{ DB: D1Database }>({
    configPath: resolve("apps/api/wrangler.jsonc"),
    persist: false,
    remoteBindings: false,
  });
  try {
    const db = platform.env.DB;
    const files = (await readdir("migrations")).filter((name) => name.endsWith(".sql")).sort();
    for (const file of files) {
      const sql = await readFile(resolve("migrations", file), "utf8");
      await db.batch(sql.split("--> statement-breakpoint")
        .map((statement) => statement.trim()).filter(Boolean).map((statement) => db.prepare(statement)));
    }
    return { db, dispose: platform.dispose };
  } catch (error) {
    await platform.dispose();
    throw error;
  }
}
