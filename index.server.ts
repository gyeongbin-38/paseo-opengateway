import { findOpenCode, verifyAndSave } from "./server/setup.mjs";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { runAcpProvider } from "@getpaseo/plugin/server/acp";
import { homedir } from "node:os";
import { join } from "node:path";
import { deleteRpc, saveRpc, statusRpc } from "./shared/rpc";
import { credentialRevision, deleteKey, readKey, saveKey } from "./server/vault";
import { installation } from "./server/installation";
import { loadModels, openCodeConfig } from "./server/catalog.mjs";
import { startOpenGatewayProxy } from "./server/gateway-proxy.mjs";
import { withSessionCredentials, withoutControlledEnv } from "./server/session-credentials.mjs";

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
const PROXY_KEY_VARIABLE = "OPENGATEWAY_PROXY_KEY";

export default function contribute(server: PluginServerContext) {
  async function credentialMaterial() {
    const key = await readKey();
    if (!key) throw new Error("Add an API key in the OpenGateway plugin settings.");
    const models = await loadModels(key);
    if (!models.length) throw new Error("No chat models are available for this key.");
    return { key, models };
  }
  server.handle(statusRpc, async () => {
    const host = { windows: process.platform === "win32", openCode: Boolean(findOpenCode()) };
    if (!host.windows) return { ...host, configured: false, message: "Use a Windows Paseo host for encrypted key storage." };
    const key = await readKey();
    if (!key) return { ...host, configured: false, message: "Add an API key." };
    try {
      const models = await loadModels(key);
      return { ...host, configured: true, message: models.length ? "Connected" : "No chat models are available for this key.", count: models.length };
    } catch (error) {
      return { ...host, configured: true, message: error instanceof Error ? error.message : "Could not verify the connection." };
    }
  });
  server.handle(saveRpc, ({ key }) => verifyAndSave(key, loadModels, saveKey));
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
      },
    },
    transformers: [{
      async discover(catalog) {
        const current = await credentialMaterial();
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
      const material = await credentialMaterial();
      const proxy = await startOpenGatewayProxy({ key: material.key });
      const sessionConfig = ({ models }: { models: { id: string }[] }) => ({
        models,
        env: {
          [PROXY_KEY_VARIABLE]: proxy.token,
          OPENCODE_CONFIG_CONTENT: openCodeConfig(models, { baseURL: proxy.baseUrl, apiKeyVariable: PROXY_KEY_VARIABLE }),
        },
      });
      const refreshCredentials = async () => {
        const current = await credentialMaterial();
        proxy.setKey(current.key);
        return sessionConfig(current);
      };
      try {
        const initial = sessionConfig(material);
        const connection = await acp.connect({
          ...request,
          launch: {
            ...request.launch,
            env: {
              ...withoutControlledEnv(request.launch.env),
              ...isolatedEnv,
              ...initial.env,
            },
          },
        });
        const close = connection.close.bind(connection);
        const brokeredConnection = {
          ...connection,
          async close() {
            try { await close(); }
            finally { await proxy.close().catch(() => {}); }
          },
        };
        return withSessionCredentials(brokeredConnection, refreshCredentials);
      } catch (error) {
        await proxy.close().catch(() => {});
        throw error;
      }
    },
  });
  return () => {};
}
