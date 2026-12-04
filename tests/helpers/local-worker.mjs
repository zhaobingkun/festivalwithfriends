import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";

export async function startLocalWorker() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));

  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["tests/helpers/start-web.mjs", String(port)], { stdio: "ignore" });
  const stopped = once(child, "exit");
  async function close() {
    child.kill("SIGTERM");
    await stopped;
  }
  const deadline = performance.now() + 60_000;
  try {
    while (child.exitCode === null && performance.now() < deadline) {
      const response = await fetch(origin + "/api/v1/_health", { signal: AbortSignal.timeout(3000) })
        .catch(() => undefined);
      if (response?.ok && (await response.json()).data.siteKey === "new-year") return { origin, child, close };
      await wait(200);
    }
    throw new Error("The isolated local Worker did not become ready.");
  } catch (error) {
    await close();
    throw error;
  }
}
