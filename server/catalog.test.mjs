import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELS_DEV_URL, loadModels, openCodeConfig } from "./catalog.mjs";

const model = { id: "vendor/model", status: "active", endpoints: ["chat_completions"], modalities: { input: ["text"], output: ["text"] }, context_window: 1000, max_output_tokens: 250 };

test("catalog is authenticated and only includes supported active chat models", async () => {
  const urls = [];
  const models = await loadModels("fixture-key", async (url, init) => {
    urls.push(url);
    if (url.endsWith("/credits")) return { ok: true, json: async () => ({ object: "credits", key: { status: "active" } }) };
    if (url.endsWith("/models")) return { ok: true, json: async () => ({ data: [model, { ...model, id: "vendor/retired", status: "retired" }, { ...model, id: "vendor/other", endpoints: ["responses"] }] }) };
    throw new Error(`unexpected request: ${url}`);
  });
  assert.deepEqual(urls.map((url) => new URL(url).pathname), ["/v1/credits", "/v1/models"]);
  assert.deepEqual(models, [{ id: "vendor/model", context: 1000, output: 250 }]);
  const config = openCodeConfig(models);
  assert.ok(!config.includes("fixture-key"));
  const parsed = JSON.parse(config);
  assert.equal(parsed.permission, undefined);
  assert.equal(parsed.snapshot, false);
  assert.deepEqual(parsed.enabled_providers, ["opengateway"]);
  assert.deepEqual(parsed.provider.opengateway.models["vendor/model"].limit, { context: 1000, output: 250 });
});

test("brokered OpenCode config uses only the local broker and broker token reference", () => {
  const parsed = JSON.parse(openCodeConfig([{ id: "vendor/model", context: 1000 }], {
    baseURL: "http://127.0.0.1:45678/v1",
    apiKeyVariable: "OPENGATEWAY_PROXY_KEY",
  }));
  assert.equal(parsed.provider.opengateway.options.baseURL, "http://127.0.0.1:45678/v1");
  assert.equal(parsed.provider.opengateway.options.apiKey, "{env:OPENGATEWAY_PROXY_KEY}");
});

test("missing output limits are filled from models.dev without sending the key", async () => {
  const { max_output_tokens: _omitted, ...withoutOutput } = model;
  const authorization = [];
  const models = await loadModels("fixture-key", async (url, init) => {
    authorization.push([url, init?.headers?.Authorization]);
    if (url.endsWith("/credits")) return { ok: true, json: async () => ({ object: "credits", key: { status: "active" } }) };
    if (url.endsWith("/models")) return { ok: true, json: async () => ({ data: [withoutOutput] }) };
    if (url === MODELS_DEV_URL) return { ok: true, json: async () => ({ example: { models: { entry: { id: "unrelated/model", canonical_model_id: "vendor/model", limit: { output: 64000 } } } } }) };
    throw new Error(`unexpected request: ${url}`);
  });
  assert.deepEqual(models, [{ id: "vendor/model", context: 1000, output: 64000 }]);
  assert.equal(authorization.find(([url]) => url === MODELS_DEV_URL)?.[1], undefined);
});

test("a model without a confirmed output limit omits the partial OpenCode limit", async () => {
  const { max_output_tokens: _omitted, ...withoutOutput } = model;
  const models = await loadModels("fixture-key", async (url) => {
    if (url.endsWith("/credits")) return { ok: true, json: async () => ({ object: "credits", key: { status: "active" } }) };
    if (url.endsWith("/models")) return { ok: true, json: async () => ({ data: [withoutOutput] }) };
    if (url === MODELS_DEV_URL) return { ok: true, json: async () => ({}) };
    throw new Error(`unexpected request: ${url}`);
  });
  const parsed = JSON.parse(openCodeConfig(models));
  assert.equal(parsed.provider.opengateway.models["vendor/model"].limit, undefined);
});

test("a suspended key reports insufficient balance", async () => {
  await assert.rejects(loadModels("fixture", async () => ({ ok: true, json: async () => ({ object: "credits", key: { status: "suspended" } }) })), (error) => error.kind === "balance");
});
test("API errors are classified without exposing server response", async () => {
  for (const [status, kind] of [[401, "auth"], [403, "auth"], [402, "balance"], [500, "server"]]) {
    await assert.rejects(loadModels("secret", async () => ({ ok: false, status })), (error) => error.kind === kind && !error.message.includes("secret"));
  }
  await assert.rejects(loadModels("secret", async () => { throw new Error("secret"); }), (error) => error.kind === "network" && !error.message.includes("secret"));
});
