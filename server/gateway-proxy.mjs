import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BASE_URL } from "./catalog.mjs";

const STRIPPED_REQUEST_HEADERS = new Set([
  "host",
  "authorization",
  "proxy-authorization",
  "connection",
  "keep-alive",
  "upgrade",
  "x-api-key",
]);
const STRIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "upgrade",
]);

function writeJsonError(response, status, message) {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify({ error: { message } }));
}

function upstreamBasePath(upstream) {
  return upstream.pathname.replace(/\/+$/, "") || "/";
}

function endpointPath(pathname, basePath) {
  if (basePath === "/") return pathname;
  return pathname.slice(basePath.length) || "/";
}

function allowedEndpoint(method, pathname, basePath) {
  const endpoint = endpointPath(pathname, basePath);
  return (method === "POST" && (endpoint === "/chat/completions" || endpoint === "/responses"))
    || (method === "GET" && endpoint === "/models");
}

function upstreamPath(requestUrl, upstream, basePath) {
  let incoming;
  try { incoming = new URL(requestUrl ?? "", "http://127.0.0.1"); }
  catch { return null; }
  const withinBase = basePath === "/"
    ? incoming.pathname.startsWith("/")
    : incoming.pathname === basePath || incoming.pathname.startsWith(`${basePath}/`);
  if (!withinBase) return null;
  return `${incoming.pathname}${incoming.search}`;
}

function forwardRequestHeaders(request, upstream, key) {
  const headers = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || STRIPPED_REQUEST_HEADERS.has(name.toLowerCase())) continue;
    headers[name] = value;
  }
  headers.host = upstream.host;
  headers.authorization = `Bearer ${key}`;
  return headers;
}

function forwardResponseHeaders(headers) {
  return Object.fromEntries(Object.entries(headers)
    .filter(([name]) => !STRIPPED_RESPONSE_HEADERS.has(name.toLowerCase())));
}

/**
 * Starts a loopback-only credential broker. OpenCode receives only the random
 * broker token; this process is the only place where the real gateway key is
 * attached to upstream requests. The broker intentionally exposes only the
 * OpenAI-compatible endpoints OpenCode needs, so a leaked broker token cannot
 * be used as a general-purpose OpenGateway API proxy.
 *
 * @param {{key: string, upstream?: string, host?: string}} options
 */
export async function startOpenGatewayProxy(options) {
  if (typeof options?.key !== "string" || !options.key) throw new Error("A gateway key is required for the credential broker.");
  const upstream = new URL(options.upstream ?? BASE_URL);
  if (upstream.protocol !== "https:" && upstream.protocol !== "http:") throw new Error("The gateway upstream must use HTTP or HTTPS.");
  const host = options.host ?? "127.0.0.1";
  const basePath = upstreamBasePath(upstream);
  const token = randomBytes(32).toString("base64url");
  let currentKey = options.key;
  const transport = upstream.protocol === "https:" ? httpsRequest : httpRequest;

  const server = createServer((request, response) => {
    const path = upstreamPath(request.url, upstream, basePath);
    if (!path || !allowedEndpoint(request.method ?? "", new URL(path, "http://127.0.0.1").pathname, basePath)) {
      writeJsonError(response, 404, "Unsupported OpenGateway broker endpoint.");
      return;
    }
    const expectedAuthorization = `Bearer ${token}`;
    const presentedAuthorization = request.headers.authorization;
    if (typeof presentedAuthorization !== "string"
      || presentedAuthorization.length !== expectedAuthorization.length
      || !timingSafeEqual(Buffer.from(presentedAuthorization, "utf8"), Buffer.from(expectedAuthorization, "utf8"))) {
      writeJsonError(response, 401, "Missing or invalid broker token.");
      return;
    }

    const upstreamRequest = transport({
      protocol: upstream.protocol,
      hostname: upstream.hostname,
      port: upstream.port || (upstream.protocol === "https:" ? 443 : 80),
      method: request.method,
      path,
      headers: forwardRequestHeaders(request, upstream, currentKey),
    });
    upstreamRequest.on("response", (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, forwardResponseHeaders(upstreamResponse.headers));
      upstreamResponse.pipe(response);
    });
    upstreamRequest.on("error", () => {
      if (!response.headersSent) writeJsonError(response, 502, "Could not reach OpenGateway.");
      else response.destroy();
    });
    request.on("aborted", () => upstreamRequest.destroy());
    response.on("close", () => {
      if (!response.writableEnded) upstreamRequest.destroy();
    });
    request.pipe(upstreamRequest);
  });

  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(0, host, () => {
      server.off("error", onError);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Could not allocate the OpenGateway credential broker port.");
  }
  const baseUrl = `http://${host}:${address.port}${basePath === "/" ? "" : basePath}`;
  let closed = false;
  return {
    token,
    baseUrl,
    setKey(key) {
      if (typeof key !== "string" || !key) throw new Error("A gateway key is required for the credential broker.");
      currentKey = key;
    },
    async close() {
      if (closed) return;
      closed = true;
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections?.();
      });
    },
  };
}
