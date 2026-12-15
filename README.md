# OpenGateway for Paseo

A trusted Paseo plugin that exposes OpenGateway chat models as a normal Paseo provider. The provider runs through the OpenCode ACP interface, while the plugin owns credential storage, catalog discovery, and an isolated OpenCode home.

Installing the plugin adds the `opengateway` provider to Paseo. After an API key is saved, OpenGateway models appear in Paseo's normal provider and model pickers; no manual custom-provider configuration is needed.

## Model support

Both chat-completions models and Responses-only models are supported. Models that the gateway exposes only through the Responses API — such as the GPT-6.x codex series (`openai/gpt-6.3-astra`, `openai/gpt-6.2-astra`, `openai/gpt-5.6`, and similar) — are routed through OpenCode's native OpenAI Responses runtime, while dual-endpoint and chat-only models use the OpenAI-compatible chat-completions runtime. Reasoning and temperature capabilities are filled in from public models.dev metadata when the gateway catalog does not report them.

## Requirements

- A Windows Paseo daemon host. The credential vault uses Windows DPAPI `CurrentUser` protection and is not portable to other operating systems.
- Paseo 0.18.1 or newer.
- OpenCode CLI available on the daemon host command path. Check with `opencode --version` before installing the plugin.
- An OpenGateway API key. Do not send the key to an agent or paste it into a shell command; enter it only in the plugin settings screen.

## Install

Plugins are trusted, unsandboxed code. Install this plugin only if you trust this repository and have reviewed the source.

Install directly from Git:

```bash
paseo plugin install git:gyeongbin-38/paseo-opengateway
```

Or paste `git:gyeongbin-38/paseo-opengateway` into the plugin source field under **Settings → Plugins** in Paseo.

Then open **Settings → Plugins → OpenGateway**, enter the API key, and save it. Saving a key validates it against the OpenGateway catalog before it is stored. Delete is available from the same screen.

Validate the installation:

```bash
paseo plugin ls
paseo provider ls
paseo provider diagnostic opengateway
paseo provider models opengateway
```

The plugin should report `running`. Before a key is saved, the provider can report that configuration is required; after a key is saved, `paseo provider models opengateway` should list models with `opengateway/` prefixes.

## Agent setup skill

The repository includes a reusable coding-agent skill at `.agents/skills/paseo-opengateway/SKILL.md`. It guides an agent through prerequisite checks, trust confirmation, direct Git installation or replacement, provider validation, and secret-safe API-key handoff. The skill never asks for or prints the API key.

To make it globally discoverable by agents that read the cross-agent skill layout, copy that directory to `~/.agents/skills/paseo-opengateway`. Project-scoped agents can use it directly from this repository.

## Development

Use a local checkout only for development or source review:

```bash
npm install
npm run check
paseo plugin install /absolute/path/to/paseo-opengateway
```

Useful commands:

```bash
npm run typecheck
npm test
npm run check
```

`npm run check` typechecks the TypeScript entries and runs the deterministic server tests. The OpenCode ACP test uses a fake key and does not perform inference.

Important layout:

- `index.server.ts` — provider registration, credential RPC handlers, ACP launch isolation
- `server/` — catalog, installation inspection, DPAPI vault, session credential refresh
- `client/settings.tsx` — settings screen
- `shared/rpc.ts` — plugin RPC contracts
- `.agents/skills/paseo-opengateway/SKILL.md` — agent-operated installation and validation workflow

Do not commit `node_modules` or real credentials.

## Security and data flow

The API key is encrypted with Windows DPAPI for the current Windows user and stored at `%USERPROFILE%\.paseo\opengateway\credential.dpapi`. The plaintext key is kept in the plugin server process. OpenCode does **not** receive the real key in its process environment or configuration; it receives only a random token for a loopback credential broker owned by the plugin. The broker attaches the real key to upstream HTTPS requests, accepts only the minimal `/v1/chat/completions`, `/v1/responses`, and `/v1/models` endpoint surface, and closes with the provider connection.

DPAPI protects the key at rest. It is not a sandbox against malicious code already running as the same Windows user, so treat approved shell commands, MCP servers, workspaces, and models as trusted. The broker prevents the key from becoming ambient OpenCode environment data, but it does not make an untrusted agent safe.

The plugin sends the API key to `https://apis.opengateway.ai` when validating the key, discovering models, or proxying model requests. It reads public model metadata from `https://models.dev/api.json` without sending the key. Agent prompts, tool output, and workspace content sent to the provider are processed by OpenCode and the selected OpenGateway model according to those services' terms.

The provider offers an explicit **Bypass Permissions** unattended mode backed by OpenCode's build mode, but does not select it by default. In that mode Paseo automatically approves tool and permission prompts. Use it only when the workspace, model, MCP servers, and plugins are trusted. Users can switch a session to a manual approval mode; the generated OpenCode configuration does not force wildcard permissions.

OpenCode is launched with isolated XDG/config/cache/data/state directories under `%USERPROFILE%\.paseo\opengateway\opencode-home` so user-global OpenCode plugins and cached provider state do not affect this provider.

## License

MIT
