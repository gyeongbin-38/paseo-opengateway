import { execCommand } from "@getpaseo/plugin/server";
import type {
  ProviderInspection,
  ProviderInstallation,
  ProviderInstallationLaunch,
} from "@getpaseo/plugin/server/provider";

type ExecLike = (command: string, args: string[], options: {
  env?: NodeJS.ProcessEnv;
  timeout: number;
  signal: AbortSignal;
}) => Promise<{ stdout: string }>;

export async function inspectOpenCodeInstallation(
  launch: ProviderInstallationLaunch | undefined,
  signal: AbortSignal,
  exec: ExecLike = execCommand,
): Promise<ProviderInspection> {
  if (!launch?.resolved) return { status: "not_installed" };
  const { stdout } = await exec(launch.command, ["--version"], {
    env: launch.env,
    timeout: 10000,
    signal,
  });
  const version = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);
  return version ? { status: "installed", version } : { status: "installed" };
}

export const installation: ProviderInstallation = {
  installUrl: "https://opencode.ai/docs/",
  updateUrl: "https://opencode.ai/docs/",
  inspect: ({ launch, signal }) => inspectOpenCodeInstallation(launch, signal),
};
