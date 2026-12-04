import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { request } from "@playwright/test";

export async function startLocalWorker(launchHostname) {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));

  const origin = `http://127.0.0.1:${port}`;
  const client = await request.newContext({
    baseURL: origin,
    extraHTTPHeaders: launchHostname ? { host: launchHostname } : undefined,
    timeout: 5000,
  });
  const command = ["tests/helpers/start-web.mjs", String(port)];
  if (launchHostname) command.push("--launch", launchHostname);
  const child = spawn(process.execPath, command, { stdio: "ignore" });
  const stopped = once(child, "exit");
  async function close() {
    child.kill("SIGTERM");
    await stopped;
    await client.dispose();
  }
  const deadline = performance.now() + 60_000;
  try {
    while (child.exitCode === null && performance.now() < deadline) {
      const response = await client.get("/api/v1/_health", { timeout: 3000 }).catch(() => undefined);
      const ready = response?.ok() && (await response.json()).data.siteKey === "new-year";
      await response?.dispose();
      if (ready) return { origin, client, child, close };
      await wait(200);
    }
    throw new Error("The isolated local Worker did not become ready.");
  } catch (error) {
    await close();
    throw error;
  }
}
