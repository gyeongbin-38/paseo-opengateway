import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { startOpenGatewayProxy } from "./gateway-proxy.mjs";

async function startUpstream(handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  return { server, url: `http://127.0.0.1:${address.port}/v1` };
}

async function closeServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

test("broker forwards only an authenticated chat request and attaches the real key upstream", async (t) => {
  const upstreamCalls = [];
  const upstream = await startUpstream((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      upstreamCalls.push({
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        contentType: request.headers["content-type"],
        body: Buffer.concat(chunks).toString("utf8"),
      });
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ object: "chat.completion", choices: [] }));
    });
  });
  t.after(() => closeServer(upstream.server));
  const proxy = await startOpenGatewayProxy({ key: "real-gateway-key-fixture", upstream: upstream.url });
  t.after(() => proxy.close());

  const payload = JSON.stringify({ model: "vendor/model", messages: [{ role: "user", content: "fixture" }] });
  const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${proxy.token}`,
      "content-type": "application/json",
    },
    body: payload,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { object: "chat.completion", choices: [] });
  assert.equal(upstreamCalls.length, 1);
  assert.equal(upstreamCalls[0].method, "POST");
  assert.equal(upstreamCalls[0].url, "/v1/chat/completions");
  assert.equal(upstreamCalls[0].authorization, "Bearer real-gateway-key-fixture");
  assert.equal(upstreamCalls[0].contentType, "application/json");
  assert.equal(upstreamCalls[0].body, payload);

  proxy.setKey("replacement-gateway-key-fixture");
  await fetch(`${proxy.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${proxy.token}`, "content-type": "application/json" },
    body: payload,
  });
  assert.equal(upstreamCalls[1].authorization, "Bearer replacement-gateway-key-fixture");
});

test("broker rejects missing or wrong bearer tokens without forwarding upstream", async (t) => {
  let upstreamCalls = 0;
  const upstream = await startUpstream((_request, response) => {
    upstreamCalls += 1;
    response.end("{}");
  });
  t.after(() => closeServer(upstream.server));
  const proxy = await startOpenGatewayProxy({ key: "real-gateway-key-fixture", upstream: upstream.url });
  t.after(() => proxy.close());

  for (const init of [
    { method: "POST" },
    { method: "POST", headers: { authorization: "Bearer wrong-token" } },
  ]) {
    const response = await fetch(`${proxy.baseUrl}/chat/completions`, init);
    assert.equal(response.status, 401);
  }
  assert.equal(upstreamCalls, 0);
});

test("broker exposes only the minimal OpenCode endpoint surface", async (t) => {
  let upstreamCalls = 0;
  const upstream = await startUpstream((_request, response) => {
    upstreamCalls += 1;
    response.end("{}");
  });
  t.after(() => closeServer(upstream.server));
  const proxy = await startOpenGatewayProxy({ key: "real-gateway-key-fixture", upstream: upstream.url });
  t.after(() => proxy.close());
  const headers = { authorization: `Bearer ${proxy.token}` };

  for (const [method, path] of [
    ["POST", "/credits"],
    ["GET", "/chat/completions"],
    ["GET", "/responses"],
    ["GET", "/../credits"],
  ]) {
    const response = await fetch(`${proxy.baseUrl}${path}`, { method, headers });
    assert.equal(response.status, 404, `${method} ${path}`);
  }
  assert.equal(upstreamCalls, 0);

  const models = await fetch(`${proxy.baseUrl}/models`, { headers });
  assert.equal(models.status, 200);
  assert.equal(upstreamCalls, 1);

  const responses = await fetch(`${proxy.baseUrl}/responses`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ model: "openai/gpt-6.3-astra", input: [] }) });
  assert.equal(responses.status, 200);
  assert.equal(upstreamCalls, 2);
});
