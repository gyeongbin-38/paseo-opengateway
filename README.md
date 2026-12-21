# OpenGateway for Paseo

A trusted Paseo plugin that exposes OpenGateway chat models as a normal Paseo provider. The provider runs through the OpenCode ACP interface, while the plugin owns credential storage, catalog discovery, and an isolated OpenCode home.

Installing the plugin adds the `opengateway` provider to Paseo. After an API key is saved, OpenGateway models appear in Paseo's normal provider and model pickers; no manual custom-provider configuration is needed.

## Quick start · 빠른 설치

Use a Windows host running Paseo 0.18.1 or later. Check the app version before installing. Plugins run with host permissions, so review the source first.

1. On the host, run `opencode --version`. If OpenCode is missing, run `winget install --id SST.opencode -e` in PowerShell and restart Paseo.
2. In **Settings → Plugins**, add the source `git:gyeongbin-38/paseo-opengateway`.
3. Open **Settings → Plugins → OpenGateway**. Look for **Found on the host PATH**, paste your API key into the masked field, and select **Verify and save**. No environment variable is needed.
4. When **Connected** and the model count appear, create an agent and choose **OpenGateway** and a model. Verification checks key status and model availability. Sending a prompt can incur charges.

### 한국어 안내

1. Windows 호스트의 Paseo 버전이 0.18.1 이상인지 확인하세요. 플러그인은 호스트 권한으로 실행되므로 설치 전에 소스를 확인하세요.
2. PowerShell에서 `opencode --version`을 실행하세요. 명령을 찾지 못하면 `winget install --id SST.opencode -e`로 설치하고 Paseo를 완전히 종료한 뒤 다시 여세요.
3. **Settings → Plugins**의 설치 소스에 `git:gyeongbin-38/paseo-opengateway`를 붙여 넣으세요.
4. **Settings → Plugins → OpenGateway**에서 **Found on the host PATH**를 확인하고 API 키를 입력한 뒤 **Verify and save**를 선택하세요. 환경변수 설정은 필요 없습니다.
5. **Connected**와 모델 수가 표시되면 새 에이전트에서 **OpenGateway**와 모델을 선택하세요. 키 확인은 인증 상태와 모델 목록을 조회합니다. 실제 메시지 전송에는 요금이 발생할 수 있습니다.

| Symptom / 증상 | Action / 해결 방법 |
|---|---|
| Requires Paseo >=0.18.1 | Update Paseo and reinstall the plugin. Paseo를 업데이트한 뒤 플러그인을 다시 설치하세요. |
| OpenCode missing | Check PATH on the daemon host and restart Paseo. 원격 사용 시 서버 컴퓨터에 설치하세요. |
| Key rejected or suspended | Check key permissions and balance. 키 권한과 잔액을 확인하세요. |
| No models | Select Refresh. 모델 접근 권한을 확인하고 Refresh를 누르세요. |

## Model support

Both chat-completions models and Responses-only models are supported. Models that the gateway exposes only through the Responses API — such as the GPT-6.x codex series (`openai/gpt-6.3-astra`, `openai/gpt-6.2-astra`, `openai/gpt-5.6`, and similar) — are routed through OpenCode's native OpenAI Responses runtime, while dual-endpoint and chat-only models use the OpenAI-compatible chat-completions runtime. Reasoning and temperature capabilities are filled in from public models.dev metadata when the gateway catalog does not report them.

## Optional CLI installation and checks

Install directly from Git:

```bash
paseo plugin install git:gyeongbin-38/paseo-opengateway
```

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
