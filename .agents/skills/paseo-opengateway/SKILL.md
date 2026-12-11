---
name: paseo-opengateway
description: Install, replace, and validate the OpenGateway provider plugin for Paseo. Use when the user asks to attach or use OpenGateway models in Paseo, configure the paseo-opengateway plugin, or verify that provider.
user-invocable: true
---

# Paseo OpenGateway setup

Use this skill to add OpenGateway to Paseo as a provider. Do the work yourself; do not paste the API key into chat, shell commands, logs, files, commits, or environment variables visible to the agent.

The default installation source is the public Git repository:

```bash
paseo plugin install git:gyeongbin-38/paseo-opengateway
```

A successful setup ends with the `opengateway` plugin running, the `opengateway` provider visible in Paseo, and OpenGateway models available after the user saves an API key in the plugin settings.

## Boundaries

- The plugin is trusted, unsandboxed code. Before installing, replacing, enabling, disabling, updating, or reloading it, make sure the user has authorized that exact action.
- Do not restart the main Paseo daemon on port 6767. Use `paseo reload` or `paseo plugin reload` only.
- The credential vault is Windows-only DPAPI. If the target daemon host is not Windows, stop and explain that this plugin cannot protect keys there yet.
- Do not install or update OpenCode automatically. If `opencode --version` is unavailable, tell the user to install OpenCode first.
- Do not ask the user to send an OpenGateway API key to you. The user must type it into **Settings → Plugins → OpenGateway** in Paseo.
- Do not run inference unless the user explicitly asks; inference can incur provider cost.

## Procedure

1. Establish the target daemon:

   ```bash
   paseo daemon status --json
   ```

   Read only the root `pluginsEnabled` field from the reported `<home>/config.json`. If it is missing or false, stop and ask for permission with this warning:

   > Plugins are trusted, unsandboxed code. Backend plugin code can access your daemon machine, including files, processes, credentials, and network services. Client plugin code runs inside the Paseo app. May I enable plugins on this daemon?

   If the user agrees, set only root `pluginsEnabled` to true, preserve every other config field, run `paseo reload --json`, and confirm `pluginsEnabled` was applied.

2. Check prerequisites without printing secrets:

   ```bash
   opencode --version
   paseo --version
   ```

   Paseo must be 0.18.1 or newer. OpenCode must resolve on the daemon host command path.

3. Inspect the existing plugin state:

   ```bash
   paseo plugin ls --json
   ```

   If `opengateway` is already installed from `git:gyeongbin-38/paseo-opengateway`, report that it is installed. Update it only when the user asked for an update:

   ```bash
   paseo plugin update opengateway --yes
   ```

   If `opengateway` is installed from another directory or source, do not remove it silently. Tell the user its source path and that `paseo plugin remove opengateway` may delete plugin-owned saved settings. Ask whether to replace it. The DPAPI credential file itself is outside the plugin directory at `%USERPROFILE%\.paseo\opengateway\credential.dpapi`; do not read, print, move, or delete it.

4. Install or replace the plugin only after authorization. The normal user installation needs no `npm install` because Paseo compiles the plugin and supplies the plugin SDK at runtime:

   ```bash
   paseo plugin install git:gyeongbin-38/paseo-opengateway
   paseo plugin ls --json
   ```

   When replacing an existing different `opengateway` installation, the authorized sequence is:

   ```bash
   paseo plugin remove opengateway
   paseo plugin install git:gyeongbin-38/paseo-opengateway
   paseo plugin ls --json
   ```

   Use a local checkout only when the user explicitly asks to install a modified development copy:

   ```bash
   npm install
   npm run check
   paseo plugin install /absolute/path/to/paseo-opengateway
   ```

   Do not commit or copy `node_modules` into the repository.

5. Confirm the provider is visible before credentials are saved:

   ```bash
   paseo provider ls --json
   paseo provider diagnostic opengateway --json
   ```

   A missing key is an expected unavailable/configured state at this point, not a plugin load failure. If the plugin failed instead, inspect `paseo plugin logs opengateway` and fix the load failure before continuing.

6. Hand off secret entry safely. Ask the user to open **Settings → Plugins → OpenGateway**, type the key there, and save it. Do not watch, copy, echo, or otherwise handle the key. The save path validates the key and stores it with Windows DPAPI.

7. After the user says the key is saved, validate catalog and provider behavior:

   ```bash
   paseo provider diagnostic opengateway --json
   paseo provider models opengateway --json
   ```

   Models must use exact `opengateway/<vendor/model>` IDs. Do not run inference unless the user explicitly asks. If inference validation is authorized, use the smallest possible prompt, do not log the key, and do not paste response content containing secrets into commits or reports.

8. Report the final state with evidence: plugin status, provider availability, model count or IDs, and the exact validation commands run. Leave the daemon running.
