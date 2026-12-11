import type { PluginServerContext } from "@getpaseo/plugin/server";
import { runAcpProvider } from "@getpaseo/plugin/server/acp";
import { homedir } from "node:os";
import { join } from "node:path";
import { deleteRpc, saveRpc, statusRpc } from "./shared/rpc";
import { credentialRevision, deleteKey, readKey, saveKey } from "./server/vault";
import { installation } from "./server/installation";
import { loadModels, openCodeConfig } from "./server/catalog.mjs";
import { withSessionCredentials } from "./server/session-credentials.mjs";

// The user's global opencode config can load slow or hanging plugins (e.g. npm
// plugins resolved at startup), which pushes ACP initialize past the probe
// timeout. This provider injects its entire configuration through
// OPENCODE_CONFIG_CONTENT, so the user-level config/state is unnecessary —
// isolate XDG dirs to a stable plugin-owned home for fast, immune startup.
const opencodeHome = join(homedir(), ".paseo", "opengateway", "opencode-home");
const isolatedEnv = {
  XDG_CONFIG_HOME: join(opencodeHome, "config"),
  XDG_DATA_HOME: join(opencodeHome, "data"),
  XDG_CACHE_HOME: join(opencodeHome, "cache"),
  XDG_STATE_HOME: join(opencodeHome, "state"),
};

export default function contribute(server: PluginServerContext) {
  async function credentials() {
    const key = await readKey();
    if (!key) throw new Error("Add an API key in the OpenGateway plugin settings.");
    const models = await loadModels(key);
    if (!models.length) throw new Error("No chat models are available for this key.");
    return { key, models, config: openCodeConfig(models) };
  }
  server.handle(statusRpc, async () => {
    const key = await readKey();
    if (!key) return { configured: false, message: "Add an API key." };
    try {
      const models = await loadModels(key);
      return { configured: true, message: models.length ? "Connected" : "No chat models are available for this key.", count: models.length };
    } catch (error) {
      return { configured: true, message: error instanceof Error ? error.message : "Could not verify the connection." };
    }
  });
  server.handle(saveRpc, async ({ key }) => {
    const trimmed = key.trim();
    if (!trimmed) throw new Error("Enter an API key.");
    const models = await loadModels(trimmed);
    await saveKey(trimmed);
    return { message: models.length ? "Key saved." : "Key saved, but no chat models are available.", count: models.length };
  });
  server.handle(deleteRpc, async () => { await deleteKey(); return { message: "Key deleted." }; });

  const acp = runAcpProvider({
    id: "opengateway", label: "OpenGateway", description: "Use OpenGateway models through OpenCode",
    icon: "icon.svg",
    command: ["opencode", "acp"],
    // First launch in the isolated home may resolve provider npm dependencies
    // into the fresh cache; allow generous headroom beyond the 10s default.
    acpOptions: {
      startupTimeoutMs: 60000,
      autoAcceptMode: {
        mode: {
          id: "bypass",
          label: "Bypass Permissions",
          description: "Auto-approves tool and permission prompts in build mode.",
        },
        nativeMode: "build",
        default: true,
      },
    },
    transformers: [{
      async discover(catalog) {
        const current = await credentials();
        const models: { id: string; label: string }[] = current.models.map((model: { id: string }) => ({ id: `opengateway/${model.id}`, label: model.id }));
        return { ...catalog, models, defaultModel: models.some((model) => model.id === catalog.defaultModel) ? catalog.defaultModel : undefined };
      },
    }],
  });
  server.registerProvider({
    ...acp,
    docsUrl: "https://github.com/gyeongbin-38/paseo-opengateway/blob/main/README.md",
    installation,
    async getCatalogCacheKey(options) {
      const base = acp.getCatalogCacheKey ? await acp.getCatalogCacheKey(options) : "acp";
      return `${base}:credential:${await credentialRevision()}`;
    },
    async status(request) {
      if (!request.launch) return { available: false, diagnostic: "Install OpenCode." };
      try { return await readKey() ? { available: true } : { available: false, diagnostic: "Add an API key in the OpenGateway plugin settings." }; }
      catch { return { available: false, diagnostic: "Could not access the OpenGateway credential." }; }
    },
    async connect(request) {
      if (!request.launch) throw new Error("Could not find the OpenCode executable.");
      const current = await credentials();
      const connection = await acp.connect({ ...request, launch: { ...request.launch, env: { ...request.launch.env, ...isolatedEnv, OPENGATEWAY_API_KEY: current.key, OPENCODE_CONFIG_CONTENT: current.config } } });
      return withSessionCredentials(connection, credentials);
    },
  });
  return () => {};
}
