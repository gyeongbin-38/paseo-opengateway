export const BASE_URL = "https://apis.opengateway.ai/v1";
export const MODELS_DEV_URL = "https://models.dev/api.json";

let sharedOutputLimitsPromise;

export class GatewayError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function request(key, endpoint, fetcher) {
  let response;
  try {
    response = await fetcher(`${BASE_URL}/${endpoint}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new GatewayError("network", "Could not connect to OpenGateway.");
  }
  if (!response.ok) {
    const kind = response.status === 401 || response.status === 403 ? "auth"
      : response.status === 402 ? "balance" : "server";
    const message = kind === "auth" ? "Check the API key or model access."
      : kind === "balance" ? "Check the OpenGateway balance."
      : `OpenGateway model catalog error (${response.status}).`;
    throw new GatewayError(kind, message);
  }
  let body;
  try { body = await response.json(); } catch { throw new GatewayError("server", "The model catalog response was invalid."); }
  return body;
}

async function fetchModelsDevMetadata(fetcher) {
  const response = await fetcher(MODELS_DEV_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`models.dev metadata error (${response.status})`);
  const body = await response.json();
  const metadata = new Map();
  for (const provider of Object.values(body ?? {})) {
    for (const model of Object.values(provider?.models ?? {})) {
      const output = model?.limit?.output;
      const entry = {
        output: Number.isSafeInteger(output) && output > 0 ? output : undefined,
        reasoning: typeof model?.reasoning === "boolean" ? model.reasoning : undefined,
        temperature: typeof model?.temperature === "boolean" ? model.temperature : undefined,
      };
      if (entry.output === undefined && entry.reasoning === undefined && entry.temperature === undefined) continue;
      for (const id of [model?.id, model?.canonical_model_id]) {
        if (typeof id !== "string") continue;
        const key = id.toLowerCase();
        // Prefer the first record for an id; canonical aliases repeat across vendors.
        if (!metadata.has(key)) metadata.set(key, entry);
      }
    }
  }
  return metadata;
}

async function modelsDevMetadata(fetcher) {
  if (fetcher !== fetch) {
    try { return await fetchModelsDevMetadata(fetcher); } catch { return new Map(); }
  }
  sharedOutputLimitsPromise ??= fetchModelsDevMetadata(fetcher).then((metadata) => metadata, () => {
    sharedOutputLimitsPromise = undefined;
    return new Map();
  });
  return sharedOutputLimitsPromise;
}

function validOutput(value) {
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export async function loadModels(key, fetcher = fetch) {
  // /models is public and can return 200 for an invalid credential. Verify
  // the key with the free authenticated endpoint before accepting its catalog.
  const credits = await request(key, "credits", fetcher);
  if (credits?.key?.status === "suspended") throw new GatewayError("balance", "This OpenGateway key is suspended because of insufficient balance.");
  if (credits?.object !== "credits" || credits?.key?.status !== "active") throw new GatewayError("server", "The key status response was invalid.");
  const body = await request(key, "models", fetcher);
  if (!Array.isArray(body?.data)) throw new GatewayError("server", "The model catalog response was invalid.");
  const models = body.data.filter((model) => typeof model.id === "string" && model.id.includes("/")
    && model.status === "active"
    && (model.endpoints?.includes("chat_completions") || model.endpoints?.includes("responses"))
    && model.modalities?.input?.includes("text") && model.modalities?.output?.includes("text")
    && Number.isSafeInteger(model.context_window) && model.context_window > 0)
    .map((model) => ({
      id: model.id,
      context: model.context_window,
      output: validOutput(model.max_output_tokens),
      // Responses-only models (e.g. the GPT-6.x codex series) cannot run through
      // chat completions; dual-endpoint models keep the chat runtime.
      api: model.endpoints?.includes("chat_completions") ? "chat" : "responses",
    }));
  const metadata = await modelsDevMetadata(fetcher);
  for (const model of models) {
    const fallback = metadata.get(model.id.toLowerCase());
    model.output ??= fallback?.output;
    if (fallback?.reasoning !== undefined) model.reasoning = fallback.reasoning;
    if (fallback?.temperature !== undefined) model.temperature = fallback.temperature;
  }
  return models;
}

export function openCodeConfig(models, options = {}) {
  const baseURL = options.baseURL ?? BASE_URL;
  const apiKeyVariable = options.apiKeyVariable ?? "OPENGATEWAY_API_KEY";
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(apiKeyVariable)) throw new Error("Invalid API key environment variable name.");
  return JSON.stringify({
    $schema: "https://opencode.ai/config.json",
    // Snapshots run `git add .`/`git write-tree` over the whole workspace before
    // every model step; in large repositories that bookkeeping never finishes
    // and the turn never starts, so they are disabled for this provider.
    snapshot: false,
    model: models[0] ? `opengateway/${models[0].id}` : undefined,
    enabled_providers: ["opengateway"],
    provider: { opengateway: {
      npm: "@ai-sdk/openai-compatible", name: "OpenGateway",
      options: { baseURL, apiKey: `{env:${apiKeyVariable}}` },
      models: Object.fromEntries(models.map(({ id, context, output, api, reasoning, temperature }) => [id, {
        name: id,
        // OpenCode 1.x rejects a partial limit. Omit it when no trustworthy
        // output limit is available rather than guessing a model maximum.
        ...(output !== undefined ? { limit: { context, output } } : {}),
        // Responses-only models need the native OpenAI runtime, whose
        // languageModel() speaks the Responses API; the provider default
        // (@ai-sdk/openai-compatible) only speaks chat completions.
        ...(api === "responses" ? { provider: { npm: "@ai-sdk/openai" } } : {}),
        ...(reasoning !== undefined ? { reasoning } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
      }])),
    } },
  });
}
