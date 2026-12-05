import { once } from "node:events";
import { request } from "node:http";
import { connect } from "node:http2";
import { Readable } from "node:stream";
import { connect as tlsConnect } from "node:tls";

async function proxyTunnel(target, proxyUrl) {
  const proxy = new URL(proxyUrl);
  if (proxy.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(proxy.hostname) ||
      proxy.username || proxy.password) {
    throw new Error("Staging load tests support an HTTP proxy on the local machine.");
  }
  return new Promise((resolve, reject) => {
    const authority = target.hostname + ":443";
    const tunnel = request(proxy, {
      method: "CONNECT",
      path: authority,
      headers: { host: authority },
      agent: false,
    });
    const timeout = setTimeout(() => tunnel.destroy(new Error("The staging proxy tunnel timed out.")), 10_000);
    tunnel.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    tunnel.once("connect", (response, socket, remaining) => {
      clearTimeout(timeout);
      if (response.statusCode !== 200) {
        socket.destroy();
        reject(new Error("The local proxy refused the staging tunnel."));
        return;
      }
      if (remaining.length) socket.unshift(remaining);
      resolve(socket);
    });
    tunnel.end();
  });
}

export async function stagingHttp2(origin) {
  const target = new URL(origin);
  const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  const socket = proxy ? await proxyTunnel(target, proxy) : undefined;
  const session = connect(target, socket ? {
    createConnection: () => tlsConnect({ socket, servername: target.hostname, ALPNProtocols: ["h2"] }),
  } : {});
  session.on("error", () => {});
  try {
    await once(session, "connect", { signal: AbortSignal.timeout(10_000) });
    if (session.alpnProtocol !== "h2") throw new Error("The staging connection did not negotiate HTTP/2.");
  } catch (error) {
    session.destroy();
    throw error;
  }

  return {
    async request(url, { method, headers, body, signal }) {
      const stream = session.request({ ":method": method, ":path": url.pathname + url.search, ...headers }, { signal });
      // A stream can be canceled after headers arrive, when its body is owned by the caller.
      stream.on("error", () => {});
      stream.end(body);
      const [fields] = await once(stream, "response", { signal });
      const status = fields[":status"];
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(fields)) {
        if (!name.startsWith(":")) {
          for (const item of Array.isArray(value) ? value : [value]) responseHeaders.append(name, item);
        }
      }
      if (status >= 300 && status < 400) {
        stream.destroy();
        throw new Error("Staging unexpectedly redirected a load-test request.");
      }
      const content = method === "HEAD" || status === 204 || status === 205 ? null : Readable.toWeb(stream);
      return new Response(content, { status, headers: responseHeaders });
    },
    close() { session.destroy(); },
  };
}
