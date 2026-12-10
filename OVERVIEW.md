# OpenGateway

OpenGateway adds OpenGateway models to Paseo as a coding-agent provider. The provider runs through OpenCode ACP and appears as `opengateway` in Paseo's provider and model pickers.

The plugin stores the OpenGateway API key in the current user's Windows DPAPI store at `~/.paseo/opengateway/credential.dpapi`. When the key is saved, the plugin validates it with OpenGateway's authenticated credits endpoint, discovers active text chat models, and refreshes the Paseo provider catalog. Each session rereads the saved key and model catalog before launch, so replacing or deleting the key affects new sessions without editing agent configuration.

OpenCode runs with isolated XDG configuration, cache, data, and state directories under `~/.paseo/opengateway/opencode-home`. The generated OpenCode configuration references the API key as an environment variable; the key is not written into the OpenCode configuration. OpenCode and the Paseo provider process receive it only as runtime environment.

## Setup

The daemon host must be Windows, have the OpenCode CLI available on `PATH`, and have an OpenGateway API key. Enter the key in Paseo under Settings → Plugins → OpenGateway. The settings screen can save, validate, refresh, or delete the key. The integration has been exercised with OpenCode 1.19.6 and Paseo 0.18.1.

## Data access and limits

The API key is sent only to `https://apis.opengateway.ai` when validating the key, fetching the model catalog, and running model requests. The plugin queries `https://models.dev/api.json` for public model metadata without sending the key. Prompts, workspace files, tool input, and tool output processed by the coding agent are sent to the selected OpenGateway model through OpenCode.

The provider offers an unattended **Bypass Permissions** mode backed by OpenCode's build mode and selects it for new sessions by default. In that mode Paseo automatically approves tool and permission prompts. Users can switch a session to a manual approval mode; the plugin does not force a wildcard OpenCode permission allowance.

The credential vault is Windows-only. The plugin does not install OpenCode automatically, does not bypass the user's OpenGateway account or model access, and cannot use models until a valid key is saved.
