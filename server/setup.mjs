import { existsSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

// Never search the current project for an executable.
export function findOpenCode(env = process.env, exists = existsSync, nativeOnly = false) {
  const dirs = (env.PATH ?? env.Path ?? "").split(delimiter)
    .map(dir => dir.trim().replace(/^"|"$/g, "")).filter(dir => isAbsolute(dir));
  const names = process.platform === "win32" ? (nativeOnly ? ["opencode.exe"] : ["opencode.exe", "opencode.cmd"]) : ["opencode"];
  for (const dir of dirs) {
    for (const name of names) {
      const path = join(dir, name);
      if (exists(path)) return path;
    }
  }
  return undefined;
}

export async function verifyAndSave(value, load, save) {
  const key = value.trim();
  if (!key) throw new Error("Enter an API key.");
  const models = await load(key);
  if (!models.length) throw new Error("No compatible models found. Check model access and try again. The saved key has not changed.");
  await save(key);
  return { message: "Key saved.", count: models.length };
}
