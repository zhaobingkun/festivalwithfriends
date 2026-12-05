import { readFile } from "node:fs/promises";
import { stagingHttp2 } from "./staging-h2.mjs";

export async function stagingClient({ multiplex = false } = {}) {
  const [config, credentials] = await Promise.all([
    readFile(".wrangler/staging/web-workers-dev.json", "utf8").then(JSON.parse),
    readFile(".wrangler/staging/web-credentials.json", "utf8").then(JSON.parse),
  ]);
  const url = new URL(credentials.url);
  if (url.origin !== credentials.url || url.protocol !== "https:" ||
      !/^festival-web-staging\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname) ||
      config.name !== "festival-web-staging" || config.vars?.APP_ENV !== "staging" ||
      !Object.hasOwn(config.vars?.SITE_HOSTS ?? {}, url.hostname) ||
      credentials.username !== "staging" || !/^[A-Za-z0-9_-]{43}$/.test(credentials.password)) {
    throw new Error("Expected the configured, authenticated Festival With Friends staging origin.");
  }
  const origin = url.origin;
  const authorization = "Basic " + Buffer.from(`${credentials.username}:${credentials.password}`).toString("base64");
  const transport = multiplex ? await stagingHttp2(origin) : undefined;
  return {
    origin,
    close: () => transport?.close(),
    request(path, { method, payload, cookie, authenticate = true } = {}) {
      const target = new URL(path, origin);
      if (target.origin !== origin) throw new Error("Staging requests must stay on the configured origin.");
      const options = {
        method: method ?? (payload ? "POST" : "GET"),
        headers: {
          ...(authenticate && { authorization }),
          ...(payload && { origin, "content-type": "application/json" }),
          ...(method === "DELETE" && { origin }),
          ...(cookie && { cookie }),
        },
        body: payload ? JSON.stringify(payload) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      };
      return transport ? transport.request(target, options) : fetch(target, options);
    },
  };
}
